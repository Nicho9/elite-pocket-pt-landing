-- Review only. Main project bbxhhjyvzwkddazcioqr. No changes to app tables,
-- subscriber jobs, Edge Functions, roles or existing eligibility rules.
begin;
set local lock_timeout='3s';
create schema analysis48;
revoke all on schema analysis48 from public,anon,authenticated,service_role;

create table analysis48.diary (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created timestamptz not null default now(),
  verified timestamptz,
  registered timestamptz,
  consent_version text,
  attribution uuid,
  profile jsonb,
  entries jsonb not null default '[]',
  complete jsonb not null default '[false,false]',
  revision integer not null default 0,
  submitted timestamptz,
  report jsonb,
  report_ai boolean not null default false,
  ai integer not null default 0 check(ai between 0 and 16),
  searches integer not null default 0,
  check(jsonb_array_length(entries)<=80 and octet_length(entries::text)<=200000)
);
create table analysis48.mail (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references analysis48.diary on delete cascade,
  kind text not null check(kind in ('access','confirmation','report')),
  created timestamptz not null default now(),
  bucket text,
  redeemed timestamptz,
  due timestamptz not null default now(),
  claim uuid,
  attempts int not null default 0,
  provider text unique,
  accepted timestamptz,
  delivered timestamptz,
  failed boolean not null default false
);
create unique index once_per_submission on analysis48.mail(diary_id,kind) where kind<>'access';
create index analysis_queue on analysis48.mail(due) where accepted is null and not failed;
create index analysis_access on analysis48.mail(created) where kind='access';
alter table analysis48.diary enable row level security;
alter table analysis48.mail enable row level security;
revoke all on all tables in schema analysis48 from public,anon,authenticated,service_role;
-- Refuse to take ownership of an existing destination. Rollback manages only this release's row.
insert into marketing_attribution.allowed_destinations(path,active) values('/48-hour-analysis',true);

