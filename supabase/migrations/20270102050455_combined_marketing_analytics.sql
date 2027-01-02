-- Combined marketing analytics. Additive, service-only. Never replay the original registration migration.
begin;
set local lock_timeout = '4s';
set local statement_timeout = '40s';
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

-- A durable QA label survives expiry of the original marketing touch. No mailbox
-- list in source. Only an exact, original signup attribution can label a lead.
create table webinar_access.qa_registrations (
  registration_id uuid primary key references webinar_access.registrations(id) on delete cascade
);
alter table webinar_access.qa_registrations enable row level security;
revoke all on webinar_access.qa_registrations from public, anon, authenticated, service_role;

create view webinar_access.qa_sources with (security_invoker=true) as
  select distinct r.id from webinar_access.registrations r
  join marketing_attribution.lead_registrations l on l.registration_id=r.waitlist_id
    and l.resource_type='webinar' and l.resource_key='post-workout-nutrition' and l.recorded_at=r.registered_at
  join marketing_attribution.touchpoints t on t.session_id=l.session_id and t.recorded_at<=r.registered_at
  where concat_ws('_',t.utm_source,t.utm_campaign,t.external_ad_id) ~* '(^|_)(owner_qa|qa|synthetic|test)(_|-|$)';
revoke all on webinar_access.qa_sources from public, anon, authenticated, service_role;
insert into webinar_access.qa_registrations select id from webinar_access.qa_sources;

-- Use the same audience classification for registration totals, individual history
-- and exclusions in the website funnel, even after a learner changes device.
create view webinar_access.registration_audience with (security_invoker=true) as
  select r.id,r.waitlist_id,r.registered_at,
    case when exists(select from webinar_access.qa_registrations q where q.registration_id=r.id)
      or exists(select from webinar_access.qa_sources q where q.id=r.id)
      or r.email ~* '([+]eppt-qa([-_][a-z0-9_-]+)?@|@[^@]+[.](test|invalid)$)' then 'qa'
      when newsletter_delivery.internal_contact(r.email) or exists(
        select from public."User" u where lower(btrim(u.email))=r.email
          and not public.marketing_reporting_eligible_v1(u.id)) then 'excluded'
      else 'customer' end as audience
  from webinar_access.registrations r;
revoke all on webinar_access.registration_audience from public,anon,authenticated,service_role;

-- These are observations, never authority to unlock a lesson. Retention follows
-- the existing consented batch via cascade. A replay of a batch cannot add events.
create table webinar_access.activity (
  session_id uuid not null, visit uuid not null, seq int not null,
  position smallint not null check(position between 1 and 32),
  registration_id uuid references webinar_access.registrations(id) on delete cascade,
  member_progress_id uuid references public.vip_webinar_user_progress(id) on delete cascade,
  lesson smallint not null check(lesson between 1 and 7),
  kind text not null check(kind in ('opened','quizOpen','submitted','completed','manual','autoplay',
    'quarter','half','threeQuarters','complete','error')),
  slot smallint check(slot between 1 and 500),
  correct smallint, total smallint,
  occurred_at timestamptz not null,
  primary key(session_id,visit,seq,position),
  foreign key(session_id,visit,seq) references marketing_attribution.website_activity(session_id,visit,seq) on delete cascade,
  check(num_nonnulls(registration_id,member_progress_id)=1),
  check((correct is null and total is null) or (kind='submitted' and correct is not null
    and total is not null and total between 1 and 100 and correct between 0 and total))
);
create index activity_by_registration on webinar_access.activity(registration_id,occurred_at desc);
create index activity_by_member on webinar_access.activity(member_progress_id,occurred_at desc);
alter table webinar_access.activity enable row level security;
revoke all on webinar_access.activity from public,anon,authenticated,service_role;

