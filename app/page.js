'use client';

import { useEffect, useState, useMemo } from 'react';
import { getBrowserSupabase } from '@/lib/supabase-browser';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Plus, Trash2, Copy, ExternalLink, FileText, Users, LayoutDashboard, LogOut, Receipt, DollarSign, Clock, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';

function formatMoney(cents, currency = 'usd') {
  const n = Number(cents) / 100;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(n);
}

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export default function Page() {
  const supabase = useMemo(() => getBrowserSupabase(), []);
  const [session, setSession] = useState(null);
  const [loadingSession, setLoadingSession] = useState(true);
  const [setupReady, setSetupReady] = useState(null);
  const [setupSql, setSetupSql] = useState('');
  const [projectRef, setProjectRef] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoadingSession(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    fetch('/api/setup-status').then(r => r.json()).then(d => {
      setSetupReady(d.ready);
      setSetupSql(d.sql || '');
      setProjectRef(d.projectRef || '');
    });
  }, []);

  if (loadingSession || setupReady === null) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="animate-spin" /></div>;
  }

  if (!setupReady) {
    return <SetupScreen sql={setupSql} projectRef={projectRef} onReady={() => setSetupReady(true)} />;
  }

  if (!session) {
    return <AuthScreen supabase={supabase} />;
  }

  return <Dashboard session={session} supabase={supabase} />;
}

