alter table public.money_accounts
  add column if not exists balance_details jsonb
  check (jsonb_typeof(balance_details) = 'object');
