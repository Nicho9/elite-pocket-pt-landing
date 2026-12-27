-- Only used by journey.mjs in a freshly initialised local cluster.
create role anon; create role authenticated; create role service_role;
create schema marketing_attribution;
create schema newsletter_delivery;
create schema customer_communications;
create table public."User"(id uuid primary key,email text);
create table public.landing_waitlist(id uuid default gen_random_uuid(),email text unique,name text,referral_source text check(referral_source in ('landing_newsletter_signup','Other')));
create table public.email_list_signup(email text,name text,is_active boolean,source text, created_by text);
create unique index lower_email on public.email_list_signup(lower(trim(email)));
create table newsletter_delivery.suppressions(email text,reason text);
create function customer_communications.is_suppressed(text) returns boolean language sql as $$select exists(select from newsletter_delivery.suppressions where email=$1)$$;
create function newsletter_delivery.internal_contact(text) returns boolean language sql as $$select false$$;
create table marketing_attribution.allowed_destinations(path text primary key, active boolean);
create table marketing_attribution.sessions(id uuid primary key,consent_granted_at timestamptz default now(),consent_version text default 'v1',consent_revoked_at timestamptz,expires_at timestamptz default now()+interval '30 days');
create table marketing_attribution.commercial_conversions(user_id uuid,occurred_at timestamptz,attribution_expired boolean,acquisition_classification text,refund_status text);
create table marketing_attribution.reporting_exclusions(user_id uuid);
create table marketing_attribution.registrations(id uuid,kind text,resource text,session uuid);
create function public.marketing_record_registration_v1(uuid,text,text,uuid) returns uuid language sql as $$
insert into marketing_attribution.registrations values($1,$2,$3,$4) returning id$$;
create function public.marketing_reporting_eligible_v1(uuid) returns boolean language sql as $$select true$$;
insert into public.email_list_signup values('diary@example.test','Original',false,'other','prior');
insert into newsletter_delivery.suppressions values('diary@example.test','unsubscribe');
insert into marketing_attribution.sessions(id) values('00000000-0000-4000-8000-000000000009');

-- Store the proposed cron statement so the test can run it against a no-network stub.
create schema cron;
create schema net;
create schema vault;
create table vault.decrypted_secrets(name text, decrypted_secret text);
insert into vault.decrypted_secrets values ('analysis48_worker_secret', repeat('x',48));
create table cron.jobs(name text, schedule text, command text);
create function cron.schedule(text,text,text) returns bigint language sql as $$
  insert into cron.jobs values($1,$2,$3) returning 1::bigint
$$;
create function net.http_post(url text, body jsonb, params jsonb default '{}', headers jsonb default '{}',timeout_milliseconds integer default 1000) returns bigint language sql as $$
  select case when url = 'https://www.elitepocketpt.com/api/analysis/worker'
    and headers->>'Authorization'='Bearer '||repeat('x',48) then 1 else 0 end::bigint
$$;
