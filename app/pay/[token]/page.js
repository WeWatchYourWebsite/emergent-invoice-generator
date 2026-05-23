'use client';

import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2, CheckCircle2, Receipt } from 'lucide-react';

function formatMoney(cents, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(Number(cents) / 100);
}

export default function PayPage() {
  const { token } = useParams();
  const search = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);

  const load = async () => {
    try {
      const r = await fetch(`/api/public/invoice/${token}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Not found');
      setData(d);
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    // Auto-refresh after successful Stripe redirect
    if (search.get('success') === '1') {
      const interval = setInterval(load, 2000);
      setTimeout(() => clearInterval(interval), 12000);
    }
  }, [token]);

  const pay = async () => {
    setPaying(true);
    try {
      const r = await fetch(`/api/public/invoice/${token}/checkout`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed');
      window.location.href = d.url;
    } catch (e) { toast.error(e.message); setPaying(false); }
  };

  const demoPay = async () => {
    setPaying(true);
    try {
      const r = await fetch(`/api/public/invoice/${token}/demo-pay`, { method: 'POST' });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed');
      toast.success('Marked as paid!');
      load();
    } catch (e) { toast.error(e.message); }
    finally { setPaying(false); }
  };

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin" /></div>;
  if (!data) return <div className="min-h-screen flex items-center justify-center text-muted-foreground">Invoice not found</div>;

  const { invoice, owner, stripeConfigured } = data;
  const demoMode = search.get('demo') === '1' && !stripeConfigured;
  const isPaid = invoice.status === 'paid';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-indigo-50 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950 py-10 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center gap-2 mb-6">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold">I</div>
          <span className="text-lg font-bold">Invoicely</span>
        </div>

        {isPaid && (
          <div className="mb-4 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-100 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5" />
            <div>
              <div className="font-semibold">Payment received</div>
              <div className="text-sm">{invoice.paid_at ? `Paid on ${new Date(invoice.paid_at).toLocaleDateString()}` : 'Thank you for your payment.'}</div>
            </div>
          </div>
        )}

        <Card className="shadow-xl">
          <CardContent className="p-8 space-y-6">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground">Invoice</div>
                <div className="text-2xl font-bold">{invoice.invoice_number}</div>
                <div className="text-sm text-muted-foreground mt-1">Issued {new Date(invoice.created_at).toLocaleDateString()}</div>
              </div>
              {isPaid ? <Badge className="bg-emerald-500">Paid</Badge> : <Badge variant="secondary" className="bg-amber-100 text-amber-900">Unpaid</Badge>}
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">From</div>
                <div className="font-medium">{owner?.name || owner?.email || 'Sender'}</div>
                {owner?.email && owner?.name && <div className="text-muted-foreground">{owner.email}</div>}
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Billed to</div>
                <div className="font-medium">{invoice.clients?.name}</div>
                <div className="text-muted-foreground">{invoice.clients?.email}</div>
                {invoice.clients?.address && <div className="text-muted-foreground whitespace-pre-line text-xs mt-1">{invoice.clients.address}</div>}
              </div>
            </div>

            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Items</div>
              <div className="space-y-1">
                {invoice.line_items?.map((li) => (
                  <div key={li.id} className="flex justify-between py-2 border-b last:border-0 text-sm">
                    <div>
                      <div>{li.description}</div>
                      <div className="text-xs text-muted-foreground">{li.quantity} × {formatMoney(li.unit_amount, invoice.currency)}</div>
                    </div>
                    <div className="font-medium">{formatMoney(Number(li.unit_amount) * li.quantity, invoice.currency)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-between items-center pt-2 border-t-2">
              <span className="font-semibold">Total due</span>
              <span className="text-3xl font-bold">{formatMoney(invoice.total_amount, invoice.currency)}</span>
            </div>

            {invoice.notes && <div className="text-sm text-muted-foreground italic bg-slate-50 dark:bg-slate-900 p-3 rounded">{invoice.notes}</div>}

            {!isPaid && (
              <div className="pt-2">
                {stripeConfigured ? (
                  <Button size="lg" className="w-full" onClick={pay} disabled={paying}>
                    {paying ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Receipt className="w-4 h-4 mr-2" />}
                    Pay {formatMoney(invoice.total_amount, invoice.currency)} with Stripe
                  </Button>
                ) : (
                  <div className="space-y-2">
                    <Button size="lg" className="w-full" onClick={demoPay} disabled={paying}>
                      {paying ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CheckCircle2 className="w-4 h-4 mr-2" />}
                      Mark as paid (Demo)
                    </Button>
                    <p className="text-xs text-center text-muted-foreground">Stripe is in demo mode. Add real keys to enable card payments.</p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="text-center text-xs text-muted-foreground mt-6">Powered by Invoicely</div>
      </div>
    </div>
  );
}
