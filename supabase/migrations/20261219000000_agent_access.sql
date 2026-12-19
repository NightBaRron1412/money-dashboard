-- Only the existing server gateway can manage credentials or stage a change.
create table public.money_agent_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.money_owner_id(),
  label text not null check (length(label) between 1 and 60),
  token_hash text unique not null,
  can_write boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz
);
create table public.money_agent_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default public.money_owner_id(),
  key_id uuid not null references public.money_agent_keys(id),
  resource text not null,
  operation text not null check(operation in ('create','update','delete')),
  record_id uuid not null default gen_random_uuid(),
  fields jsonb,
  prior jsonb,
  created_at timestamptz not null default now(),
  applied_at timestamptz
);
create index money_agent_history on public.money_agent_changes(key_id,created_at desc);
alter table public.money_agent_keys enable row level security;
alter table public.money_agent_changes enable row level security;
revoke all on public.money_agent_keys,public.money_agent_changes from public, anon, authenticated;
grant select,insert,update on public.money_agent_keys,public.money_agent_changes to anon,service_role;
create policy agent_gateway on public.money_agent_keys for all to anon
 using (user_id=public.money_owner_id() and public.money_gateway_authorized())
 with check (user_id=public.money_owner_id() and public.money_gateway_authorized());
create policy agent_gateway on public.money_agent_changes for all to anon
 using (user_id=public.money_owner_id() and public.money_gateway_authorized())
 with check (user_id=public.money_owner_id() and public.money_gateway_authorized());

-- Commit only a server-validated preview. Lock it for retry safety. Never accept SQL,
-- table names or patch values from an RPC caller. RLS applies to every operation.
create function public.money_apply_change(p_key uuid, p_change uuid) returns uuid
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  uid uuid := public.money_owner_id();
  c public.money_agent_changes;
  target text;
  owner_col text;
  cols text;
  vals text;
  current_row jsonb;
  linked uuid;
  cc public.money_credit_card_charges;
  card public.money_credit_cards;
  tx public.money_transactions;
  affected integer;
