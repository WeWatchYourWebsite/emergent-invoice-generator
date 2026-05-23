export const SETUP_SQL = `-- Invoice Generator Schema
create extension if not exists "pgcrypto";

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null,
  email text not null,
  address text,
  created_at timestamptz default now()
);
create index if not exists clients_user_idx on public.clients(user_id);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  client_id uuid not null references public.clients(id) on delete cascade,
  invoice_number text not null,
  status text not null default 'unpaid',
  currency text not null default 'usd',
  total_amount bigint not null default 0,
  notes text,
  due_date date,
  public_token uuid not null default gen_random_uuid() unique,
  stripe_session_id text,
  paid_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists invoices_user_idx on public.invoices(user_id);
create index if not exists invoices_client_idx on public.invoices(client_id);
create index if not exists invoices_token_idx on public.invoices(public_token);

create table if not exists public.line_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text not null,
  quantity integer not null default 1,
  unit_amount bigint not null default 0,
  position integer not null default 0
);
create index if not exists line_items_invoice_idx on public.line_items(invoice_id);

-- Disable RLS for MVP (we filter by user_id in app code with service role)
alter table public.clients disable row level security;
alter table public.invoices disable row level security;
alter table public.line_items disable row level security;
`;
