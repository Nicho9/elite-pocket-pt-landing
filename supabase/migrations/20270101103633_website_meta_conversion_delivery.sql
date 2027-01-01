-- Website measurement only. No customer triggers, historical import or payment writes.
insert into marketing_attribution.allowed_destinations(path, active)
values ('/vip-coaching/apply',true),('/6-week-transformation',true)
on conflict (path) do update set active=true;

create schema web_meta;
revoke all on schema web_meta from public,anon,authenticated;
grant usage on schema web_meta to service_role;

-- Off until the verified website release is serving the production domain.
create table web_meta.control (
  singleton boolean primary key default true check(singleton),
  enabled_at timestamptz,
  test_code text check(test_code is null or test_code ~ '^TEST[0-9]{3,12}$' and enabled_at is null)
);
insert into web_meta.control default values;
create table web_meta.grants (
  session_id uuid primary key references marketing_attribution.sessions(id) on delete cascade,
  accepted_at timestamptz not null default statement_timestamp(),
  scope text not null default 'meta-ads-v1' check(scope='meta-ads-v1'),
  agent text not null check(length(agent) between 3 and 80)
);
-- Short-lived pointers to original checkout records. Never send these to Meta.
create table web_meta.checkouts (
  ref text primary key,
  session_id uuid not null references web_meta.grants on delete cascade,
  member_id uuid,
  price text,
  subscription text,
  created_at timestamptz not null default statement_timestamp(),
  due timestamptz not null default statement_timestamp(),
  check ((member_id is null and price is null and length(ref)=36)
      or (member_id is not null and price is not null and ref like 'cs_live_%'))
);
create table web_meta.delivery (
  id uuid primary key default gen_random_uuid(),
  name text not null check(name in ('Subscribe','SubmitApplication','Purchase','Lead','CompleteRegistration')),
  dedup bytea not null unique,
  happened timestamptz not null,
  session_id uuid references web_meta.grants on delete set null,
  cents int,
  state text not null default 'pending' check(state in ('pending','sending','accepted','review','withdrawn')),
  attempts int not null default 0,
  next_at timestamptz not null default statement_timestamp(),
  attempted_at timestamptz,
  check ((name='Purchase' and cents is not null and cents>0) or (name<>'Purchase' and cents is null))
);
create index web_meta_ready on web_meta.delivery(next_at) where state='pending';
alter table web_meta.grants enable row level security;
alter table web_meta.delivery enable row level security;
alter table web_meta.checkouts enable row level security;
alter table web_meta.control enable row level security;
revoke all on all tables in schema web_meta from public,anon,authenticated,service_role;

create view web_meta.active with (security_invoker=true) as
select g.session_id,g.accepted_at,g.agent
from web_meta.grants g join marketing_attribution.sessions s on s.id=g.session_id
cross join web_meta.control c cross join marketing_attribution.acquisition_control a
where a.singleton and a.enabled and a.individual_attribution_enabled
  and c.enabled_at<=g.accepted_at and s.consent_revoked_at is null
  and s.tracking_basis='explicit_consent' and s.consent_version='v1'
  and s.consent_granted_at<=g.accepted_at and s.expires_at>statement_timestamp();

-- Resolve only the opaque ad click, from an approved public destination.
create function web_meta.click(sid uuid, at_time timestamptz) returns text
language sql stable set search_path='' as $$
  select 'fb.1.'||floor(extract(epoch from t.recorded_at)*1000)::bigint||'.'||t.advertising_click_id
  from web_meta.active g join marketing_attribution.touchpoints t using(session_id)
  join marketing_attribution.allowed_destinations a on a.path=t.landing_path and a.active
  where g.session_id=sid and t.recorded_at between g.accepted_at and at_time
    and t.advertising_click_type='fbclid'
    and t.advertising_click_id ~ '^(Iw|PA|AZ|Y2|Zx)[a-zA-Z0-9_-]{38,198}$'
  order by t.recorded_at desc,t.id limit 1
$$;

create function web_meta.enqueue(event_name text, business_id uuid, sid uuid, at_time timestamptz, amount int default null)
returns void language sql set search_path='' as $$
  insert into web_meta.delivery(name,dedup,session_id,happened,cents)
  select event_name,sha256(convert_to(event_name||':'||business_id::text,'UTF8')),sid,at_time,amount
  where business_id is not null and at_time between statement_timestamp()-interval '6 days' and statement_timestamp()
    and web_meta.click(sid,at_time) is not null
  on conflict(dedup) do nothing
$$;

