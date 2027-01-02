-- Standalone fixture. Use a NEW disposable database and cluster with no existing roles.
\set ON_ERROR_STOP on
do $$ begin assert current_setting('listen_addresses')=''; end $$;
create role anon;
create role authenticated;
create role service_role bypassrls;
create role vip_specialist in role authenticated;
create role consultation_specialist in role authenticated;
create schema commercial_reporting;
create schema stripe_lifecycle;
create schema meta_paid;
create schema website_intake;
create table public."User"(id uuid,full_name text,subscription_status text,subscription_tier text,partnership_program text,is_lifting_zone_member boolean,six_week_order uuid,six_week_start date,six_week_expires_at timestamptz,six_week_revoked_at timestamptz,created_date timestamptz default now());
create view admin_user_activity_overview as select id,full_name,created_date from public."User";
create table public."Subscription"(user_id uuid,status text,cancel_at_period_end boolean,current_period_end timestamptz);
create table public.vip_coaching_clients(user_id uuid);
create function public.is_admin(uuid) returns boolean language sql as $$select $1='10000000-0000-4000-a000-000000000001'$$;
create function public.marketing_reporting_eligible_v1(uuid) returns boolean language sql as $$select $1 is not null$$;
create function public.user_has_app_access(uuid) returns boolean language sql as $$select exists(select from public."User" where id=$1 and subscription_status='active')$$;
create table commercial_reporting.current(user_id uuid,lineage_key text,provider text,subscription_id uuid,environment text,body jsonb);
create table commercial_reporting.transactions(user_id uuid,lineage_key text,provider text,transaction_id text,environment text,money jsonb,refunded boolean,verified_at timestamptz,plan text,kind text);
create table commercial_reporting.events(user_id uuid,lineage_key text,provider text,environment text,body jsonb,event_type text,occurred_at timestamptz);
create table commercial_reporting.observations(user_id uuid,lineage_key text,provider text,environment text,body jsonb,effective_at timestamptz,observation_key text);
create table stripe_lifecycle.bindings(id uuid,user_id uuid,price_id text,manages_paid_vip boolean);
create table stripe_lifecycle.prices(price_id text,product_id text,plan text,entitlement_tier text);
create table meta_paid.daily(account_id text,campaign_id text,report_day date,timezone_name text,spend numeric,currency text,retrieved_at timestamptz,campaign_name text,grain text);
create table website_intake.orders(id uuid,offer text,uid uuid,name text,email text,state text,cents int,start_at timestamptz,end_at timestamptz,paid_at timestamptz,removed_at timestamptz,fulfilled_at timestamptz,cancel_at_end boolean,payment text,session text,subscription text,created_at timestamptz);
create table website_intake.transformation_bookings(order_id uuid,live boolean);
create table website_intake.transformation_delivery(order_id uuid,sent_at timestamptz,recipient text);
insert into public."User"(id,full_name,subscription_status) values('00000000-0000-4000-a000-000000000001','Synthetic','active');
insert into commercial_reporting.current select id,'apple-1','apple',null,'Production',jsonb_build_object('product_id','elite_pocket_pt_monthly','transaction_id','sale','verified_at',now(),'verification','verified','schema_version',1,'environment','Production','plan','monthly','paying',true,'payment_status','paid','kind','full_price','provider_access_active',true,'transaction_refunded',false,'period_end',now()+interval '28 days','period_start',now()-interval '2 days') from public."User";
insert into commercial_reporting.current select id,'sandbox','apple',null,'Sandbox','{}'::jsonb from public."User";
insert into commercial_reporting.transactions select id,'apple-1','apple','sale','Production','{"amount":"12.45","currency":"AED","status":"verified"}'::jsonb,false,now(),'monthly','full_price' from public."User";
insert into commercial_reporting.events select id,'apple-1','apple','Production','{"transaction_id":"sale"}'::jsonb,'purchase',now()-interval '2 days' from public."User";
insert into commercial_reporting.observations select user_id,lineage_key,provider,environment,body,now(),'fixture' from commercial_reporting.current;
insert into website_intake.orders(id,offer,session,state,paid_at,payment) select gen_random_uuid(),'challenge',s,'paid',now(),'payment' from unnest(array['cs_live_fixture','cs_test_fixture']) s;
insert into meta_paid.daily select 'a','c',current_date,'Asia/Dubai',22,'AED',now(),'Sample',g from unnest(array['campaign','adset','ad']) g;
\ir ../../supabase/migrations/20261228030005_admin_membership_reports.sql
create schema elite_band;
create table elite_band.orders(id uuid default gen_random_uuid(),owner_id uuid,sku text,state text,cents int,
  session_id text,payment_id text,charge_id text,paid_at timestamptz,activated_at timestamptz,expires_at timestamptz);
