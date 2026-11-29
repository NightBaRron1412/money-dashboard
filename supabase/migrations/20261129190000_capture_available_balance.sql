-- Bank alerts often state the available balance; keep it so confirming the draft
-- can record a dated available balance on the account.
alter table public.money_capture_drafts
  add column if not exists available_balance numeric(14,2);
