-- Main project only. Transactional access is tied to a registration, never to a campaign.
begin;
create schema webinar_access;
revoke all on schema webinar_access from public, anon, authenticated;
create table webinar_access.registrations (
  id uuid primary key default gen_random_uuid(),
  waitlist_id uuid not null references public.landing_waitlist(id) on delete cascade,
  webinar_id uuid not null references public.vip_webinars(id),
  email text not null unique check(email=lower(btrim(email))),
  name text not null,
  registered_at timestamptz not null default now(),
  consent_version text not null default 'website-newsletter-v1',
  newsletter_state text not null,
  attribution_state text not null default 'disabled',
  -- A random server-generated capability. Never returned by the admin report.
  browser_key text not null unique check(browser_key ~ '^[a-f0-9]{32}$'),
  mail_id uuid not null unique default gen_random_uuid(),
  mail_state text not null default 'queued',
  queued_at timestamptz not null default now(),
  next_attempt timestamptz not null default now(),
  first_attempt timestamptz,
  attempts integer not null default 0,
  lease uuid,
  provider_id text unique,
  accepted_at timestamptz,
  delivered_at timestamptz,
  last_error text
);
alter table webinar_access.registrations enable row level security;
revoke all on webinar_access.registrations from public, anon, authenticated;
-- A repeated signup from a different device gets its own cursor, never the
-- existing learner's history. An emailed link resumes the original cursor.
create table webinar_access.progress (
  browser_key text primary key check(browser_key ~ '^[a-f0-9]{32}$'),
  registration_id uuid not null references webinar_access.registrations(id) on delete cascade,
  started_at timestamptz,
  section_ids uuid[] not null default '{}',
  updated_at timestamptz,
  completed_at timestamptz
);
alter table webinar_access.progress enable row level security;
revoke all on webinar_access.progress from public, anon, authenticated;
create index webinar_progress_by_registration on webinar_access.progress(registration_id);
create index webinar_due on webinar_access.registrations(next_attempt)
  where mail_state in ('queued','sending','retry');

create function webinar_access.blocked(address text) returns boolean
language sql stable set search_path=pg_catalog as $$
  select customer_communications.is_suppressed(address)
    or newsletter_delivery.internal_contact(address)
    or exists(select from public.email_list_signup where lower(btrim(email))=address and is_active=false);
$$;

create function public.post_workout_register_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  address text:=lower(btrim(p->>'email')); display_name text:=btrim(p->>'name');
  w uuid; wait_id uuid; inserted_id uuid; source_state text; attribution text;
  r webinar_access.registrations; access_key text:=p->>'key'; blocked boolean;
begin
  if coalesce(p->'consent','false') <> 'true'::jsonb or coalesce(length(display_name),0) not between 1 and 160
     or coalesce(length(address),0) not between 3 and 320 or address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or coalesce(access_key,'') !~ '^[a-f0-9]{32}$' then raise exception 'invalid_signup'; end if;
  select id into strict w from public.vip_webinars where slug='post-workout-nutrition' and is_published and access_tier='free' for share;
  perform pg_advisory_xact_lock(hashtextextended(address, 141));
  select * into r from webinar_access.registrations where email=address for update;
  if r.id is null then
    select id into wait_id from public.landing_waitlist where lower(btrim(email))=address order by created_at,id limit 1;
    if wait_id is null then
      insert into public.landing_waitlist(name,email,referral_source)
        values(display_name,address,'landing_newsletter_signup') on conflict do nothing returning id into wait_id;
      if wait_id is null then select id into strict wait_id from public.landing_waitlist where email=address; end if;
    end if;
    blocked:=webinar_access.blocked(address);
    if not blocked then
      insert into public.email_list_signup(email,name,source,is_active,created_by)
        select address,display_name,'other',true,'website_post_workout_nutrition'
        where not exists(select from public.email_list_signup where lower(btrim(email))=address)
        on conflict do nothing returning id into inserted_id;
    end if;
    source_state:=case when blocked or not newsletter_delivery.eligible(address) then 'protected'
                       when inserted_id is null then 'existing' else 'enrolled' end;
    insert into webinar_access.registrations(waitlist_id,webinar_id,email,name,newsletter_state,browser_key,mail_state)
      values(wait_id,w,address,display_name,source_state,access_key,case when blocked then 'suppressed' else 'queued' end)
      returning * into r;
  elsif r.webinar_id<>w then raise exception 'publication_changed';
  elsif r.queued_at <= now()-interval '30 days' and not webinar_access.blocked(address)
        and r.mail_state in ('delivered','accepted','failed') then
    -- Only replace an expired message on a fresh explicit registration.
    update webinar_access.registrations set mail_state='queued',mail_id=gen_random_uuid(),queued_at=now(),
      next_attempt=now(),attempts=0,first_attempt=null,provider_id=null,accepted_at=null,delivered_at=null,last_error=null,lease=null
      where id=r.id returning * into r;
  end if;
  if not exists(select from webinar_access.progress where registration_id=r.id and browser_key=p->>'previous') then
    insert into webinar_access.progress(browser_key,registration_id) values(access_key,r.id);
  else
    access_key:=p->>'previous';
  end if;
  if p->'marketing'='true'::jsonb then
    begin
      perform public.marketing_record_registration_v1(r.waitlist_id,'webinar','post-workout-nutrition',(p->>'session')::uuid);
      attribution:='recorded';
    exception when others then attribution:='unavailable';
    end;
    if r.attribution_state <> 'recorded' then
      update webinar_access.registrations set attribution_state=attribution where id=r.id;
    end if;
  end if;
  -- Repeating an address alone cannot retrieve an earlier learner's progress.
  return jsonb_build_object('id',r.id,'same_browser',access_key=p->>'previous','queued',r.mail_state='queued',
                            'attribution',attribution);
