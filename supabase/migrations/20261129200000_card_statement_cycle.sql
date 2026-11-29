-- Statement cycle per card: the day it closes and the day payment is due.
alter table public.money_credit_cards
  add column if not exists statement_day smallint check (statement_day between 1 and 31),
  add column if not exists due_day smallint check (due_day between 1 and 31);