\ir ../../supabase/migrations/20270102094949_admin_yearly_paid_band.sql
do $$ declare u uuid:=(select id from public."User"); b jsonb;
begin
 insert into elite_band.orders(owner_id,sku,state,cents,session_id,payment_id,charge_id,paid_at,activated_at,expires_at)
 select case when n<2 then u when n<>2 then gen_random_uuid() end,
  case when n=3 then 'member' else 'bundle' end,
  case n when 4 then 'refunded' when 5 then 'disputed' when 6 then 'held' else 'paid' end,
  case when n=7 then 10400 else 26900 end,case when n=8 then 'cs_test_fake' else 'cs_live_fixture' end,
  case when n<>9 then 'pi_fixture' end,case when n<>10 then 'ch_fixture' end,case when n<>11 then start_at end,
  start_at,start_at+interval '12 months'
 from generate_series(0,14) n cross join lateral (select case n when 12 then now()-interval '12 months'
   when 13 then now()+interval '1 day' when 14 then null else now()-n*interval '1 day' end start_at) t;
 b:=admin_membership_snapshot_v1(false,false)->'bandAnnual';
 assert b=admin_membership_snapshot_v1(true,false)->'bandAnnual';
 assert (select count(*) from jsonb_object_keys(b))=1;
 assert (b->u::text->>'start')::timestamptz=now() and (b->u::text->>'amount')::numeric=269;
 assert b::text !~ 'pi_fixture|ch_fixture|cs_live_fixture';
end $$;
\ir ../../supabase/migrations/20261228030006_admin_finance.sql
\ir ../../commercial-admin/intake/supabase/migrations/20261228025951_admin_intake_read.sql
do $$ declare r text; f regprocedure; begin
for f in select oid::regprocedure from pg_proc where proname in ('admin_directory_snapshot_v1','admin_membership_snapshot_v1','admin_finance_record_v1','admin_finance_snapshot_v1','admin_intake_report_v1') loop
  foreach r in array array['anon','authenticated','vip_specialist','consultation_specialist'] loop
    assert not has_function_privilege(r,f,'execute');assert not has_schema_privilege(r,'admin_reporting','usage');
  end loop;
  assert has_function_privilege('service_role',f,'execute');
end loop;
end $$;
set role service_role;
do $$ declare
  a uuid:='10000000-0000-4000-a000-000000000001';
  i uuid:=gen_random_uuid();
  v jsonb:='{"reference":"Receipt 1","supplier":"Demo","amount":"12","currency":"AED","status":"Estimate"}';
  j jsonb;
begin
 j:=admin_directory_snapshot_v1(true,false);
 assert not j?'terms' and j#>>'{people,0,profile,full_name}'='Synthetic';
 j:=admin_membership_snapshot_v1(false,false);
 assert jsonb_array_length(j->'terms')=1 and j#>>'{terms,0,product}'='app';
 assert j#>>'{people,0,profile}' is null;
 assert admin_membership_snapshot_v1(true,false)#>>'{people,0,profile,full_name}'='Synthetic';
 assert jsonb_array_length(admin_intake_report_v1('members',false))=1;
 assert jsonb_array_length(admin_intake_report_v1('vip',true))=0;
 begin perform admin_finance_record_v1(gen_random_uuid(),i,0,v);raise exception 'nonadmin';
 exception when invalid_parameter_value then null;end;
 begin perform admin_finance_record_v1(a,i,0,v-'amount');raise exception 'null amount accepted';
 exception when invalid_parameter_value then null;end;
 assert admin_finance_record_v1(a,i,0,v)=1;
 begin perform admin_finance_record_v1(a,i,0,v);raise exception 'stale edit';exception when unique_violation then null;end;
 begin perform admin_finance_record_v1(a,gen_random_uuid(),0,v);raise exception 'duplicate';exception when unique_violation then null;end;
 assert admin_finance_record_v1(a,i,1,v||'{"status":"Paid","interval":"Monthly"}'::jsonb)=2;
 j:=admin_finance_snapshot_v1();
 assert jsonb_array_length(j->'entries')=2 and jsonb_array_length(j->'sales')=1 and jsonb_array_length(j->'ads')=1;
 assert j#>>'{sales,0,amount}'='12.45' and j#>>'{sales,0,purchased}' is not null;
 v:=v||jsonb_build_object('parent',i,'reference','renewal');
 assert admin_finance_record_v1(a,gen_random_uuid(),0,v)=1;
 begin perform admin_finance_record_v1(a,gen_random_uuid(),0,v||'{"reference":"another"}'::jsonb);
 raise exception 'duplicate renewal';exception when unique_violation then null;end;
end $$;
reset role;
\ir ../../docs/admin/hold-main.sql
\ir ../../docs/admin/hold-intake.sql
do $$ begin
 assert not has_function_privilege('service_role','admin_finance_snapshot_v1()','execute');
 assert (select count(*) from admin_reporting.finance_entries)=3;
end $$;
