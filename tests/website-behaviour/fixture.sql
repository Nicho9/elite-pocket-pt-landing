-- Disposable local transaction only. No remote services, emails, customers or tokens.
create role anon;
create role authenticated;
create role service_role;
create schema marketing_attribution;
grant usage on schema marketing_attribution to service_role;
create schema analysis48;
create schema webinar_access;
create schema stripe_lifecycle;
create schema commercial_reporting;
create schema cron;
create function cron.schedule(text,text,text) returns int language sql as 'select 1';
create table marketing_attribution.sessions(id uuid primary key default gen_random_uuid(),
 tracking_basis text default 'explicit_consent', consent_version text default 'v1',
 consent_granted_at timestamptz default now(), consent_revoked_at timestamptz,expires_at timestamptz default now()+interval '30 days');
create table marketing_attribution.acquisition_control(singleton boolean,enabled boolean,individual_attribution_enabled boolean,acquisition_start_at timestamptz);
insert into marketing_attribution.acquisition_control values(true,true,true,now());
create table marketing_attribution.touchpoints(session_id uuid,event_key uuid primary key,utm_source text,utm_campaign text,
 external_campaign_id text,external_ad_id text,acquisition_source text,campaign_id uuid,recorded_at timestamptz default statement_timestamp());
create table marketing_attribution.lead_registrations(session_id uuid,lead_id uuid,registration_id uuid,recorded_at timestamptz,resource_type text,resource_key text);
create table marketing_attribution.identity_links(lead_id uuid,revoked_at timestamptz,user_id uuid);
create table marketing_attribution.customer_privacy_preferences(user_id uuid,attribution_withdrawn_at timestamptz);
create table public."User"(id uuid,email text);
create table public.vip_webinars(id uuid,slug text);
create function public.marketing_reporting_eligible_v1(uuid) returns boolean language sql
 as $$ select $1='22222222-2222-4222-8222-222222222222'::uuid $$;
create table analysis48.diary(attribution uuid,verified timestamptz,registered timestamptz,submitted timestamptz,email text);
create table webinar_access.registrations(waitlist_id uuid,webinar_id uuid,registered_at timestamptz,email text);
create table stripe_lifecycle.bindings(id uuid,price_id text,user_id uuid,subscription_id text,history_complete boolean);
create table stripe_lifecycle.prices(price_id text,product_id text,entitlement_tier text);
create table commercial_reporting.events(subscription_id uuid,user_id uuid,lineage_key text,body jsonb,occurred_at timestamptz,
 environment text,provider text,event_type text);
create table commercial_reporting.transactions(lineage_key text,user_id uuid,transaction_id text,product_id text,environment text,
 provider text,refunded boolean,verified_at timestamptz,money jsonb);