create function public.website_analysis_v1(op text, p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 d analysis48.diary;
 m analysis48.mail;
 aid uuid;
 wait_id uuid;
 addr text;
 sess uuid;
 rid uuid;
 reserve boolean := false;
begin
 if op='access' then
   addr:=lower(btrim(p->>'email'));
   -- Serialize only the short access reservation. Never reveal account existence.
   perform pg_advisory_xact_lock(hashtextextended('analysis48/access',0));
   if (select count(*) from analysis48.mail where kind='access' and created>now()-interval '1 hour'
       and bucket=p->>'bucket')>=10 or
      (select count(*) from analysis48.mail where kind='access' and created>now()-interval '1 hour')>=120 then
      return '{"limited":true}';
   end if;
   delete from analysis48.diary where email=addr and created<now()-interval '30 days';
   insert into analysis48.diary(email) values(addr) on conflict do nothing;
   select * into strict d from analysis48.diary where email=addr for update;
   if exists(select from analysis48.mail where diary_id=d.id and kind='access' and created>now()-interval '60 seconds') or
     (select count(*) from analysis48.mail where diary_id=d.id and kind='access' and created>now()-interval '1 day')>=6 then
     return '{"limited":true}';
   end if;
   insert into analysis48.mail(diary_id,kind,bucket) values(d.id,'access',p->>'bucket') returning id into aid;
   return jsonb_build_object('mail',aid);
 elsif op='redeem' then
   update analysis48.mail set redeemed=now() where id=(p->>'link')::uuid and kind='access'
    and created>now()-interval '30 minutes' and redeemed is null and not failed returning diary_id into aid;
   if aid is null then return '{"error":"expired"}'; end if;
   update analysis48.diary set verified=coalesce(verified,now()) where id=aid;
   return jsonb_build_object('id',aid);
 elsif op='cleanup' then
   delete from analysis48.diary where created<now()-interval '30 days' or
    (registered is null and created<now()-interval '1 day');
   update analysis48.mail set failed=true,claim=null where accepted is null and not failed and
    (created<now()-interval '23 hours' or (kind='access' and created<now()-interval '25 minutes') or (attempts>=8 and due<=now()));
   return '{}';
 elsif op='claim' then
   select * into m from analysis48.mail x where x.due<=now() and x.accepted is null and not x.failed
    and x.attempts<8 and x.created>now()-interval '23 hours'
    and (x.kind<>'access' or (x.created>now()-interval '25 minutes' and x.redeemed is null))
    and (p->>'mail' is null or x.id=(p->>'mail')::uuid)
    and (x.kind<>'report' or exists(select from analysis48.mail y where y.diary_id=x.diary_id and y.kind='confirmation' and (y.accepted is not null or y.failed or y.attempts>=2)))
    order by x.due,x.created for update skip locked limit 1;
   if not found then return '{}'; end if;
   select * into strict d from analysis48.diary where id=m.diary_id;
   if exists(select from analysis48.mail where diary_id=d.id and failed and provider is not null)
     or exists(select from newsletter_delivery.suppressions where email=d.email and reason in ('bounced','complained','suppressed'))
     then update analysis48.mail set failed=true where id=m.id; return '{}'; end if;
   update analysis48.mail set due=now()+interval '2 minutes',claim=gen_random_uuid(),attempts=attempts+1 where id=m.id returning * into m;
   return jsonb_build_object('id',m.id,'claim',m.claim,'kind',m.kind,'created',floor(extract(epoch from m.created)*1000)::bigint,'attempts',m.attempts,'email',d.email,
    'report',case when m.kind='report' then d.report end);
 elsif op='settle' then
   update analysis48.mail set claim=null,
    provider=coalesce(provider,p->>'provider'),
    accepted=case when p->>'provider' is not null then coalesce(accepted,now()) else accepted end,
    failed=failed or (accepted is null and (p->>'outcome' in ('hold','permanent') or (attempts>=8 and p->>'provider' is null))),
    due=now()+make_interval(secs=>least(3600,greatest(10,coalesce((p->>'seconds')::int,60))))
    where id=(p->>'mail')::uuid and claim=(p->>'claim')::uuid and (provider is null or p->>'provider' is null or provider=p->>'provider');
   return jsonb_build_object('saved',found);
 elsif op='event' then
   update analysis48.mail x set provider=p->>'provider',accepted=coalesce(x.accepted,now()),
    delivered=case when p->>'event'='email.delivered' then coalesce(x.delivered,now()) else x.delivered end,
    failed=x.failed or p->>'event' in ('email.bounced','email.complained','email.failed','email.suppressed')
    from analysis48.diary y where x.id=(p->>'mail')::uuid and x.diary_id=y.id and y.email=lower(p->>'email')
     and x.attempts>0 and (x.provider is null or x.provider=p->>'provider');
   return '{}';
 elsif op='participants' then
   -- The admin list only needs a short summary. Fetch one extra row for pagination.
   return (select jsonb_build_object('rows',coalesce(jsonb_agg(t order by t.registered desc,t.id desc),'[]'::jsonb))
     from (
       select x.id,x.profile->>'name' as name,x.email,x.registered,x.complete,
         jsonb_array_length(x.entries)>0 as started,x.submitted,
         case when y.failed then 'Failed'
              when y.delivered is not null then 'Delivered'
              when y.accepted is not null then 'Accepted'
              when y.id is not null then 'Pending'
              else 'Not queued' end as delivery
       from analysis48.diary x left join analysis48.mail y on y.diary_id=x.id and y.kind='report'
       where x.registered is not null and x.verified is not null and x.created>now()-interval '30 days'
       order by x.registered desc,x.id desc limit 26 offset (p->>'offset')::int
     ) t);
 elsif op='participant' then
   -- Read the saved assessment without creating a diary session or re-running analysis.
   return jsonb_build_object('participant',(
     select jsonb_build_object('profile',x.profile,'entries',x.entries,'complete',x.complete,
       'submitted',x.submitted,'report',case when x.submitted is not null then x.report end)
     from analysis48.diary x where x.id=(p->>'id')::uuid and x.registered is not null
       and x.verified is not null and x.created>now()-interval '30 days'
   ));
 elsif op='metrics' then
   -- Same first-purchase and refund filters as the existing acquisition funnel.
   -- A consented email match is an association, never proof of causation.
   return (select jsonb_build_object('registrations',count(*),'completed',count(x.submitted),
    'accepted',count(y.accepted),'delivered',count(y.delivered),'failed',count(*) filter(where y.failed),
    'converted',count(*) filter(where x.submitted is not null and exists(
      select from marketing_attribution.sessions s join public."User" u on lower(btrim(u.email))=x.email
      join marketing_attribution.commercial_conversions c on c.user_id=u.id
      where s.id=x.attribution and s.consent_revoked_at is null and s.expires_at>now()
        and c.occurred_at>=x.submitted and c.occurred_at<now() and not c.attribution_expired
        and c.acquisition_classification='first_observed_purchase' and c.refund_status='not_refunded'
        and public.marketing_reporting_eligible_v1(u.id)
        and not exists(select from marketing_attribution.reporting_exclusions e where e.user_id=u.id)
    ))) from analysis48.diary x left join analysis48.mail y on y.diary_id=x.id and y.kind='report'
    where x.registered is not null and x.created>now()-interval '30 days');
 end if;

 select * into d from analysis48.diary where id=(p->>'id')::uuid and verified is not null and created>now()-interval '30 days' for update;
 if not found then return '{"error":"expired"}'; end if;
 if op='finish_report' and d.submitted is not null and d.report_ai and p->'report' is not null then
   -- Freeze the email body before its first send. Never change a retry payload.
   update analysis48.mail set due=now() where diary_id=d.id and id=(p->>'mail')::uuid
     and kind='report' and attempts=0 and due>now() and not failed;
   if found then update analysis48.diary set report=p->'report' where id=d.id returning * into d; end if;
   return jsonb_build_object('report',d.report);
 end if;
 if op<>'read' and d.submitted is not null then return '{"error":"locked"}'; end if;
 if op in ('register','save','submit') and d.revision is distinct from (p->>'revision')::int then return '{"error":"stale"}'; end if;
 if op='register' and d.registered is null and p->'profile'->>'consent'='true' then
   select id into sess from marketing_attribution.sessions where id=(p->>'session')::uuid and consent_revoked_at is null
     and consent_granted_at<=now() and consent_version='v1' and expires_at>now();
   update analysis48.diary set registered=now(),profile=p->'profile',attribution=sess,
     consent_version='assessment-v3',revision=revision+1 where id=d.id returning * into d;

   -- Capture the verified lead even when ongoing marketing was declined.
   select id into wait_id from public.landing_waitlist where lower(btrim(email))=d.email limit 1;
   if wait_id is null then
     insert into public.landing_waitlist(name,email,referral_source)
       values(d.profile->>'name',d.email,'Other') on conflict do nothing returning id into wait_id;
     if wait_id is null then select id into strict wait_id from public.landing_waitlist where email=d.email; end if;
   end if;
   -- The existing email acquisition RPC accepts newsletter or webinar as channel.
   -- Resource key identifies the assessment. Only the separate opt-in below enrols.
   perform public.marketing_record_registration_v1(wait_id,'newsletter','48-hour-analysis',sess);
   if d.profile->>'newsletter'='true' then
     insert into public.email_list_signup(email,name,source,is_active,created_by)
       select d.email,d.profile->>'name','landing_page',true,'website_analysis48'
       where not customer_communications.is_suppressed(d.email) and not newsletter_delivery.internal_contact(d.email)
         and not exists(select from newsletter_delivery.suppressions where email=d.email)
       on conflict do nothing;
   end if;
 elsif op='save' and d.registered is not null then
   update analysis48.diary set entries=p->'entries',complete=p->'complete',revision=revision+1 where id=d.id returning * into d;
 elsif op='submit' and d.registered is not null and d.complete='[true,true]' and p->'report' is not null then
   -- One additional attempt per submission, sharing the existing cohort cap.
   if coalesce((p->>'cap')::int,0)>0 then
     perform pg_advisory_xact_lock(hashtextextended('analysis48/ai',0));
     select coalesce(sum(ai+report_ai::int),0)<(p->>'cap')::int into reserve
       from analysis48.diary where created>now()-interval '30 days';
   end if;
   update analysis48.diary set submitted=now(),report=p->'report',report_ai=reserve,revision=revision+1 where id=d.id returning * into d;
   insert into analysis48.mail(diary_id,kind) values(d.id,'confirmation') returning id into aid;
   insert into analysis48.mail(diary_id,kind,due) values(d.id,'report',
     case when reserve then now()+interval '90 seconds' else now() end) returning id into rid;
 elsif op='ai' and d.registered is not null then
   -- Charge before calling the provider, including failed requests. Global rolling
   -- limit is enforced across processes. No retry loop inside an analysis.
   perform pg_advisory_xact_lock(hashtextextended('analysis48/ai',0));
   if d.ai>=16 or (select coalesce(sum(ai+report_ai::int),0) from analysis48.diary where created>now()-interval '30 days') >= (p->>'cap')::int then
    return '{"error":"limit"}'; end if;
   update analysis48.diary set ai=ai+1 where id=d.id returning * into d;
   return jsonb_build_object('remaining',16-d.ai);
 elsif op='search' and d.registered is not null then
   if d.searches>=150 then return '{"error":"limit"}'; end if;
   update analysis48.diary set searches=searches+1 where id=d.id;
   return '{}';
 elsif op<>'read' then return '{"error":"invalid"}';
 end if;
 return jsonb_build_object('profile',d.profile,'entries',d.entries,'complete',d.complete,'revision',d.revision,
   'submitted',d.submitted,'report',d.report,'remaining',16-d.ai,'mail',aid,'report_mail',rid,'report_ai',reserve);
end $$;
revoke all on function public.website_analysis_v1(text,jsonb) from public,anon,authenticated;
grant execute on function public.website_analysis_v1(text,jsonb) to service_role;
commit;
