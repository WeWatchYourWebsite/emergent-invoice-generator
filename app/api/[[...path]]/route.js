import { NextResponse } from 'next/server';
import { getSupabaseAdmin, getUserFromRequest } from '@/lib/supabase';
import { SETUP_SQL } from '@/lib/setup-sql';
import Stripe from 'stripe';

export const dynamic = 'force-dynamic';

function isStripeConfigured() {
  const k = process.env.STRIPE_SECRET_KEY || '';
  return k.startsWith('sk_test_') && !k.includes('PLACEHOLDER') || k.startsWith('sk_live_');
}

function getStripe() {
  return new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-09-30.acacia' });
}

function json(data, status = 200) {
  return NextResponse.json(data, { status });
}

function err(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function checkDbReady() {
  const sb = getSupabaseAdmin();
  const { error } = await sb.from('clients').select('id').limit(1);
  return !error;
}

// =================== ROUTE DISPATCH ===================
async function handle(request, { params }) {
  const segs = (params?.path || []);
  const method = request.method;
  const path = '/' + segs.join('/');

  try {
    // Health & setup
    if (path === '/' || path === '') return json({ ok: true, name: 'Invoice API' });
    if (path === '/setup-status' && method === 'GET') {
      const ready = await checkDbReady();
      return json({ ready, sql: ready ? null : SETUP_SQL, projectRef: process.env.SUPABASE_PROJECT_REF });
    }
    if (path === '/setup-sql' && method === 'GET') {
      return json({ sql: SETUP_SQL, projectRef: process.env.SUPABASE_PROJECT_REF });
    }
    if (path === '/config' && method === 'GET') {
      return json({
        stripeConfigured: isStripeConfigured(),
        publishableKey: isStripeConfigured() ? process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY : null,
      });
    }

    // ============ PUBLIC INVOICE (no auth) ============
    if (segs[0] === 'public' && segs[1] === 'invoice' && segs[2]) {
      const token = segs[2];
      const sb = getSupabaseAdmin();
      const { data: inv, error } = await sb
        .from('invoices')
        .select('*, clients(*), line_items(*)')
        .eq('public_token', token)
        .single();
      if (error || !inv) return err('Invoice not found', 404);
      // sort line items
      if (inv.line_items) inv.line_items.sort((a, b) => a.position - b.position);

      // Owner info
      let owner = null;
      try {
        const { data: u } = await sb.auth.admin.getUserById(inv.user_id);
        if (u?.user) owner = { email: u.user.email, name: u.user.user_metadata?.name || null };
      } catch (_) {}

      if (segs[3] === undefined && method === 'GET') {
        return json({ invoice: inv, owner, stripeConfigured: isStripeConfigured() });
      }
      if (segs[3] === 'checkout' && method === 'POST') {
        if (inv.status === 'paid') return err('Already paid', 400);
        const origin = new URL(request.url).origin;
        if (!isStripeConfigured()) {
          // Demo flow - return a special URL
          return json({ url: `${origin}/pay/${token}?demo=1`, demo: true });
        }
        const stripe = getStripe();
        const lineItems = (inv.line_items || []).map((li) => ({
          quantity: li.quantity,
          price_data: {
            currency: inv.currency,
            unit_amount: Number(li.unit_amount),
            product_data: { name: li.description },
          },
        }));
        const session = await stripe.checkout.sessions.create({
          mode: 'payment',
          line_items: lineItems,
          customer_email: inv.clients?.email || undefined,
          success_url: `${origin}/pay/${token}?success=1&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${origin}/pay/${token}?canceled=1`,
          metadata: { invoice_id: inv.id, public_token: token },
          payment_intent_data: { metadata: { invoice_id: inv.id, public_token: token } },
        });
        await sb.from('invoices').update({ stripe_session_id: session.id }).eq('id', inv.id);
        return json({ url: session.url });
      }
      if (segs[3] === 'demo-pay' && method === 'POST') {
        // Only allowed when stripe not configured
        if (isStripeConfigured()) return err('Use real Stripe checkout', 400);
        if (inv.status === 'paid') return json({ ok: true, alreadyPaid: true });
        await sb.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', inv.id);
        return json({ ok: true });
      }
    }

    // ============ STRIPE WEBHOOK ============
    if (path === '/webhooks/stripe' && method === 'POST') {
      if (!isStripeConfigured()) return err('Stripe not configured', 400);
      const stripe = getStripe();
      const sig = request.headers.get('stripe-signature');
      const body = await request.text();
      let event;
      try {
        event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET);
      } catch (e) {
        return err('Bad signature: ' + e.message, 400);
      }
      if (event.type === 'checkout.session.completed') {
        const session = event.data.object;
        const invoiceId = session.metadata?.invoice_id;
        if (invoiceId) {
          const sb = getSupabaseAdmin();
          await sb.from('invoices')
            .update({ status: 'paid', paid_at: new Date().toISOString(), stripe_session_id: session.id })
            .eq('id', invoiceId)
            .neq('status', 'paid');
        }
      }
      return json({ received: true });
    }

    // ============ AUTHENTICATED ROUTES ============
    const user = await getUserFromRequest(request);
    if (!user) return err('Unauthorized', 401);
    const sb = getSupabaseAdmin();

    // Clients
    if (segs[0] === 'clients') {
      if (segs.length === 1 && method === 'GET') {
        const { data, error } = await sb.from('clients').select('*').eq('user_id', user.id).order('created_at', { ascending: false });
        if (error) return err(error.message, 500);
        return json({ clients: data });
      }
      if (segs.length === 1 && method === 'POST') {
        const body = await request.json();
        const { name, email, address } = body || {};
        if (!name || !email) return err('name and email required');
        const { data, error } = await sb.from('clients').insert({ user_id: user.id, name, email, address: address || null }).select().single();
        if (error) return err(error.message, 500);
        return json({ client: data });
      }
      if (segs.length === 2 && method === 'PUT') {
        const id = segs[1];
        const body = await request.json();
        const { data, error } = await sb.from('clients').update(body).eq('id', id).eq('user_id', user.id).select().single();
        if (error) return err(error.message, 500);
        return json({ client: data });
      }
      if (segs.length === 2 && method === 'DELETE') {
        const id = segs[1];
        const { error } = await sb.from('clients').delete().eq('id', id).eq('user_id', user.id);
        if (error) return err(error.message, 500);
        return json({ ok: true });
      }
    }

    // Invoices
    if (segs[0] === 'invoices') {
      if (segs.length === 1 && method === 'GET') {
        const { data, error } = await sb.from('invoices')
          .select('*, clients(*), line_items(*)')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });
        if (error) return err(error.message, 500);
        (data || []).forEach(inv => { if (inv.line_items) inv.line_items.sort((a, b) => a.position - b.position); });
        return json({ invoices: data });
      }
      if (segs.length === 1 && method === 'POST') {
        const body = await request.json();
        const { client_id, invoice_number, currency, notes, due_date, line_items } = body || {};
        if (!client_id) return err('client_id required');
        if (!Array.isArray(line_items) || line_items.length === 0) return err('At least one line item required');
        const total = line_items.reduce((s, li) => s + (Number(li.quantity) || 0) * (Number(li.unit_amount) || 0), 0);
        const number = invoice_number || ('INV-' + Date.now());
        const { data: inv, error: e1 } = await sb.from('invoices').insert({
          user_id: user.id, client_id, invoice_number: number,
          currency: currency || 'usd', total_amount: total,
          notes: notes || null, due_date: due_date || null,
        }).select().single();
        if (e1) return err(e1.message, 500);
        const rows = line_items.map((li, i) => ({
          invoice_id: inv.id,
          description: li.description || 'Item',
          quantity: Number(li.quantity) || 1,
          unit_amount: Number(li.unit_amount) || 0,
          position: i,
        }));
        const { error: e2 } = await sb.from('line_items').insert(rows);
        if (e2) return err(e2.message, 500);
        const { data: full } = await sb.from('invoices').select('*, clients(*), line_items(*)').eq('id', inv.id).single();
        if (full?.line_items) full.line_items.sort((a, b) => a.position - b.position);
        return json({ invoice: full });
      }
      if (segs.length === 2 && method === 'GET') {
        const id = segs[1];
        const { data, error } = await sb.from('invoices').select('*, clients(*), line_items(*)').eq('id', id).eq('user_id', user.id).single();
        if (error) return err(error.message, 404);
        if (data?.line_items) data.line_items.sort((a, b) => a.position - b.position);
        return json({ invoice: data });
      }
      if (segs.length === 2 && method === 'DELETE') {
        const id = segs[1];
        const { error } = await sb.from('invoices').delete().eq('id', id).eq('user_id', user.id);
        if (error) return err(error.message, 500);
        return json({ ok: true });
      }
      if (segs.length === 3 && segs[2] === 'send' && method === 'POST') {
        // For MVP: just return the shareable link
        const id = segs[1];
        const { data, error } = await sb.from('invoices').select('public_token').eq('id', id).eq('user_id', user.id).single();
        if (error) return err(error.message, 404);
        const origin = new URL(request.url).origin;
        return json({ link: `${origin}/pay/${data.public_token}` });
      }
    }

    // Dashboard stats
    if (path === '/stats' && method === 'GET') {
      const { data, error } = await sb.from('invoices').select('status, total_amount, currency, created_at, paid_at').eq('user_id', user.id);
      if (error) return err(error.message, 500);
      const stats = { totalInvoices: data.length, paidCount: 0, unpaidCount: 0, paidAmount: 0, unpaidAmount: 0 };
      for (const inv of data) {
        if (inv.status === 'paid') { stats.paidCount++; stats.paidAmount += Number(inv.total_amount); }
        else { stats.unpaidCount++; stats.unpaidAmount += Number(inv.total_amount); }
      }
      return json({ stats });
    }

    return err('Not found: ' + method + ' ' + path, 404);
  } catch (e) {
    console.error('API error', e);
    return err(e.message || 'Server error', 500);
  }
}

export async function GET(request, ctx) { return handle(request, ctx); }
export async function POST(request, ctx) { return handle(request, ctx); }
export async function PUT(request, ctx) { return handle(request, ctx); }
export async function DELETE(request, ctx) { return handle(request, ctx); }
export async function PATCH(request, ctx) { return handle(request, ctx); }
