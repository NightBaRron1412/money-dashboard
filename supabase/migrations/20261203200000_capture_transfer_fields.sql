-- Bank transfer alerts (QNB IPN): which way the money moved on the alert's account,
-- the bank's reference (also the duplicate key), and the exact time the alert states.
alter table public.money_capture_drafts
  add column if not exists direction   text check (direction is null or direction in ('in','out')),
  add column if not exists reference   text check (reference is null or char_length(reference) <= 40),
  add column if not exists occurred_at timestamptz;
