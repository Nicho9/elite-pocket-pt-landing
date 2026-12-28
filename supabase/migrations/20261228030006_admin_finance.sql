-- MAIN only. Append-only records, no browser grants. Each correction is a new version.
begin;
create table admin_reporting.finance_entries (
  id uuid not null, revision integer not null check(revision>0), actor uuid not null,
  recorded timestamptz not null default now(), body jsonb not null check(jsonb_typeof(body)='object'),
  primary key(id,revision)
);
alter table admin_reporting.finance_entries enable row level security;
revoke all on admin_reporting.finance_entries from public,anon,authenticated,service_role;
create view admin_reporting.latest as
 select distinct on(id) id,revision,body from admin_reporting.finance_entries order by id,revision desc;
revoke all on admin_reporting.latest from public,anon,authenticated,service_role;
create function public.admin_finance_record_v1(actor_id uuid,entry_id uuid,expected integer,entry jsonb)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
begin
  if public.is_admin(actor_id) is not true or expected<0 or entry_id is null or expected is null
     or nullif(trim(entry->>'reference'),'') is null or nullif(trim(entry->>'supplier'),'') is null
     or jsonb_typeof(entry) is distinct from 'object'
     or coalesce(entry->>'amount','') !~ '^[0-9]{1,10}([.][0-9]{1,10})?$'
     or (entry->>'amount')::numeric<=0 or coalesce(entry->>'currency','') !~ '^[A-Z]{3}$'
     or coalesce(entry->>'status','') not in ('Paid','Pending','Estimate','Void') then
    raise exception 'Invalid evidence' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(813047512);
  if coalesce((select revision from admin_reporting.latest where id=entry_id),0)<>expected or exists (
    select 1 from admin_reporting.latest l where l.id<>entry_id and l.body->>'status'<>'Void'
    and lower(trim(l.body->>'supplier'))=lower(trim(entry->>'supplier'))
    and lower(trim(l.body->>'reference'))=lower(trim(entry->>'reference'))
  ) then raise exception 'Conflicting entry' using errcode='23505'; end if;
  if entry->>'parent' is not null and entry->>'status'<>'Void' and (
    not exists(select from admin_reporting.latest l where l.id=(entry->>'parent')::uuid and l.id<>entry_id
      and l.body->>'status'='Paid' and l.body->>'interval' in ('Monthly','Annual'))
    or exists(select from admin_reporting.latest l where l.body->>'parent'=entry->>'parent' and l.id<>entry_id
      and l.body->>'status'<>'Void')
  ) then raise exception 'Renewal already reconciled or missing' using errcode='23505'; end if;
  insert into admin_reporting.finance_entries(id,revision,actor,body) values(entry_id,expected+1,actor_id,entry);
  return expected+1;
end $$;

create function public.admin_finance_snapshot_v1()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
select jsonb_build_object('asOf',now(),
'entries',coalesce((select jsonb_agg(jsonb_build_object('id',id,'revision',revision,'recorded',recorded,'body',body)
 order by recorded desc,revision desc) from admin_reporting.finance_entries),'[]'::jsonb),
'sales',coalesce((select jsonb_agg(jsonb_build_object(
 'key','main:Production:'||s.provider||':'||md5(s.transaction_id),'channel',s.provider,'product',s.product,
 'plan',s.plan,'kind',s.kind,'refund',s.refunded,'currency',s.money->>'currency','basis',s.money->>'basis',
 'amount',case when s.money->>'status'='verified' then s.money->>'amount' end,
 'purchased',s.purchased,'start',o.body->>'period_start','end',o.body->>'period_end',
 'current',s.latest and (c.body->>'paying')::boolean and (c.body->>'provider_access_active')::boolean
   and c.body->>'payment_status'='paid' and c.body->>'verification'='verified' and (c.body->>'transaction_refunded')::boolean is false,
 'renew',c.body->'auto_renew') order by s.purchased desc)
 from admin_reporting.sales s
 left join admin_reporting.terms c on c.lineage_key=s.lineage_key and c.user_id=s.user_id and c.provider=s.provider
 left join lateral (select body from commercial_reporting.observations x where x.environment='Production'
    and x.provider=s.provider and x.lineage_key=s.lineage_key and x.user_id=s.user_id and x.body->>'transaction_id'=s.transaction_id
    order by x.effective_at desc,x.observation_key desc limit 1) o on true
 where public.marketing_reporting_eligible_v1(s.user_id)),'[]'::jsonb),
'ads',coalesce((select jsonb_agg(jsonb_build_object(
 'key','meta:'||md5(account_id::text||':'||campaign_id::text||':'||report_day::text),
 'date',report_day,'zone',timezone_name,'amount',spend::text,'currency',currency,'retrieved',retrieved_at,'campaign',campaign_name))
 from meta_paid.daily where grain='campaign'),'[]'::jsonb))
$$;
revoke all on function public.admin_finance_snapshot_v1(),public.admin_finance_record_v1(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.admin_finance_snapshot_v1(),public.admin_finance_record_v1(uuid,uuid,integer,jsonb) to service_role;
commit;