function SetupScreen({ sql, projectRef, onReady }) {
  const [checking, setChecking] = useState(false);
  const sqlEditorUrl = `https://supabase.com/dashboard/project/${projectRef}/sql/new`;
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 p-4 flex items-center justify-center">
      <Card className="max-w-2xl w-full">
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertCircle className="text-amber-500" />
            <CardTitle>One-time database setup required</CardTitle>
          </div>
          <CardDescription>
            Run the SQL below in your Supabase project to create the required tables. This takes about 10 seconds.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="list-decimal list-inside text-sm space-y-1 text-muted-foreground">
            <li>Open the Supabase SQL Editor for your project.</li>
            <li>Paste the SQL below and press <span className="font-semibold">Run</span>.</li>
            <li>Come back here and click <span className="font-semibold">I&apos;ve run the SQL</span>.</li>
          </ol>
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <a href={sqlEditorUrl} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4 mr-2" />Open Supabase SQL Editor</a>
            </Button>
            <Button variant="outline" onClick={() => { navigator.clipboard.writeText(sql); toast.success('SQL copied!'); }}>
              <Copy className="w-4 h-4 mr-2" />Copy SQL
            </Button>
          </div>
          <pre className="text-xs bg-slate-900 text-slate-50 p-4 rounded-md max-h-72 overflow-auto">{sql}</pre>
          <Button className="w-full" disabled={checking} onClick={async () => {
            setChecking(true);
            const r = await fetch('/api/setup-status').then(r => r.json());
            setChecking(false);
            if (r.ready) { toast.success('Database is ready!'); onReady(); }
            else toast.error('Tables not found yet. Did you run the SQL?');
          }}>
            {checking ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            I&apos;ve run the SQL
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function AuthScreen({ supabase }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setLoading(true);
    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
        if (error) throw error;
        toast.success('Account created! You are now signed in.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success('Welcome back!');
      }
    } catch (e) { toast.error(e.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 via-white to-violet-50 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950 flex items-center justify-center p-4">
      <div className="max-w-4xl w-full grid md:grid-cols-2 gap-8 items-center">
        <div className="space-y-6 hidden md:block">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold">I</div>
            <span className="text-2xl font-bold">Invoicely</span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight">Invoices that <span className="bg-gradient-to-r from-indigo-500 to-violet-600 bg-clip-text text-transparent">get paid</span>.</h1>
          <p className="text-muted-foreground text-lg">Create professional invoices, share a payment link, and get paid through Stripe. All in one place.</p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Beautiful invoice pages for your clients</li>
            <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Auto status update on payment</li>
            <li className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-500" /> Dashboard with paid vs unpaid breakdown</li>
          </ul>
        </div>
        <Card className="shadow-xl">
          <CardHeader>
            <CardTitle>{mode === 'signup' ? 'Create your account' : 'Sign in'}</CardTitle>
            <CardDescription>{mode === 'signup' ? 'Start sending invoices in seconds.' : 'Welcome back to Invoicely.'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {mode === 'signup' && (
              <div className="space-y-2">
                <Label>Your name / business</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Studio" />
              </div>
            )}
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
            </div>
            <div className="space-y-2">
              <Label>Password</Label>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
            </div>
            <Button className="w-full" onClick={submit} disabled={loading || !email || !password}>
              {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              {mode === 'signup' ? 'Create account' : 'Sign in'}
            </Button>
            <button type="button" className="text-sm text-muted-foreground hover:text-foreground w-full text-center" onClick={() => setMode(mode === 'signup' ? 'signin' : 'signup')}>
              {mode === 'signup' ? 'Already have an account? Sign in' : "Don't have an account? Sign up"}
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Dashboard({ session, supabase }) {
  const token = session.access_token;
  const [tab, setTab] = useState('dashboard');
  const [stats, setStats] = useState(null);
  const [clients, setClients] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [stripeConfigured, setStripeConfigured] = useState(false);

  const refresh = async () => {
    try {
      const [s, c, i, cfg] = await Promise.all([
        api('/stats', { token }),
        api('/clients', { token }),
        api('/invoices', { token }),
        fetch('/api/config').then(r => r.json()),
      ]);
      setStats(s.stats);
      setClients(c.clients);
      setInvoices(i.invoices);
      setStripeConfigured(cfg.stripeConfigured);
    } catch (e) { toast.error(e.message); }
  };

  useEffect(() => { refresh(); }, []);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b bg-white dark:bg-slate-900 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold">I</div>
            <span className="text-lg font-bold">Invoicely</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground hidden sm:inline">{session.user.email}</span>
            <Button variant="outline" size="sm" onClick={() => supabase.auth.signOut()}><LogOut className="w-4 h-4 mr-2" />Sign out</Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6">
        {!stripeConfigured && (
          <div className="mb-4 p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-100 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
            <div>
              <strong>Stripe keys not configured (demo mode):</strong> Payment links work, but instead of real Stripe Checkout the client will see a demo "Mark as paid" button. Add real <code>STRIPE_SECRET_KEY</code> &amp; <code>NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY</code> in .env to enable live payments.
            </div>
          </div>
        )}

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="grid grid-cols-3 w-full max-w-md">
            <TabsTrigger value="dashboard"><LayoutDashboard className="w-4 h-4 mr-2" />Dashboard</TabsTrigger>
            <TabsTrigger value="invoices"><FileText className="w-4 h-4 mr-2" />Invoices</TabsTrigger>
            <TabsTrigger value="clients"><Users className="w-4 h-4 mr-2" />Clients</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="mt-6">
            <DashboardTab stats={stats} invoices={invoices} onView={(id) => setTab('invoices')} />
          </TabsContent>

          <TabsContent value="invoices" className="mt-6">
            <InvoicesTab token={token} clients={clients} invoices={invoices} refresh={refresh} stripeConfigured={stripeConfigured} />
          </TabsContent>

          <TabsContent value="clients" className="mt-6">
            <ClientsTab token={token} clients={clients} refresh={refresh} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function DashboardTab({ stats, invoices }) {
  if (!stats) return <div className="text-muted-foreground">Loading...</div>;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard icon={<Receipt className="w-5 h-5" />} label="Total invoices" value={stats.totalInvoices} />
        <StatCard icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />} label="Paid" value={stats.paidCount} sub={formatMoney(stats.paidAmount)} accent="emerald" />
        <StatCard icon={<Clock className="w-5 h-5 text-amber-600" />} label="Unpaid" value={stats.unpaidCount} sub={formatMoney(stats.unpaidAmount)} accent="amber" />
        <StatCard icon={<DollarSign className="w-5 h-5 text-indigo-600" />} label="Total billed" value={formatMoney(stats.paidAmount + stats.unpaidAmount)} />
      </div>
      <Card>
        <CardHeader><CardTitle>Recent invoices</CardTitle></CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <p className="text-muted-foreground text-sm">No invoices yet. Head to the Invoices tab to create one.</p>
          ) : (
            <div className="divide-y">
              {invoices.slice(0, 8).map((inv) => (
                <div key={inv.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{inv.invoice_number}</div>
                    <div className="text-sm text-muted-foreground">{inv.clients?.name}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">{formatMoney(inv.total_amount, inv.currency)}</div>
                    <StatusBadge status={inv.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ icon, label, value, sub, accent }) {
  const accentClass = accent === 'emerald' ? 'bg-emerald-50 dark:bg-emerald-950/30' : accent === 'amber' ? 'bg-amber-50 dark:bg-amber-950/30' : '';
  return (
    <Card className={accentClass}>
      <CardContent className="pt-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-muted-foreground">{label}</div>
            <div className="text-2xl font-bold mt-1">{value}</div>
            {sub && <div className="text-xs text-muted-foreground mt-1">{sub}</div>}
          </div>
          <div className="text-muted-foreground">{icon}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }) {
  if (status === 'paid') return <Badge className="bg-emerald-500 hover:bg-emerald-600">Paid</Badge>;
  return <Badge variant="secondary" className="bg-amber-100 text-amber-900 hover:bg-amber-200">Unpaid</Badge>;
}

function ClientsTab({ token, clients, refresh }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', address: '' });
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await api('/clients', { method: 'POST', body: form, token });
      toast.success('Client added');
      setForm({ name: '', email: '', address: '' });
      setOpen(false);
      refresh();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const del = async (id) => {
    if (!confirm('Delete this client?')) return;
    try { await api(`/clients/${id}`, { method: 'DELETE', token }); refresh(); toast.success('Client deleted'); }
    catch (e) { toast.error(e.message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold">Clients</h2>
          <p className="text-sm text-muted-foreground">Manage who you bill.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="w-4 h-4 mr-2" />New client</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New client</DialogTitle></DialogHeader>
            <div className="space-y-3">
              <div><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><Label>Address</Label><Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            </div>
            <DialogFooter>
              <Button onClick={save} disabled={saving || !form.name || !form.email}>{saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}Save</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {clients.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">No clients yet. Add your first client to start invoicing.</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {clients.map((c) => (
            <Card key={c.id}>
              <CardContent className="pt-6 flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{c.name}</div>
                  <div className="text-sm text-muted-foreground">{c.email}</div>
                  {c.address && <div className="text-xs text-muted-foreground whitespace-pre-line mt-1">{c.address}</div>}
                </div>
                <Button variant="ghost" size="icon" onClick={() => del(c.id)}><Trash2 className="w-4 h-4" /></Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function InvoicesTab({ token, clients, invoices, refresh, stripeConfigured }) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(null);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold">Invoices</h2>
          <p className="text-sm text-muted-foreground">Create, send, and track invoices.</p>
        </div>
        <Button onClick={() => { if (clients.length === 0) toast.error('Add a client first'); else setOpen(true); }}>
          <Plus className="w-4 h-4 mr-2" />New invoice
        </Button>
      </div>

      {invoices.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">No invoices yet. Create your first invoice!</CardContent></Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="divide-y">
              {invoices.map((inv) => (
                <div key={inv.id} className="p-4 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900 cursor-pointer" onClick={() => setViewing(inv)}>
                  <div className="min-w-0">
                    <div className="font-medium">{inv.invoice_number}</div>
                    <div className="text-sm text-muted-foreground">{inv.clients?.name} · {new Date(inv.created_at).toLocaleDateString()}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={inv.status} />
                    <div className="font-semibold w-24 text-right">{formatMoney(inv.total_amount, inv.currency)}</div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <NewInvoiceDialog open={open} onOpenChange={setOpen} clients={clients} token={token} onCreated={refresh} />
      <InvoiceViewDialog invoice={viewing} onOpenChange={(o) => !o && setViewing(null)} token={token} refresh={refresh} stripeConfigured={stripeConfigured} />
    </div>
  );
}

function NewInvoiceDialog({ open, onOpenChange, clients, token, onCreated }) {
  const [clientId, setClientId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [currency, setCurrency] = useState('usd');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([{ description: '', quantity: 1, unit_amount_dollars: 0 }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setClientId(clients[0]?.id || '');
      setInvoiceNumber('INV-' + Date.now().toString().slice(-6));
      setItems([{ description: '', quantity: 1, unit_amount_dollars: 0 }]);
      setNotes('');
    }
  }, [open, clients]);

  const total = items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unit_amount_dollars) || 0) * 100, 0);

  const save = async () => {
    setSaving(true);
    try {
      await api('/invoices', { method: 'POST', token, body: {
        client_id: clientId,
        invoice_number: invoiceNumber,
        currency,
        notes,
        line_items: items.map(i => ({ description: i.description, quantity: Number(i.quantity), unit_amount: Math.round(Number(i.unit_amount_dollars) * 100) })),
      } });
      toast.success('Invoice created!');
      onOpenChange(false);
      onCreated();
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>New Invoice</DialogTitle>
          <DialogDescription>Add line items with quantity and unit price.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Client</Label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger><SelectValue placeholder="Select a client" /></SelectTrigger>
                <SelectContent>{clients.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div><Label>Invoice #</Label><Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} /></div>
          </div>
          <div>
            <Label>Currency</Label>
            <Select value={currency} onValueChange={setCurrency}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="usd">USD</SelectItem>
                <SelectItem value="eur">EUR</SelectItem>
                <SelectItem value="gbp">GBP</SelectItem>
                <SelectItem value="inr">INR</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Line items</Label>
            <div className="space-y-2">
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <Input className="col-span-6" placeholder="Description" value={it.description} onChange={(e) => { const c = [...items]; c[idx].description = e.target.value; setItems(c); }} />
                  <Input className="col-span-2" type="number" min="1" placeholder="Qty" value={it.quantity} onChange={(e) => { const c = [...items]; c[idx].quantity = e.target.value; setItems(c); }} />
                  <Input className="col-span-3" type="number" min="0" step="0.01" placeholder="Unit price" value={it.unit_amount_dollars} onChange={(e) => { const c = [...items]; c[idx].unit_amount_dollars = e.target.value; setItems(c); }} />
                  <Button variant="ghost" size="icon" className="col-span-1" onClick={() => setItems(items.filter((_, i) => i !== idx))} disabled={items.length === 1}><Trash2 className="w-4 h-4" /></Button>
                </div>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={() => setItems([...items, { description: '', quantity: 1, unit_amount_dollars: 0 }])}><Plus className="w-4 h-4 mr-1" />Add item</Button>
          </div>
          <div><Label>Notes (optional)</Label><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Thanks for your business!" /></div>
          <div className="flex items-center justify-between pt-2 border-t">
            <span className="text-muted-foreground">Total</span>
            <span className="text-2xl font-bold">{formatMoney(total, currency)}</span>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={save} disabled={saving || !clientId || items.some(i => !i.description)}>{saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}Create invoice</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InvoiceViewDialog({ invoice, onOpenChange, token, refresh, stripeConfigured }) {
  const [link, setLink] = useState('');
  useEffect(() => {
    if (invoice) {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setLink(`${origin}/pay/${invoice.public_token}`);
    }
  }, [invoice]);

  if (!invoice) return null;
  const del = async () => {
    if (!confirm('Delete this invoice?')) return;
    try { await api(`/invoices/${invoice.id}`, { method: 'DELETE', token }); toast.success('Deleted'); onOpenChange(false); refresh(); }
    catch (e) { toast.error(e.message); }
  };

  return (
    <Dialog open={!!invoice} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <div>
              <DialogTitle>{invoice.invoice_number}</DialogTitle>
              <DialogDescription>Created {new Date(invoice.created_at).toLocaleDateString()}</DialogDescription>
            </div>
            <StatusBadge status={invoice.status} />
          </div>
        </DialogHeader>
        <div className="space-y-4">
          <div className="bg-slate-50 dark:bg-slate-900 p-3 rounded-md">
            <div className="text-xs text-muted-foreground">Billed to</div>
            <div className="font-medium">{invoice.clients?.name}</div>
            <div className="text-sm text-muted-foreground">{invoice.clients?.email}</div>
          </div>
          <div className="space-y-1">
            {invoice.line_items?.map((li) => (
              <div key={li.id} className="flex justify-between text-sm py-1.5 border-b last:border-0">
                <span>{li.description} <span className="text-muted-foreground">× {li.quantity}</span></span>
                <span>{formatMoney(Number(li.unit_amount) * li.quantity, invoice.currency)}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between items-center pt-2 border-t font-semibold">
            <span>Total</span>
            <span className="text-xl">{formatMoney(invoice.total_amount, invoice.currency)}</span>
          </div>
          {invoice.notes && <div className="text-sm text-muted-foreground italic">{invoice.notes}</div>}

          <div className="bg-gradient-to-br from-indigo-50 to-violet-50 dark:from-indigo-950/30 dark:to-violet-950/30 p-4 rounded-lg space-y-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">Payment link to share with client</Label>
            <div className="flex gap-2">
              <Input readOnly value={link} className="font-mono text-xs" />
              <Button variant="outline" onClick={() => { navigator.clipboard.writeText(link); toast.success('Link copied!'); }}><Copy className="w-4 h-4" /></Button>
              <Button variant="outline" asChild><a href={link} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4" /></a></Button>
            </div>
            <p className="text-xs text-muted-foreground">{stripeConfigured ? 'Client can pay via Stripe Checkout. Status will auto-update to Paid.' : 'Demo mode: client sees a "Mark as paid" button (since Stripe keys are placeholders).'}</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="destructive" onClick={del}><Trash2 className="w-4 h-4 mr-2" />Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
