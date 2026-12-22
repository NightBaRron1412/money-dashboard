-- Owner-approved, resource-bound MCP OAuth grants. No raw secret or code is stored.
create table public.money_oauth_grants (
  key_id uuid primary key references public.money_agent_keys(id),
  user_id uuid not null default public.money_owner_id(),
  client_id text not null,
  redirect_uri text not null,
  resource text not null,
  code_hash text unique,
  code_challenge text not null,
  code_expires_at timestamptz not null,
  access_hash text unique,
  access_expires_at timestamptz
);
create table public.money_oauth_refresh_tokens (
  token_hash text primary key,
  user_id uuid not null default public.money_owner_id(),
  key_id uuid not null references public.money_oauth_grants(key_id),
  used_at timestamptz
);
create index money_oauth_refresh_key on public.money_oauth_refresh_tokens(key_id);
alter table public.money_oauth_grants enable row level security;
alter table public.money_oauth_refresh_tokens enable row level security;
revoke all on public.money_oauth_grants, public.money_oauth_refresh_tokens from public, anon, authenticated;
grant select, insert, update on public.money_oauth_grants, public.money_oauth_refresh_tokens to anon, service_role;
create policy oauth_gateway on public.money_oauth_grants for all to anon
 using (user_id=public.money_owner_id() and public.money_gateway_authorized())
 with check (user_id=public.money_owner_id() and public.money_gateway_authorized());
create policy oauth_gateway on public.money_oauth_refresh_tokens for all to anon
 using (user_id=public.money_owner_id() and public.money_gateway_authorized())
 with check (user_id=public.money_owner_id() and public.money_gateway_authorized());

create function public.money_oauth_issue(p_key_hash text, p_code_hash text, p_client text, p_redirect text, p_challenge text, p_resource text, p_can_write boolean) returns uuid
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare k uuid; uid uuid := public.money_owner_id();
begin
  insert into public.money_agent_keys(user_id,label,token_hash,can_write,expires_at)
    values(uid,case when p_can_write then 'ChatGPT OAuth (read/write)' else 'ChatGPT OAuth (read-only)' end,p_key_hash,p_can_write,now()+interval '90 days') returning id into k;
  insert into public.money_oauth_grants(key_id,user_id,client_id,redirect_uri,resource,code_hash,code_challenge,code_expires_at)
    values(k,uid,p_client,p_redirect,p_resource,p_code_hash,p_challenge,now()+interval '5 minutes');
  return k;
end $$;

-- The key row is always locked first for exchange, refresh and authentication. Revoking it
-- through Settings takes effect for both access tokens and refresh tokens.
create function public.money_oauth_exchange(p_client text, p_resource text, p_access_hash text, p_refresh_hash text, p_code_hash text, p_redirect text, p_challenge text) returns text
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare k uuid; granted_write boolean; uid uuid := public.money_owner_id();
begin
  select a.id,a.can_write into k,granted_write from public.money_agent_keys a join public.money_oauth_grants g on g.key_id=a.id
    where a.user_id=uid and g.user_id=uid and a.revoked_at is null and a.expires_at>now()
    and g.code_hash=p_code_hash and g.code_expires_at>now() and g.client_id=p_client and g.redirect_uri=p_redirect and g.code_challenge=p_challenge and g.resource=p_resource
    for update of a;
  if k is null then return null; end if;
  update public.money_oauth_grants set code_hash=null,access_hash=p_access_hash,access_expires_at=now()+interval '1 hour'
    where key_id=k and user_id=uid and code_hash=p_code_hash and code_expires_at>now();
  if not found then return null; end if;
  insert into public.money_oauth_refresh_tokens(token_hash,user_id,key_id) values(p_refresh_hash,uid,k);
  return case when granted_write then 'money:read money:write' else 'money:read' end;
end $$;

create function public.money_oauth_refresh(p_client text, p_resource text, p_access_hash text, p_refresh_hash text, p_old_hash text, p_scope text) returns text
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare k uuid; already_used timestamptz; granted_write boolean; granted_scope text; uid uuid := public.money_owner_id();
begin
  select a.id,a.can_write into k,granted_write from public.money_agent_keys a join public.money_oauth_grants g on g.key_id=a.id
    join public.money_oauth_refresh_tokens r on r.key_id=a.id
    where a.user_id=uid and g.user_id=uid and r.user_id=uid and a.revoked_at is null and a.expires_at>now()
    and r.token_hash=p_old_hash and g.client_id=p_client and g.resource=p_resource for update of a;
  if k is null then return null; end if;
  granted_scope := case when granted_write then 'money:read money:write' else 'money:read' end;
  if p_scope is not null and p_scope<>granted_scope then return null; end if;
  select used_at into already_used from public.money_oauth_refresh_tokens where token_hash=p_old_hash and key_id=k and user_id=uid for update;
  if not found then return null; end if;
  -- A reused refresh token is evidence of replay: invalidate the entire grant.
  if already_used is not null then
    update public.money_agent_keys set revoked_at=now() where id=k and user_id=uid;
    return null;
  end if;
  update public.money_oauth_refresh_tokens set used_at=now() where token_hash=p_old_hash and key_id=k and user_id=uid;
  update public.money_oauth_grants set access_hash=p_access_hash,access_expires_at=now()+interval '1 hour' where key_id=k and user_id=uid;
  insert into public.money_oauth_refresh_tokens(token_hash,user_id,key_id) values(p_refresh_hash,uid,k);
  return granted_scope;
end $$;

create function public.money_oauth_authenticate(p_access_hash text, p_resource text) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare result jsonb; uid uuid := public.money_owner_id();
begin
  update public.money_agent_keys a set last_used_at=now() from public.money_oauth_grants g
    where a.id=g.key_id and a.user_id=uid and g.user_id=uid and a.revoked_at is null and a.expires_at>now()
      and g.access_hash=p_access_hash and g.access_expires_at>now() and g.resource=p_resource returning jsonb_build_object('id',a.id,'can_write',a.can_write) into result;
  return result;
end $$;
revoke all on function public.money_oauth_issue(text,text,text,text,text,text,boolean), public.money_oauth_exchange(text,text,text,text,text,text,text), public.money_oauth_refresh(text,text,text,text,text,text), public.money_oauth_authenticate(text,text) from public,anon,authenticated;
grant execute on function public.money_oauth_issue(text,text,text,text,text,text,boolean), public.money_oauth_exchange(text,text,text,text,text,text,text), public.money_oauth_refresh(text,text,text,text,text,text), public.money_oauth_authenticate(text,text) to anon,service_role;

-- Optional RFC 7009 disconnect endpoint. Possession of a token and its client ID required.
create function public.money_oauth_revoke(p_client text, p_resource text, p_token_hash text) returns void
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare uid uuid := public.money_owner_id();
begin
  update public.money_agent_keys a set revoked_at=now() from public.money_oauth_grants g
    where a.id=g.key_id and a.user_id=uid and g.user_id=uid and a.revoked_at is null
    and g.client_id=p_client and g.resource=p_resource and
    (g.access_hash=p_token_hash or exists(select 1 from public.money_oauth_refresh_tokens r where r.key_id=a.id and r.user_id=uid and r.token_hash=p_token_hash));
end $$;
revoke all on function public.money_oauth_revoke(text,text,text) from public,anon,authenticated;
grant execute on function public.money_oauth_revoke(text,text,text) to anon,service_role;
