-- Apply to a test project first, after 06_secure_auth_rls.sql.
begin;
create table if not exists private.orcasan_orders (
  id uuid primary key, email text not null, cycle text not null check(cycle in ('mensal','anual')),
  sub_id text unique, checkout_url text, reserved_at timestamptz not null default now()
);
create table if not exists private.orcasan_payments (
  payment text primary key, order_id uuid not null references private.orcasan_orders(id),
  active boolean not null, until_date timestamptz not null, changed timestamptz not null
);
create index if not exists orcasan_orders_email on private.orcasan_orders(email);
create index if not exists orcasan_payments_order on private.orcasan_payments(order_id);
create table if not exists private.orcasan_legacy_users(id uuid primary key references auth.users(id) on delete cascade);
-- Preserve pre-existing accounts only on the first installation.
do $$ begin
  if to_regprocedure('public.orcasan_checkout(uuid,text,text)') is null then
    insert into private.orcasan_legacy_users select id from auth.users on conflict do nothing;
  end if;
end $$;
create or replace function public.orcasan_checkout(p_id uuid,p_email text,p_cycle text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o private.orcasan_orders;
begin
  insert into private.orcasan_orders(id,email,cycle) values(p_id,p_email,p_cycle) on conflict do nothing;
  if found then return '{"state":"create"}'; end if;
  select * into strict o from private.orcasan_orders where id=p_id for update;
  if o.email<>p_email or o.cycle<>p_cycle then return '{"state":"conflict"}'; end if;
  if o.checkout_url is not null then return jsonb_build_object('state','ready','url',o.checkout_url); end if;
  if o.reserved_at > now()-interval '45 seconds' then return '{"state":"busy"}'; end if;
  update private.orcasan_orders set reserved_at=now() where id=p_id;
  return '{"state":"create"}';
end $$;
create or replace function public.orcasan_checkout_ready(p_id uuid,p_sub text,p_url text) returns boolean
language sql security definer set search_path='' as $$
  update private.orcasan_orders set sub_id=p_sub,checkout_url=p_url where id=p_id and (sub_id is null or sub_id=p_sub) returning true;
$$;
create or replace function public.orcasan_find_order(p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select to_jsonb(o) from private.orcasan_orders o where id=p_id;
$$;
create or replace function public.orcasan_record_payment(p_id uuid,p_payment text,p_approved boolean,p_paid_at timestamptz,p_changed timestamptz) returns boolean
language plpgsql security definer set search_path='' as $$
declare o private.orcasan_orders;
begin
 select * into strict o from private.orcasan_orders where id=p_id;
 insert into private.orcasan_payments as p values(p_payment,p_id,p_approved,
   p_paid_at + case when o.cycle='mensal' then interval '1 month' else interval '1 year' end,p_changed)
 on conflict(payment) do update set active=excluded.active,until_date=excluded.until_date,changed=excluded.changed
 where p.order_id=excluded.order_id and p.changed<=excluded.changed;
 return exists(select 1 from private.orcasan_payments where payment=p_payment and order_id=p_id and active and until_date>now())
   and not exists(select 1 from auth.users where lower(email)=o.email);
end $$;
create or replace function private.orcasan_has_access() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.orcasan_legacy_users where id=auth.uid()) or exists(
   select 1 from auth.users u join private.orcasan_orders o on o.email=lower(u.email)
   join private.orcasan_payments p on p.order_id=o.id where u.id=auth.uid()
   and u.email_confirmed_at is not null and p.active and p.until_date>now());
$$;
revoke all on function public.orcasan_checkout(uuid,text,text),public.orcasan_checkout_ready(uuid,text,text),
 public.orcasan_find_order(uuid),public.orcasan_record_payment(uuid,text,boolean,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.orcasan_checkout(uuid,text,text),public.orcasan_checkout_ready(uuid,text,text),
 public.orcasan_find_order(uuid),public.orcasan_record_payment(uuid,text,boolean,timestamptz,timestamptz) to service_role;
revoke all on function private.orcasan_has_access() from public;
grant execute on function private.orcasan_has_access() to authenticated;
do $$ declare t text; begin
 foreach t in array array['organizations','organization_members','bids','bdi_settings','budget_items','compositions','composition_inputs','documents'] loop
   execute format('drop policy if exists orcasan_paid_access on public.%I',t);
   execute format('create policy orcasan_paid_access on public.%I as restrictive for all to authenticated using ((select private.orcasan_has_access())) with check ((select private.orcasan_has_access()))',t);
 end loop;
end $$;
create table if not exists private.orcasan_metrics (
 visitor uuid not null, event text not null check(event in ('demo','proposta')),
 first_seen timestamptz not null default now(), primary key(visitor,event)
);
create or replace function public.orcasan_metric(p_id uuid,p_event text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 insert into private.orcasan_metrics(visitor,event) values(p_id,p_event) on conflict do nothing;
 return true;
end $$;
revoke all on function public.orcasan_metric(uuid,text) from public,anon,authenticated;
grant execute on function public.orcasan_metric(uuid,text) to service_role;
commit;
