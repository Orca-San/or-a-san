-- Apply after configuring organization RLS, before deploying the review interface.
begin;
alter table public.bids add column if not exists review_data jsonb not null default '{}',
  add column if not exists review_stamp text not null default '';
alter table public.compositions add column if not exists provenance jsonb not null default '{}';
alter table public.budget_items add column if not exists composition_snapshot jsonb;
alter table public.organizations add column if not exists evidence_library jsonb not null default '[]';

-- Replace the item list in one transaction. Table privileges and RLS stay in effect.
create or replace function public.orcasan_replace_items(p_bid uuid,p_rows jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform id from public.bids where id=p_bid for update;
  if not found then raise exception 'Licitação indisponível'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Itens inválidos'; end if;
  delete from public.budget_items where bid_id=p_bid;
  insert into public.budget_items(bid_id,position,stage,code,description,unit,quantity,unit_price,composition_snapshot)
  select p_bid,x.position,x.stage,x.code,x.description,x.unit,x.quantity,x.unit_price,x.composition_snapshot
    from jsonb_to_recordset(p_rows) as x(position int,stage text,code text,description text,unit text,
      quantity numeric,unit_price numeric,composition_snapshot jsonb);
end $$;

create or replace function public.orcasan_replace_library(p_org uuid,p_rows jsonb,p_evidence jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare r jsonb; c uuid; previous jsonb;
begin
  select evidence_library into strict previous from public.organizations where id=p_org for update;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_typeof(p_evidence) is distinct from 'array'
    then raise exception 'Biblioteca inválida'; end if;
  if jsonb_array_length(p_evidence)>0 then
    update public.organizations set evidence_library=previous || coalesce((
      select jsonb_agg(entry) from jsonb_array_elements(p_evidence) entry
      where not exists(select 1 from jsonb_array_elements(previous) existing where existing->>'id'=entry->>'id')
    ),'[]'::jsonb) where id=p_org;
  end if;
  delete from public.compositions where organization_id=p_org;
  for r in select value from jsonb_array_elements(p_rows) loop
    insert into public.compositions(organization_id,code,title,unit,unit_cost,note,provenance)
    values(p_org,r->>'code',r->>'title',r->>'unit',(r->>'unit_cost')::numeric,r->>'note',r->'provenance') returning id into c;
    insert into public.composition_inputs(composition_id,input_type,description,unit,quantity,unit_cost)
      select c,x.input_type,x.description,x.unit,x.quantity,x.unit_cost
      from jsonb_populate_recordset(null::public.composition_inputs,r->'inputs') x;
  end loop;
end $$;
revoke all on function public.orcasan_replace_items(uuid,jsonb),public.orcasan_replace_library(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.orcasan_replace_items(uuid,jsonb),public.orcasan_replace_library(uuid,jsonb,jsonb) to authenticated;
commit;