-- Only first commits. A later access email or registration retry cannot attach a new session.
create function web_meta.collect() returns void language plpgsql set search_path='' as $$
begin
  delete from web_meta.grants g where not exists(select from web_meta.active a where a.session_id=g.session_id);
  delete from web_meta.delivery where happened<statement_timestamp()-interval '90 days';
  update web_meta.delivery set state='review' where state='sending' and attempted_at<statement_timestamp()-interval '5 minutes';
  update web_meta.delivery set state=case when session_id is null then 'withdrawn' else 'review' end
    where state='pending' and (session_id is null or happened<statement_timestamp()-interval '6 days');
  delete from web_meta.checkouts where created_at<statement_timestamp()-interval '30 days';

  perform web_meta.enqueue('Lead',d.id,g.session_id,d.registered)
    from web_meta.active g join analysis48.diary d on d.attribution=g.session_id
    where d.verified is not null and d.registered>=g.accepted_at and d.registered>=statement_timestamp()-interval '6 days';
  perform web_meta.enqueue('CompleteRegistration',r.id,g.session_id,r.registered_at)
    from web_meta.active g join marketing_attribution.lead_registrations l using(session_id)
    join webinar_access.registrations r on r.waitlist_id=l.registration_id and r.registered_at=l.recorded_at
    join public.vip_webinars w on w.id=r.webinar_id
    where l.resource_type='webinar' and l.resource_key='post-workout-nutrition' and w.slug=l.resource_key
      and r.registered_at>=g.accepted_at and r.registered_at>=statement_timestamp()-interval '6 days';

  -- Verified website checkout, complete Stripe history and earliest paid event across providers.
  perform web_meta.enqueue('Subscribe',b.user_id,c.session_id,e.occurred_at)
    from web_meta.checkouts c join stripe_lifecycle.bindings b on b.subscription_id=c.subscription
      and b.price_id=c.price and b.user_id=c.member_id and b.history_complete
    join stripe_lifecycle.prices p on p.price_id=b.price_id and p.entitlement_tier is null
    join commercial_reporting.events e on e.subscription_id=b.id and e.user_id=b.user_id
    join commercial_reporting.transactions t on t.lineage_key=e.lineage_key and t.user_id=b.user_id
      and t.transaction_id=e.body->>'transaction_id' and t.product_id=p.product_id
    join marketing_attribution.customer_payment_history h on h.user_id=b.user_id and h.first_observed_event_key=e.event_key
    where e.environment='Production' and e.provider='stripe' and t.environment='Production' and t.provider='stripe'
      and e.event_type in ('purchase','trial_conversion') and e.body->>'payment_status'='paid'
      and e.body->>'origin' is distinct from 'historical_import'
      and e.occurred_at>=date_trunc('second',c.created_at) and not t.refunded
      and t.verified_at is not null and t.money->>'status'='verified' and t.money->>'basis'='stripe_captured_charge'
      and case when t.money->>'amount' ~ '^[0-9]+([.][0-9]+)?$' then (t.money->>'amount')::numeric>0 else false end
      and not exists(select from marketing_attribution.customer_privacy_preferences x
        where x.user_id=b.user_id and x.attribution_withdrawn_at is not null)
      and not exists(select from commercial_reporting.events earlier where earlier.user_id=e.user_id
        and earlier.environment='Production' and earlier.event_type in ('purchase','trial_conversion','renewal')
        and earlier.body->>'payment_status'='paid' and earlier.occurred_at<=e.occurred_at and earlier.event_key<>e.event_key);
end $$;

