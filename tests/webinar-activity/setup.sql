-- Augment the existing marketing fixture with the pre-WP1 website contracts.
alter table public.vip_webinars add primary key(id), add column is_published boolean default true, add column access_tier text default 'free';
alter table public."User" add primary key(id);
create table public.vip_webinar_sections(id uuid primary key,webinar_id uuid,sort_order int);
create table public.vip_webinar_user_progress(id uuid primary key default gen_random_uuid(),user_id uuid,webinar_id uuid,
  current_section_id uuid, completed boolean, completed_at timestamptz,created_at timestamptz default now(),
  updated_at timestamptz, unique(user_id,webinar_id));
create table public.landing_waitlist(id uuid primary key default gen_random_uuid(),email text unique,name text,referral_source text,created_at timestamptz default now());
create table public.email_list_signup(id uuid primary key default gen_random_uuid(),email text unique,name text,source text,is_active boolean,created_by text);
create schema customer_communications;
create function customer_communications.is_suppressed(text) returns boolean language sql as 'select false';
create schema newsletter_delivery;
create table newsletter_delivery.control(singleton boolean,max_attempts int,request_interval_ms int,next_request_at timestamptz);
create function newsletter_delivery.internal_contact(text) returns boolean language sql as $$select $1 like 'internal@%'$$;
create function newsletter_delivery.eligible(text) returns boolean language sql as 'select true';
