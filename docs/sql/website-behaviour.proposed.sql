-- REVIEW ONLY. Requires owner approval. No historical import, payment or progress writes.
-- Use the existing private marketing schema, service role and expiry policy.
begin;
create table marketing_attribution.website_activity (
  session_id uuid not null references marketing_attribution.sessions(id) on delete cascade,
  visit uuid not null default gen_random_uuid(),
  seq integer not null default 0 check (seq between 0 and 1199),
  recorded timestamptz not null default statement_timestamp(),
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  excluded boolean not null default false,
  data jsonb not null check (jsonb_typeof(data)='object' and octet_length(data::text)<16384),
  primary key(session_id,visit,seq)
);
create index website_period on marketing_attribution.website_activity(recorded);
create unique index website_evidence on marketing_attribution.website_activity((data->>'kind'),(data->>'ref'))
  where data ? 'ref';
alter table marketing_attribution.website_activity enable row level security;
revoke all on marketing_attribution.website_activity from public,anon,authenticated,service_role;

-- The existing private schema owns the definer functions. Public wrappers have no
-- elevated privileges. Only the website service may execute either layer.
create function marketing_attribution.website_append(sid uuid,payload jsonb,actor uuid,country text)
returns boolean language plpgsql security definer set search_path='' as $$
declare blocked boolean;
begin
  perform 1 from marketing_attribution.sessions s, marketing_attribution.acquisition_control a
    where s.id=sid and s.tracking_basis='explicit_consent' and s.consent_version='v1'
      and s.consent_revoked_at is null and s.expires_at>now() and s.consent_granted_at<=now()
      and a.singleton and a.enabled and a.individual_attribution_enabled and a.acquisition_start_at<=now()
    for update of s;
  if not found then return false; end if;
  blocked:=coalesce((payload->>'test')::boolean,false)
    or (actor is not null and (not public.marketing_reporting_eligible_v1(actor)
      or exists(select from marketing_attribution.customer_privacy_preferences
                where user_id=actor and attribution_withdrawn_at is not null)));
  if blocked then
    insert into marketing_attribution.website_activity(session_id,country_code,excluded,data)
      select sid,'ZZ',true,'{}' where not exists(
        select from marketing_attribution.website_activity where session_id=sid and excluded);
    return true;
  end if;
  if exists(select from marketing_attribution.website_activity where session_id=sid and excluded) then return true; end if;
  if payload ? 'events' and not (payload ?| array['kind','ref'])
     and jsonb_array_length(payload->'events') between 1 and 32 then
    insert into marketing_attribution.website_activity(session_id,visit,seq,country_code,data)
      values(sid,(payload->>'visit')::uuid,(payload->>'seq')::int,country,payload-'test'-'visit'-'seq')
      on conflict do nothing;
  elsif payload->>'kind' in ('vip','challenge','invitation','membership')
       and payload->>'ref' ~ '^(cs_live_[A-Za-z0-9_-]{8,200}|[0-9a-f-]{36})$' then
    insert into marketing_attribution.website_activity(session_id,country_code,data)
      values(sid,'ZZ',jsonb_build_object('kind',payload->>'kind','ref',payload->>'ref'))
      on conflict do nothing;
  else return false;
  end if;
  return true;
end $$;