-- The only API is service-role-only. A claim commits BEFORE the network call.
-- No lease requeue after ambiguous delivery. Surface these for reconciliation.
create function web_meta.manage(op text,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  sid uuid:=(p->>'session')::uuid; ref_id text:=p->>'ref'; result jsonb;
  d web_meta.delivery; c web_meta.checkouts; fbc text; ua text;
begin
  if op='status' then
    return to_jsonb(exists(select from web_meta.active where session_id=sid));
  elsif op='grant' then
    insert into web_meta.grants(session_id,agent)
    select s.id,p->>'agent' from marketing_attribution.sessions s,web_meta.control ctl
      where s.id=sid and s.consent_version='v1' and s.tracking_basis='explicit_consent'
      and s.consent_revoked_at is null and s.expires_at>now() and ctl.enabled_at<=s.created_at
    on conflict do nothing;
    return to_jsonb(found);
  elsif op in ('vip','checkout') then
    if web_meta.click(sid,statement_timestamp()) is null then return 'false'; end if;
    if op='vip' then
      perform web_meta.enqueue('SubmitApplication',ref_id::uuid,sid,statement_timestamp());
    else
      insert into web_meta.checkouts(ref,session_id,member_id,price)
      values(ref_id,sid,(p->>'member')::uuid,p->>'price') on conflict do nothing;
    end if;
  elsif op='collect' then
    -- Only a DB operator can arm this one-shot, isolated commissioning check.
    -- Claim the test before sending, and never mix it with live records.
    select jsonb_build_object('probe',test_code) into result from web_meta.control
      where enabled_at is null and test_code is not null for update;
    if found then
      update web_meta.control set test_code=null;
      return result;
    end if;
    if not exists (select from web_meta.control where enabled_at<=now()) then
      return '{"checks":[],"review":0}';
    end if;
    perform web_meta.collect();
    with due as (
      select ref from web_meta.checkouts where due<=statement_timestamp() and subscription is null
      order by due limit 4 for update skip locked
    ), ready as (
      update web_meta.checkouts x set due=statement_timestamp()+
        case when created_at>statement_timestamp()-interval '1 hour' then interval '2 minutes' else interval '1 hour' end
        from due where x.ref=due.ref returning x.ref,x.member_id,x.price
    ) select jsonb_build_object('checks',coalesce(jsonb_agg(ready),'[]'),
       'review',(select count(*) from web_meta.delivery where state='review')) into result from ready;
    return result;
  elsif op='resolve' then
    select * into c from web_meta.checkouts where ref=ref_id for update;
    if not found then return 'false'; end if;
    if p->>'outcome'='closed' then
      delete from web_meta.checkouts where ref=c.ref;
    elsif p->>'outcome'='subscription' and c.member_id is not null and p->>'subscription' ~ '^sub_[a-zA-Z0-9]+$' then
      update web_meta.checkouts set subscription=p->>'subscription' where ref=c.ref and subscription is null;
    elsif p->>'outcome'='paid' and c.member_id is null and p->>'currency'='usd'
      and (p->>'paid')::timestamptz between date_trunc('second',c.created_at) and statement_timestamp()
      and (p->>'cents')::integer>0 then
      perform web_meta.enqueue('Purchase',c.ref::uuid,c.session_id,(p->>'paid')::timestamptz,(p->>'cents')::integer);
      delete from web_meta.checkouts where ref=c.ref;
    else raise exception 'invalid outcome'; end if;
  elsif op='claim' then
    loop
      select * into d from web_meta.delivery
       where state='pending' and next_at<=statement_timestamp()
       order by next_at,id limit 1 for update skip locked;
      if not found then return 'null'; end if;
      select g.agent,web_meta.click(g.session_id,d.happened) into ua,fbc from web_meta.active g
        where g.session_id=d.session_id and d.happened>=statement_timestamp()-interval '6 days';
      if fbc is null or (d.name='Subscribe' and exists(
        select from web_meta.checkouts x join marketing_attribution.customer_privacy_preferences m on m.user_id=x.member_id
        where x.session_id=d.session_id and m.attribution_withdrawn_at is not null)) then
        update web_meta.delivery set state='withdrawn',session_id=null where id=d.id;
      else
        update web_meta.delivery set state='sending',attempts=attempts+1,attempted_at=statement_timestamp() where id=d.id;
        return jsonb_build_object('id',d.id,'name',d.name,'time',floor(extract(epoch from d.happened)),
          'cents',d.cents,'fbc',fbc,'agent',ua);
      end if;
    end loop;
  elsif op='finish' and p->>'outcome' in ('accepted','retry','review') then
    update web_meta.delivery set
      state=case when p->>'outcome'='accepted' then 'accepted'
                 when p->>'outcome'='retry' and attempts<6 then 'pending' else 'review' end,
      next_at=statement_timestamp()+make_interval(mins=>least(60,2^attempts)::int),
      session_id=case when p->>'outcome'='accepted' then null else session_id end
      where id=(p->>'id')::uuid and state='sending';
    if not found then raise exception 'missing claim'; end if;
  else raise exception 'unsupported measurement action'; end if;
  return 'true';
end $$;

revoke all on all functions in schema web_meta from public,anon,authenticated,service_role;
grant execute on function web_meta.manage(text,jsonb) to service_role;
create function public.website_meta_delivery_v1(op text,p jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select web_meta.manage(op,p)$$;
revoke all on function public.website_meta_delivery_v1(text,jsonb) from public,anon,authenticated;
grant execute on function public.website_meta_delivery_v1(text,jsonb) to service_role;

-- Existing scheduler and Vault. Domain-separated proof, never pass the mail worker credential.
select cron.schedule('website-meta-delivery-v1','*/2 * * * *',$job$
  select net.http_post(url:='https://www.elitepocketpt.com/api/internal/meta-conversions',
    headers:=jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer '||encode(extensions.hmac('eppt/meta-delivery/v1',v.decrypted_secret,'sha256'),'hex')),
    body:='{}'::jsonb,timeout_milliseconds:=55000)
    from vault.decrypted_secrets v, web_meta.control c
    where v.name='newsletter_worker_secret' and (c.enabled_at<=now() or c.test_code is not null);
$job$);