begin
  perform 1 from public.money_agent_keys where id=p_key and user_id=uid and can_write
    and revoked_at is null and expires_at>now() for share;
  if not found then raise exception 'Invalid access'; end if;
  select * into strict c from public.money_agent_changes
    where id=p_change and key_id=p_key and user_id=uid for update;
  if c.applied_at is not null then return c.record_id; end if;
  if c.created_at < now()-interval '10 minutes' then raise exception 'Expired preview'; end if;
  if c.resource not in ('accounts','transactions','goals','goal_accounts','allocation_plans',
    'settings','holdings','subscriptions','dividends','credit_cards','credit_card_charges',
    'credit_card_payments','net_worth_snapshots','capture_drafts','reconciliation_sessions',
    'reconciliation_actions') then raise exception 'Invalid resource'; end if;
  target := 'money_'||c.resource;
  owner_col := case when c.resource like 'reconciliation_%' then 'owner_id' else 'user_id' end;
  if c.fields ?| array['id','user_id','owner_id','pin_hash','locked_until','failed_attempts',
     'created_at','linked_transaction_id','linked_charge_id','refunded_amount'] then
    raise exception 'Protected field';
  end if;
  if c.operation <> 'create' then
    execute format('select to_jsonb(t) from public.%I t where id=$1 and %I=$2 for update',target,owner_col)
      into current_row using c.record_id,uid;
    if current_row is null or c.prior is null or exists (
      select 1 from jsonb_each(c.prior) f where current_row->f.key is distinct from f.value
    ) then
      raise exception 'Record changed. Preview again';
    end if;
    if c.resource='transactions' and current_row->>'linked_charge_id' is not null
      and (c.operation='delete' or c.fields - array['personal_share_percent','shared_with','goal_id','is_recurring','recurrence','exclude_from_monthly'] <> '{}'::jsonb) then
      raise exception 'Edit through the card purchase';
    end if;
  end if;
  if c.resource='settings' and c.operation<>'update' then raise exception 'Update settings only'; end if;
  if c.operation='delete' then
    if c.resource in ('accounts','credit_cards','goals','reconciliation_sessions')
      or (c.resource='holdings' and exists(select 1 from public.money_dividends where holding_id=c.record_id))
      then raise exception 'Avoid cascading deletes'; end if;
    if c.resource='credit_card_charges' then
      linked := (current_row->>'linked_transaction_id')::uuid;
      delete from public.money_transactions where id=linked and linked_charge_id=c.record_id and user_id=uid;
      if linked is not null and not found then raise exception 'Inconsistent purchase link'; end if;
    end if;
    execute format('delete from public.%I where id=$1 and %I=$2',target,owner_col) using c.record_id,uid;
  else
    select string_agg(format('%I',k),',' order by k), string_agg(format('v.%I',k),',' order by k)
      into cols,vals from jsonb_object_keys(c.fields) k;
    if c.operation='create' then
      execute format('insert into public.%I (id,%I,%s) select $1,$2,%s from jsonb_populate_record(null::public.%I,$3) v',
        target,owner_col,cols,vals,target) using c.record_id,uid,c.fields;
    else
      execute format('update public.%I set (%s)=(select %s from jsonb_populate_record(null::public.%I,$3) v) where id=$1 and %I=$2',
        target,cols,vals,target,owner_col) using c.record_id,uid,c.fields;
    end if;
  end if;
  get diagnostics affected = row_count;
  if affected<>1 then raise exception 'Expected one change'; end if;
  if c.resource='credit_card_charges' and c.operation<>'delete' then
    select * into strict cc from public.money_credit_card_charges where id=c.record_id and user_id=uid;
    select * into strict card from public.money_credit_cards where id=cc.card_id and user_id=uid;
    if c.operation='create' then
      insert into public.money_transactions(user_id,type,date,amount,currency,merchant,category,notes,linked_charge_id)
        values(uid,'expense',cc.date,cc.amount,card.currency,cc.merchant,cc.category,'CC: '||card.name||coalesce(' — '||cc.notes,''),cc.id)
        returning id into linked;
      update public.money_credit_card_charges set linked_transaction_id=linked where id=cc.id and user_id=uid;
    elsif cc.linked_transaction_id is not null then
      update public.money_transactions set date=cc.date,amount=cc.amount,currency=card.currency,
        merchant=cc.merchant,category=cc.category,notes='CC: '||card.name||coalesce(' — '||cc.notes,'')
        where id=cc.linked_transaction_id and linked_charge_id=cc.id and user_id=uid;
      if not found then raise exception 'Inconsistent purchase link'; end if;
    end if;
  elsif c.resource='transactions' and c.operation<>'delete' then
    select * into strict tx from public.money_transactions where id=c.record_id and user_id=uid;
    if tx.type='transfer' then
      if tx.from_account_id is null or tx.to_account_id is null or tx.from_account_id=tx.to_account_id
        or tx.account_id is not null or not exists(select 1 from public.money_accounts where id=tx.from_account_id and currency=tx.currency and user_id=uid)
        or not exists(select 1 from public.money_accounts where id=tx.to_account_id and user_id=uid and (currency=tx.currency or tx.received_amount>0))
        then raise exception 'Invalid transfer'; end if;
    elsif tx.linked_charge_id is null and (tx.from_account_id is not null or tx.to_account_id is not null or not exists
      (select 1 from public.money_accounts where id=tx.account_id and currency=tx.currency and user_id=uid))
      then raise exception 'Check transaction account and currency';
    end if;
  end if;
  if c.resource='credit_card_payments' and c.operation<>'delete' and exists(
    select 1 from public.money_credit_card_payments p
      join public.money_accounts a on a.id=p.account_id
      join public.money_credit_cards b on b.id=p.card_id
      where p.id=c.record_id and a.currency<>b.currency
  ) then raise exception 'Different payment currencies'; end if;
  if c.resource='holdings' and c.operation<>'delete' and not exists(
    select 1 from public.money_holdings h join public.money_accounts a on a.id=h.account_id
    where h.id=c.record_id and a.user_id=uid and a.type='investing'
  ) then raise exception 'Expected investment account'; end if;
  if c.resource='allocation_plans' and c.fields->>'is_active'='true' then
    update public.money_allocation_plans set is_active=false where user_id=uid and id<>c.record_id and is_active;
  end if;
  update public.money_agent_changes set applied_at=now(),fields=null,prior=null where id=c.id;
  return c.record_id;
end $$;
revoke all on function public.money_apply_change(uuid,uuid) from public,authenticated;
grant execute on function public.money_apply_change(uuid,uuid) to anon,service_role;

-- Scrub the contents of abandoned previews on subsequent use. Keep only audit metadata.
create function public.money_expire_agent_previews() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  update public.money_agent_changes set fields=null,prior=null
    where user_id=public.money_owner_id() and applied_at is null and fields is not null
    and created_at < now()-interval '10 minutes';
  return null;
end $$;
revoke all on function public.money_expire_agent_previews() from public,anon,authenticated;
create trigger expire_agent_previews after insert on public.money_agent_changes
for each statement execute function public.money_expire_agent_previews();