end $$;

-- A start records participation. Only an ordered prefix of published IDs advances
-- the cursor. Retries and stale tabs cannot regress progress or re-date completion.
create function public.post_workout_progress_v1(p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  w uuid; member uuid:=(p->>'member')::uuid; ids uuid[]; done uuid[]; n int; prior int;
  r webinar_access.progress; m public.vip_webinar_user_progress;
begin
  select id into strict w from public.vip_webinars where slug='post-workout-nutrition' and is_published and access_tier='free';
  select array_agg(id order by sort_order,id) into ids from public.vip_webinar_sections where webinar_id=w;
  done:=array(select jsonb_array_elements_text(p->'sections')::uuid);
  n:=cardinality(done);
  if ids is null or n>cardinality(ids) or done is distinct from ids[1:n] then raise exception 'invalid_sections'; end if;
  if member is null then
    select g.* into r from webinar_access.progress g join webinar_access.registrations a on a.id=g.registration_id
      where g.browser_key=p->>'key' and a.webinar_id=w for update of g;
    -- Compatibility for signed sessions issued before progress tracking.
    if not found then return '{"local":true}'; end if;
    if n<cardinality(r.section_ids) then done:=r.section_ids; end if;
    update webinar_access.progress set started_at=coalesce(started_at,now()),updated_at=now(),
      section_ids=done,completed_at=case when done=ids then coalesce(completed_at,now()) else completed_at end
      where browser_key=r.browser_key;
  else
    -- The website verifies the authenticated member and entitlement, never accepts an input user ID.
    if not exists(select from public."User" where id=member) then return '{"local":true}'; end if;
    insert into public.vip_webinar_user_progress(user_id,webinar_id,current_section_id,completed)
      values(member,w,ids[1],false) on conflict(user_id,webinar_id) do nothing;
    select * into strict m from public.vip_webinar_user_progress where user_id=member and webinar_id=w for update;
    prior:=case when m.completed then cardinality(ids) else coalesce(array_position(ids,m.current_section_id)-1,0) end;
    if n<=prior then done:=ids[1:prior];
    else
      update public.vip_webinar_user_progress set updated_at=now(),current_section_id=ids[least(n+1,cardinality(ids))],
        completed=n=cardinality(ids),completed_at=case when n=cardinality(ids) then coalesce(completed_at,now()) end
        where id=m.id;
    end if;
  end if;
  return jsonb_build_object('sections',done);
end $$;

-- Share the existing Resend rate gate and worker. One recipient per claim.
create function public.post_workout_mail_v1(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
  r webinar_access.registrations; ctl newsletter_delivery.control;
  moment timestamptz:=clock_timestamp(); event text:=p->>'kind'; outcome text:=p->>'outcome';
  delay_seconds int:=least(86400,greatest(1,coalesce((p->>'retry_seconds')::int,60)));
begin
  if op='claim' then
    select * into strict ctl from newsletter_delivery.control where singleton for update;
    if (ctl.enabled and ctl.rate_verified and ctl.legacy_blocked) is not true or ctl.next_request_at>moment then return '{}'; end if;
    select a.* into r from webinar_access.registrations a join public.vip_webinars w on w.id=a.webinar_id
      where w.slug='post-workout-nutrition' and w.is_published and w.access_tier='free'
      and a.mail_state in ('queued','retry','sending') and a.next_attempt<=moment
      and (p->>'id' is null or a.id=(p->>'id')::uuid)
      order by a.next_attempt,a.id limit 1 for update of a skip locked;
    if not found then return '{}'; end if;
    if webinar_access.blocked(r.email) then
      update webinar_access.registrations set mail_state='suppressed',lease=null where id=r.id;
      return '{}';
    end if;
    if r.attempts>=least(ctl.max_attempts,8) or r.first_attempt < moment-interval '23 hours'
       or r.queued_at < moment-interval '1 day' then
      update webinar_access.registrations set mail_state='held',last_error='retry_limit',lease=null where id=r.id;
      return '{}';
    end if;
    update newsletter_delivery.control set next_request_at=moment+ctl.request_interval_ms*interval '1 millisecond' where singleton;
    update webinar_access.registrations set mail_state='sending',lease=gen_random_uuid(),
      attempts=attempts+1,first_attempt=coalesce(first_attempt,moment),next_attempt=moment+interval '2 minutes'
      where id=r.id returning * into r;
    return jsonb_build_object('mail_id',r.mail_id,'lease',r.lease,'email',r.email,'key',r.browser_key,
      'issued',floor(extract(epoch from r.queued_at)),'attempt',r.attempts);
  elsif op='settle' then
    if p->>'error_code'='rate_limit_exceeded' or p ? 'cooldown_seconds' then
      update newsletter_delivery.control set next_request_at=greatest(next_request_at,
        moment + least(86400,greatest(1,coalesce((p->>'cooldown_seconds')::int,delay_seconds)))*interval '1 second') where singleton;
    end if;
    update webinar_access.registrations set
      mail_state=case when outcome='accepted' and p->>'provider_id' is not null then 'accepted'
        when outcome='permanent' then 'failed' when outcome in ('retry','blocked') then 'retry' else 'held' end,
      provider_id=p->>'provider_id',accepted_at=case when outcome='accepted' then moment end,
      next_attempt=moment+delay_seconds*interval '1 second',lease=null,last_error=left(p->>'error_code',80)
      where mail_id=(p->>'mail_id')::uuid and lease=(p->>'lease')::uuid and mail_state='sending';
    return jsonb_build_object('settled',found);
  elsif op='event' then
    select * into r from webinar_access.registrations where mail_id=(p->>'mail_id')::uuid for update;
    if not found or r.attempts=0 or lower(btrim(p->>'recipient')) is distinct from r.email or
        nullif(p->>'provider_id','') is null or (r.provider_id is not null and r.provider_id<>p->>'provider_id')
        or event not in ('sent','delivered','bounced','complained','suppressed','failed') then return '{}'; end if;
    if event in ('bounced','complained','suppressed') then
      insert into newsletter_delivery.suppressions(email,reason) values(r.email,event) on conflict(email) do nothing;
    end if;
    update webinar_access.registrations set provider_id=p->>'provider_id',lease=null,
      accepted_at=coalesce(accepted_at,moment),
      delivered_at=case when event='delivered' then coalesce(delivered_at,moment) else delivered_at end,
      mail_state=case when mail_state in ('complained','bounced','suppressed') then mail_state
        when event in ('complained','bounced','suppressed') then event
        when event='delivered' or mail_state='delivered' then 'delivered'
        when event='failed' or mail_state='failed' then 'failed' else 'accepted' end,
      last_error=case when event in ('complained','bounced','suppressed','failed') then event
        when mail_state in ('complained','bounced','suppressed','failed') then last_error end
      where id=r.id;
    return '{"recorded":true}';
  end if;
  raise exception 'invalid_operation';
end $$;

create function public.post_workout_report_v1(p jsonb) returns jsonb
language sql stable security definer set search_path=pg_catalog as $$
  with base as (
    select r.*,g.started_at,g.completed_at,g.sections,
      not newsletter_delivery.internal_contact(r.email) and not exists(
        select from public."User" u where lower(btrim(u.email))=r.email and not public.marketing_reporting_eligible_v1(u.id)
      ) as eligible
    from webinar_access.registrations r
    cross join lateral (
      select min(started_at) started_at,min(completed_at) completed_at,max(cardinality(section_ids)) sections
      from webinar_access.progress where registration_id=r.id
    ) g
  ), filtered as (
    select * from base where strpos(lower(name||' '||email),left(lower(coalesce(p->>'search','')),160))>0
  ), page as (
    select id,name,email,registered_at,consent_version,newsletter_state,attribution_state,started_at,
      sections,completed_at,mail_state,attempts,last_error,accepted_at,delivered_at,eligible
    from filtered order by registered_at desc,id limit 25 offset least(1000000,greatest(0,(p->>'offset')::int))
  )
  select jsonb_build_object('recorded_registrations',count(*),'identifiable_registrants',count(*),
    'registered_participants',count(started_at),'registered_completions',count(completed_at),
    'first_registration_at',min(registered_at),'last_registration_at',max(registered_at),
    'registration_coverage','post_workout_register',
    'directory',case when p->'directory'='true'::jsonb then jsonb_build_object(
      'count',(select count(*) from filtered),'rows',coalesce((select jsonb_agg(page order by registered_at desc,id) from page),'[]')) end)
  from base where eligible;
$$;

revoke all on function public.post_workout_register_v1(jsonb) from public, anon, authenticated;
grant execute on function public.post_workout_register_v1(jsonb) to service_role;
revoke all on function public.post_workout_progress_v1(jsonb) from public, anon, authenticated;
grant execute on function public.post_workout_progress_v1(jsonb) to service_role;
revoke all on function public.post_workout_mail_v1(text,jsonb) from public, anon, authenticated;
grant execute on function public.post_workout_mail_v1(text,jsonb) to service_role;
revoke all on function public.post_workout_report_v1(jsonb) from public, anon, authenticated;
grant execute on function public.post_workout_report_v1(jsonb) to service_role;
revoke all on function webinar_access.blocked(text) from public, anon, authenticated;
commit;