create function marketing_attribution.save_webinar_activity(sid uuid,payload jsonb,actor uuid,country text,learner_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  reg uuid; account uuid; w uuid; address text; done int; clean jsonb;
  v uuid := (payload->>'visit')::uuid; batch int := (payload->>'seq')::int;
begin
  if payload->>'page' is distinct from '/vip-webinars/post-workout-nutrition'
    or v is null or batch is null or jsonb_typeof(payload->'events') is distinct from 'array'
    or jsonb_array_length(payload->'events') not between 1 and 32 then return false; end if;
  select id into w from public.vip_webinars where slug='post-workout-nutrition' and is_published and access_tier='free';
  if learner_key is not null then
    select r.id,r.email,cardinality(p.section_ids) into reg,address,done
      from webinar_access.progress p join webinar_access.registrations r on r.id=p.registration_id
      where p.browser_key=learner_key and r.webinar_id=w;
  elsif actor is not null then
    select p.id,u.email,case when p.completed then 7 else coalesce(s.sort_order-1,0) end into account,address,done
      from public.vip_webinar_user_progress p join public."User" u on u.id=p.user_id
      left join public.vip_webinar_sections s on s.webinar_id=w and s.id=p.current_section_id
      where p.user_id=actor and p.webinar_id=w;
  end if;
  if reg is null and account is null then return false; end if;

  -- Serialize with withdrawal and the original collector. Never reattach an
  -- existing batch to a different registration after a repeat sign-up.
  perform 1 from marketing_attribution.sessions where id=sid and consent_revoked_at is null for update;
  if not found then return false; end if;
  if exists(select from marketing_attribution.website_activity a
    where a.session_id=sid and a.visit=v and a.seq=batch) then return true; end if;
  -- Tabs may retain old course state after another signup changes the cookie.
  if exists(select from webinar_access.activity x where x.session_id=sid and x.visit=v
    and (x.registration_id is distinct from reg or x.member_progress_id is distinct from account))
    then return false; end if;
  if exists(select from public."User" u join marketing_attribution.customer_privacy_preferences p on p.user_id=u.id
    where lower(btrim(u.email))=lower(btrim(address)) and p.attribution_withdrawn_at is not null)
    then return false; end if;

  -- Never put scores or learner identifiers into marketing batches.
  select jsonb_set(payload,'{events}',jsonb_agg(e-'score' order by i)) into clean
    from jsonb_array_elements(payload->'events') with ordinality as items(e,i);
  if not marketing_attribution.website_append(sid,clean,actor,country) then return false; end if;
  -- Generic collection deliberately drops excluded sessions.
  insert into webinar_access.activity(session_id,visit,seq,position,registration_id,member_progress_id,
    lesson,kind,slot,correct,total,occurred_at)
    select sid,v,batch,i,reg,account,right(e->>'section',1)::int,e->>'kind',(e->>'slot')::int,
      (e#>>'{score,correct}')::int,(e#>>'{score,total}')::int,
      a.recorded - make_interval(secs=>least(60000,greatest(0,(e->>'ago')::int))/1000.0)
    from marketing_attribution.website_activity a
    cross join jsonb_array_elements(payload->'events') with ordinality as items(e,i)
    where a.session_id=sid and a.visit=v and a.seq=batch and not a.excluded
      and e->>'section' ~ '^lesson-[1-7]$'
      and (e->>'kind' in ('opened','quizOpen','submitted')
        or (e->>'kind'='completed' and right(e->>'section',1)::int<=done)
        or (e->>'kind' in ('manual','autoplay','quarter','half','threeQuarters','complete','error')
          and e->>'control' in ('lesson-video','video','founder','longevity','testimonial')));
  return true;
end $$;

create function public.post_workout_activity_v1(sid uuid,payload jsonb,actor uuid,country text,learner_key text)
returns boolean language sql security invoker set search_path='' as $$
  select marketing_attribution.save_webinar_activity(sid,payload,actor,country,learner_key)
$$;

-- Registered learners and entitled member cursors are distinct populations.
-- Do not infer completion from views, playback or an untrusted quiz signal.
create function marketing_attribution.webinar_directory(p jsonb)
returns jsonb language sql stable security definer set search_path='' as $$
with course as (
  select id from public.vip_webinars where slug='post-workout-nutrition'
), learners as (
  select r.id,'registration'::text as source,r.name,r.email,r.registered_at,
    g.started_at,g.completed_at,coalesce(g.sections,0) as sections,
    r.newsletter_state,r.consent_version,r.attribution_state,r.mail_state,r.attempts,r.last_error,
    a.audience
  from webinar_access.registrations r join course c on c.id=r.webinar_id
  join webinar_access.registration_audience a on a.id=r.id
  cross join lateral (
    select min(started_at) started_at,min(completed_at) completed_at,max(cardinality(section_ids)) sections
    from webinar_access.progress where registration_id=r.id
  ) g
  union all
  select m.id,'member','Member',u.email,m.created_at,m.created_at,m.completed_at,
    case when m.completed then 7 else coalesce(s.sort_order-1,0) end,
    null,null,null,null,null,null,
    case when u.email ~* '([+]eppt-qa([-_][a-z0-9_-]+)?@|@[^@]+[.](test|invalid)$)' then 'qa'
      when newsletter_delivery.internal_contact(u.email) or not public.marketing_reporting_eligible_v1(m.user_id)
        then 'excluded' else 'customer' end
  from public.vip_webinar_user_progress m join course c on c.id=m.webinar_id
  join public."User" u on u.id=m.user_id
  left join public.vip_webinar_sections s on s.webinar_id=c.id and s.id=m.current_section_id
), filtered as (
  select * from learners l where
    (coalesce(p->>'audience','all')='all' or audience=p->>'audience')
    and strpos(lower(name||' '||email),left(lower(coalesce(p->>'search','')),160))>0
    and (not (p ? 'participant') or (l.id=(p->>'participant')::uuid and l.source=p->>'source'))
), page as (
  select * from filtered order by registered_at desc,id limit 25
  offset least(1000000,greatest(0,coalesce((p->>'offset')::int,0)))
), visible as (
  select e.lesson,e.kind,e.slot,e.correct,e.total,e.occurred_at,e.seq,e.position,e.visit
  from page l join webinar_access.activity e on
    ((l.source='registration' and e.registration_id=l.id) or (l.source='member' and e.member_progress_id=l.id))
  join marketing_attribution.sessions s on s.id=e.session_id
  where p ? 'participant' and s.consent_revoked_at is null and s.tracking_basis='explicit_consent'
    and e.occurred_at>=statement_timestamp()-interval '30 days'
    and not exists(select from marketing_attribution.website_activity a where a.session_id=s.id and a.excluded)
    and (l.audience='qa' or not exists(select from marketing_attribution.touchpoints t where t.session_id=s.id
      and concat_ws('_',t.utm_source,t.utm_campaign,t.external_ad_id) ~* '(^|_)(owner_qa|qa|synthetic|test)(_|-|$)'))
    and not exists(select from public."User" u join marketing_attribution.customer_privacy_preferences x on x.user_id=u.id
      where lower(btrim(u.email))=lower(btrim(l.email)) and x.attribution_withdrawn_at is not null)
), history as (
  select lesson,kind,slot,correct,total,occurred_at from visible
  order by occurred_at desc, visit, seq desc, position desc limit 50
  offset least(1000000,greatest(0,coalesce((p->>'historyOffset')::int,0)))
), summary as (
  select lesson, count(*) filter(where kind='opened') as views,
    count(*) filter(where kind='quizOpen') as attempts,
    count(*) filter(where kind='submitted') as submissions,
    count(*) filter(where kind='submitted' and correct=total) as passes,
    max(case kind when 'complete' then 100 when 'threeQuarters' then 75 when 'half' then 50
             when 'quarter' then 25 when 'manual' then 0 when 'autoplay' then 0 end)
             filter(where slot=1) as video,
    max(occurred_at) as last_activity
  from visible group by lesson
)
select jsonb_build_object('recorded_registrations',count(*),'identifiable_registrants',count(*),
  'registered_participants',count(started_at),'registered_completions',count(completed_at),
  'first_registration_at',min(registered_at),'last_registration_at',max(registered_at),
  'registration_coverage','post_workout_register',
  'qa_count',(select count(*) from learners where audience='qa'),
  'directory',case when p->'directory'='true'::jsonb then jsonb_build_object(
    'count',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(to_jsonb(d)
      ||jsonb_build_object('eligible',d.audience='customer') order by d.registered_at desc,d.id) from page d),'[]')) end,
  'activity',case when p ? 'participant' then jsonb_build_object(
    'count',(select count(*) from visible),
    'lessons',coalesce((select jsonb_agg(to_jsonb(b) order by b.lesson) from summary b),'[]'),
    'history',coalesce((select jsonb_agg(to_jsonb(h)) from history h),'[]')) end)
