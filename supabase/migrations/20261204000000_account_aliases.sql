-- Other names captures may use for an account or card ("TD debit", a Wallet card
-- name, "•1234"). Matched by the inbox; empty by default.
alter table public.money_accounts
  add column if not exists aliases text[] not null default '{}' check (cardinality(aliases) <= 20);
alter table public.money_credit_cards
  add column if not exists aliases text[] not null default '{}' check (cardinality(aliases) <= 20);
