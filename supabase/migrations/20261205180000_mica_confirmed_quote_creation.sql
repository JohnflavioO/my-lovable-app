create table if not exists public.muse_quote_drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company_id uuid not null,
  client_id uuid not null references public.clients(id),
  product_id uuid not null references public.products(id),
  quantity integer not null check (quantity between 1 and 1000),
  discount_percent numeric(7,4) not null default 0 check (discount_percent between 0 and 100),
  payment_method text not null check (payment_method in ('cartao','pix','boleto','dinheiro','transferencia')),
  installments integer not null default 1 check (installments between 1 and 24),
  shipping_cost numeric(14,2) not null default 0 check (shipping_cost >= 0),
  shipping_method text,
  notes text,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  status text not null default 'pending' check (status in ('pending','processing','consumed','expired')),
  quote_id uuid references public.quotes(id),
  created_at timestamptz not null default now(),
  consumed_at timestamptz
);
create index if not exists idx_muse_quote_drafts_user_status on public.muse_quote_drafts(user_id, status, expires_at);
alter table public.muse_quote_drafts enable row level security;
revoke all on public.muse_quote_drafts from anon, authenticated;
grant all on public.muse_quote_drafts to service_role;