create function marketing_attribution.website_report(lo timestamptz,hi timestamptz)
returns jsonb language sql stable security definer set search_path='' as $$
with retained as materialized (
  select a.* from marketing_attribution.website_activity a
    join marketing_attribution.sessions s on s.id=a.session_id
  where s.consent_revoked_at is null and s.tracking_basis='explicit_consent'
    and a.recorded>=statement_timestamp()-interval '30 days'
    and not exists(select from marketing_attribution.website_activity x where x.session_id=a.session_id and x.excluded)
    and not exists(select from marketing_attribution.touchpoints q where q.session_id=a.session_id
      and concat_ws('_',q.utm_source,q.utm_campaign,q.external_ad_id) ~* '(^|_)(owner_qa|qa|synthetic|test)(_|-|$)')
    and not exists(select from marketing_attribution.lead_registrations l
      join marketing_attribution.identity_links i on i.lead_id=l.lead_id and i.revoked_at is null
      where l.session_id=a.session_id and (not public.marketing_reporting_eligible_v1(i.user_id)
        or exists(select from marketing_attribution.customer_privacy_preferences p
          where p.user_id=i.user_id and p.attribution_withdrawn_at is not null)))
), scoped as materialized (
  select * from retained where recorded>=lo and recorded<hi
), cohort as (
  select distinct session_id from scoped where data ? 'events'
), facts as (
  select session_id,data->>'kind' as kind,recorded as at_time,data->>'ref' as ref
    from scoped where data ? 'kind'
  union all
  select c.session_id,v.kind,v.at_time,null from cohort c
    join analysis48.diary d on d.attribution=c.session_id
    cross join lateral (values ('analysis',d.registered),('diary',d.submitted)) v(kind,at_time)
    where d.verified is not null and d.registered is not null
      and v.at_time>=lo and v.at_time<hi
      and not exists(select from public."User" u where lower(btrim(u.email))=lower(btrim(d.email))
        and not public.marketing_reporting_eligible_v1(u.id))
  union all
  select c.session_id,'webinar',r.registered_at,null from cohort c
    join marketing_attribution.lead_registrations l using(session_id)
    join webinar_access.registrations r on r.waitlist_id=l.registration_id and r.registered_at=l.recorded_at
    join public.vip_webinars w on w.id=r.webinar_id and w.slug=l.resource_key
    where l.resource_type='webinar' and l.resource_key='post-workout-nutrition'
      and r.registered_at>=lo and r.registered_at<hi
      and not exists(select from public."User" u where lower(btrim(u.email))=lower(btrim(r.email))
        and not public.marketing_reporting_eligible_v1(u.id))
), batches as (
  select b.session_id as visitor,b.visit,b.seq,b.recorded,b.country_code as country,
    b.data->>'page' as page,b.data->>'device' as device,b.data->'events' as events,
    coalesce(t.utm_source,t.acquisition_source,'unknown') as source,
    coalesce(t.external_campaign_id,t.utm_campaign,t.campaign_id::text,'unknown') as campaign,
    coalesce(t.external_ad_id,'unknown') as ad,t.event_key as touch
  from scoped b left join lateral (
    select p.* from marketing_attribution.touchpoints p where p.session_id=b.session_id
      and (p.event_key=(b.data->>'touch')::uuid or (b.data->>'touch' is null
        and p.recorded_at between b.recorded-interval '30 minutes' and b.recorded))
    order by (p.acquisition_source is distinct from 'unknown') desc, p.recorded_at desc limit 1
  ) t on true where b.data ? 'events'
  order by b.recorded,b.visit,b.seq limit 20001
)
select jsonb_build_object(
  'first',(select min(recorded) from retained where data ? 'events'),
  'last',(select max(recorded) from retained where data ? 'events'),
  'batches',coalesce((select jsonb_agg(to_jsonb(b)) from batches b),'[]'),
  'facts',coalesce((select jsonb_agg(jsonb_build_object('visitor',session_id,'kind',kind,
    'at',at_time,'ref',case when kind<>'vip' then ref end)) from facts),'[]'))
$$;

-- Only match the exact subscription returned for an eligible website checkout.
create function marketing_attribution.website_paid(sub text,member uuid,price text)
returns timestamptz language sql stable security definer set search_path='' as $$
  select min(e.occurred_at) from stripe_lifecycle.bindings b
  join stripe_lifecycle.prices p on p.price_id=b.price_id and p.entitlement_tier is null
  join commercial_reporting.events e on e.subscription_id=b.id and e.user_id=b.user_id
  join commercial_reporting.transactions t on t.lineage_key=e.lineage_key and t.user_id=e.user_id
    and t.transaction_id=e.body->>'transaction_id' and t.product_id=p.product_id
  where b.subscription_id=sub and b.price_id=price and b.user_id=member and b.history_complete
    and public.marketing_reporting_eligible_v1(member)
    and not exists(select from marketing_attribution.customer_privacy_preferences x
      where x.user_id=member and x.attribution_withdrawn_at is not null)
    and e.environment='Production' and e.provider='stripe' and t.environment='Production' and t.provider='stripe'
    and e.event_type in ('purchase','trial_conversion') and e.body->>'payment_status'='paid'
    and e.body->>'origin' is distinct from 'historical_import'
    and not t.refunded and t.verified_at is not null and t.money->>'status'='verified'
    and t.money->>'basis'='stripe_captured_charge'
    and case when t.money->>'amount' ~ '^[0-9]+([.][0-9]+)?$' then (t.money->>'amount')::numeric>0 else false end
$$;

create function public.marketing_website_append_v1(sid uuid,payload jsonb,actor uuid,country text)
returns boolean language sql security invoker set search_path='' as $$
  select marketing_attribution.website_append(sid,payload,actor,country)
$$;
create function public.marketing_website_report_v1(lo timestamptz,hi timestamptz)
returns jsonb language sql stable security invoker set search_path='' as $$
  select marketing_attribution.website_report(lo,hi)
$$;
create function public.marketing_website_paid_v1(sub text,member uuid,price text)
returns timestamptz language sql stable security invoker set search_path='' as $$
  select marketing_attribution.website_paid(sub,member,price)
$$;

revoke all on function marketing_attribution.website_append,marketing_attribution.website_report,
  marketing_attribution.website_paid,public.marketing_website_append_v1,
  public.marketing_website_report_v1,public.marketing_website_paid_v1 from public,anon,authenticated;
grant execute on function marketing_attribution.website_append,marketing_attribution.website_report,
  marketing_attribution.website_paid,public.marketing_website_append_v1,
  public.marketing_website_report_v1,public.marketing_website_paid_v1 to service_role;
-- Existing pg_cron. No new service. Revocation already takes effect at read/write time.
select cron.schedule('marketing-website-expiry','17 * * * *',$job$
  delete from marketing_attribution.website_activity a where recorded<now()-interval '30 days'
    or exists(select from marketing_attribution.sessions s where s.id=a.session_id and s.consent_revoked_at is not null)
$job$);
commit;