from learners where audience='customer' and source='registration'
$$;

create function public.post_workout_report_v2(p jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
  select marketing_attribution.webinar_directory(p)
$$;

revoke all on function marketing_attribution.save_webinar_activity,marketing_attribution.webinar_directory,
  public.post_workout_activity_v1,public.post_workout_report_v2 from public,anon,authenticated;
grant execute on function marketing_attribution.save_webinar_activity,marketing_attribution.webinar_directory,
  public.post_workout_activity_v1,public.post_workout_report_v2 to service_role;

create function marketing_attribution.website_report(lo timestamptz,hi timestamptz)
returns jsonb language sql stable security definer set search_path='' as $$
with omitted as (
  select l.session_id from marketing_attribution.lead_registrations l
  join webinar_access.registration_audience a on a.waitlist_id=l.registration_id and a.registered_at=l.recorded_at
  where l.resource_type='webinar' and l.resource_key='post-workout-nutrition' and a.audience<>'customer'
  union
  select x.session_id from webinar_access.activity x
  join webinar_access.registration_audience a on a.id=x.registration_id where a.audience<>'customer'
  union
  select x.session_id from webinar_access.activity x
  join public.vip_webinar_user_progress m on m.id=x.member_progress_id
  join public."User" u on u.id=m.user_id
  where u.email ~* '([+]eppt-qa([-_][a-z0-9_-]+)?@|@[^@]+[.](test|invalid)$)'
    or newsletter_delivery.internal_contact(u.email) or not public.marketing_reporting_eligible_v1(m.user_id)
), retained as materialized (
  select a.* from marketing_attribution.website_activity a
    join marketing_attribution.sessions s on s.id=a.session_id
  where s.consent_revoked_at is null and s.tracking_basis='explicit_consent'
    and not exists(select from omitted o where o.session_id=a.session_id)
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
