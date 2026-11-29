-- Transaction inbox: alerts, receipts and Wallet taps become reviewable drafts.
-- Only parsed fields and a short redacted excerpt are kept; the excerpt is
-- cleared when the draft is resolved.
create table if not exists public.money_capture_drafts (
  id             uuid primary key default uuid_generate_v4(),
  user_id        uuid not null default '00000000-0000-0000-0000-000000000001'::uuid,
  status         text not null default 'pending' check (status in ('pending','confirmed','linked','dismissed')),
  source         text not null default 'manual' check (source in ('sms','notification','email','receipt','screenshot','wallet','manual')),
  source_label   text check (source_label is null or char_length(source_label) <= 80),
  kind           text not null default 'expense' check (kind in ('expense','income','refund','transfer','card_payment')),
  amount         numeric(12,2) check (amount is null or amount > 0),
  currency       text check (currency is null or currency in ('CAD','USD','EGP')),
  merchant       text check (merchant is null or char_length(merchant) <= 80),
  occurred_on    date not null default current_date,
  card_hint      text check (card_hint is null or char_length(card_hint) <= 80),
  pending        boolean not null default false,
  uncertain      text[] not null default '{}',
  excerpt        text check (excerpt is null or char_length(excerpt) <= 280),
  dedupe_hash    text not null,
  transaction_id uuid references public.money_transactions(id) on delete set null,
  created_at     timestamptz not null default now(),
  resolved_at    timestamptz,
  unique (user_id, dedupe_hash)
);
create index if not exists idx_capture_drafts_pending on public.money_capture_drafts(user_id, created_at desc) where status = 'pending';

alter table public.money_capture_drafts enable row level security;
revoke all privileges on table public.money_capture_drafts from public, anon, authenticated;
grant select, insert, update, delete on table public.money_capture_drafts to anon;
grant all privileges on table public.money_capture_drafts to service_role;
create policy money_capture_drafts_gateway on public.money_capture_drafts for all to anon
  using (money_gateway_authorized() and user_id = money_owner_id())
  with check (money_gateway_authorized() and user_id = money_owner_id());
