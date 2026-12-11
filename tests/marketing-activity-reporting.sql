-- Synthetic fixtures only. Run with marketing-activity-reporting.py against
-- an empty local test database. The runner wraps all work in a rollback.
CREATE SCHEMA auth;
CREATE SCHEMA marketing_attribution;
CREATE SCHEMA consultation;
CREATE SCHEMA commercial_reporting;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE FUNCTION pg_temp.id(n integer) RETURNS uuid LANGUAGE sql AS $$ SELECT lpad(n::text,32,'0')::uuid $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY, deleted_at timestamptz, is_anonymous boolean);
CREATE TABLE public."User"(id uuid PRIMARY KEY,email text,role text,created_date timestamptz);
CREATE TABLE marketing_attribution.reporting_exclusions(user_id uuid PRIMARY KEY);
-- Existing eligibility predicate, unchanged from 081_reporting_exclusions.sql.
CREATE FUNCTION public.marketing_reporting_eligible_v1(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
SELECT EXISTS (SELECT 1 FROM auth.users a JOIN public."User" u ON u.id=a.id
WHERE a.id=p_user_id AND a.deleted_at IS NULL AND a.is_anonymous IS FALSE
AND u.role='user' AND NOT EXISTS (SELECT 1 FROM marketing_attribution.reporting_exclusions e WHERE e.user_id=a.id));
$$;
CREATE TABLE public.email_list_signup(id uuid, email text, source text,created_date timestamptz);
CREATE TABLE public.vip_webinars(id uuid PRIMARY KEY,slug text,title text,access_tier text,is_published boolean);
CREATE TABLE public.vip_webinar_user_progress(id uuid,user_id uuid,webinar_id uuid,completed boolean,created_at timestamptz,updated_at timestamptz,completed_at timestamptz);
CREATE TABLE consultation.clients(id uuid PRIMARY KEY,verified_email text,registered_at timestamptz);
CREATE TABLE consultation.appointments(id uuid PRIMARY KEY,client_id uuid,status text,starts_at timestamptz);
CREATE TABLE consultation.assessments(id uuid PRIMARY KEY,client_id uuid,assessed_on date);
CREATE TABLE consultation.reports(id uuid PRIMARY KEY,client_id uuid,released_at timestamptz,approved_at timestamptz);
CREATE TABLE consultation.deliveries(id uuid PRIMARY KEY,report_id uuid,status text,provider_id text);
CREATE TABLE consultation.delivery_events(id uuid PRIMARY KEY,delivery_id uuid,status text,provider_id text);
CREATE TABLE commercial_reporting.current(user_id uuid,environment text,body jsonb);
CREATE TABLE commercial_reporting.transactions(lineage_key text,transaction_id text,user_id uuid,environment text,kind text,money jsonb,refunded boolean,verified_at timestamptz,PRIMARY KEY(lineage_key,transaction_id));

INSERT INTO auth.users SELECT pg_temp.id(n),CASE WHEN n=4 THEN now() END,n=5 FROM generate_series(1,6) n;
INSERT INTO public."User" SELECT pg_temp.id(n),'synthetic'||n||'@example.invalid',CASE WHEN n=3 THEN 'admin' ELSE 'user' END,CASE WHEN n=6 THEN '2025-01-01' ELSE '2026-02-01' END::timestamptz FROM generate_series(1,6) n;
INSERT INTO marketing_attribution.reporting_exclusions VALUES(pg_temp.id(2));
INSERT INTO public."User" VALUES(pg_temp.id(7),'missing-auth@example.invalid','user','2026-02-01');
INSERT INTO auth.users VALUES(pg_temp.id(8),null,false);
INSERT INTO public.email_list_signup VALUES
(pg_temp.id(1),' Synthetic1@example.invalid ','free_webinar_performance_nutrition','2026-01-01'),
(pg_temp.id(2),'synthetic1@example.invalid','free_webinar_performance_nutrition','2026-01-02'),
(pg_temp.id(3),'guest@example.invalid','free_webinar_performance_nutrition','2026-01-02'),
(pg_temp.id(4),'synthetic2@example.invalid','free_webinar_performance_nutrition','2026-01-02'),
(pg_temp.id(5),'synthetic3@example.invalid','free_webinar_performance_nutrition','2026-01-02'),
(pg_temp.id(6),'unrelated@example.invalid','landing_waitlist','2026-01-02');
INSERT INTO public.vip_webinars VALUES
(pg_temp.id(1),'an-introduction-to-performance-nutrition','Intro','free',true),
(pg_temp.id(2),'post-workout-nutrition','Post workout','free',true),
(pg_temp.id(3),'insulin-resistance-what-it-is-and-what-does-it-affect','Insulin','vip',true);
INSERT INTO public.vip_webinar_user_progress SELECT pg_temp.id(n),pg_temp.id(n),pg_temp.id(1),true,'2026-01-01','2026-01-02','2026-01-02' FROM generate_series(1,5) n;
INSERT INTO public.vip_webinar_user_progress VALUES(pg_temp.id(7),pg_temp.id(6),pg_temp.id(2),false,'2026-01-01','2026-01-02',null);
INSERT INTO consultation.clients VALUES
(pg_temp.id(1),' Synthetic1@example.invalid ','2026-01-01'),
(pg_temp.id(2),'synthetic2@example.invalid','2026-01-01'),
(pg_temp.id(3),'guest@example.invalid','2026-01-01'),
(pg_temp.id(4),'synthetic6@example.invalid','2026-01-01'),
(pg_temp.id(5),'  ','2026-01-01');
INSERT INTO consultation.appointments VALUES(pg_temp.id(1),pg_temp.id(1),'scheduled','2026-01-03'),(pg_temp.id(2),pg_temp.id(3),'cancelled','2026-01-04');
INSERT INTO consultation.assessments VALUES(pg_temp.id(1),pg_temp.id(1),'2026-01-03');
INSERT INTO consultation.reports SELECT pg_temp.id(n),pg_temp.id(1),CASE WHEN n<4 THEN '2026-01-04'::timestamptz END,CASE WHEN n<3 THEN '2026-01-03'::timestamptz END FROM generate_series(1,4)n;
INSERT INTO consultation.deliveries VALUES
(pg_temp.id(1),pg_temp.id(1),'delivered','provider1'),
(pg_temp.id(2),pg_temp.id(1),'delivered','resend1'),
(pg_temp.id(3),pg_temp.id(2),'failed','provider2'),
(pg_temp.id(4),pg_temp.id(3),'accepted','provider3'),
(pg_temp.id(5),pg_temp.id(4),'delivered',null);
INSERT INTO consultation.delivery_events VALUES(pg_temp.id(1),pg_temp.id(3),'delivered','provider2'),(pg_temp.id(2),pg_temp.id(3),'delivered','provider2');
INSERT INTO commercial_reporting.current SELECT pg_temp.id(n),'Production',jsonb_build_object('paying',true,'period_end',now()+interval '1 day') FROM generate_series(1,6)n;
INSERT INTO commercial_reporting.transactions VALUES
('lineage','1',pg_temp.id(1),'Production','full_price','{"status":"verified","currency":"AED","amount":"0.1"}',false,now()),
('lineage','2',pg_temp.id(1),'Production','discounted','{"status":"verified","currency":"AED","amount":"0.2"}',true,now()),
('lineage','3',pg_temp.id(6),'Production','full_price','{"status":"verified","currency":"USD","amount":"12345678901234567890.12"}',false,now()),
('lineage','4',pg_temp.id(1),'Production','full_price','{"status":"unavailable"}',false,now()),
('lineage','5',pg_temp.id(1),'Production','full_price','{"status":"verified","currency":"AED","amount":"0"}',false,now()),
('lineage','6',pg_temp.id(1),'Production','free_voucher','{"status":"verified","currency":"AED","amount":"99"}',false,now()),
('lineage','7',pg_temp.id(2),'Production','full_price','{"status":"verified","currency":"AED","amount":"100"}',false,now()),
('lineage','8',pg_temp.id(3),'Production','full_price','{"status":"verified","currency":"AED","amount":"100"}',false,now()),
('lineage','9',pg_temp.id(4),'Production','full_price','{"status":"verified","currency":"AED","amount":"100"}',false,now()),
('lineage','10',pg_temp.id(5),'Production','full_price','{"status":"verified","currency":"AED","amount":"100"}',false,now()),
('lineage','11',pg_temp.id(1),'Sandbox','full_price','{"status":"verified","currency":"AED","amount":"100"}',false,now()),
('lineage','12',pg_temp.id(1),'Production','full_price','{"status":"verified","currency":"AED","amount":"invalid"}',false,now()),
('lineage','13',pg_temp.id(7),'Production','full_price','{"status":"verified","currency":"AED","amount":"999"}',false,now()),
('lineage','14',pg_temp.id(8),'Production','full_price','{"status":"verified","currency":"AED","amount":"999"}',false,now()),
('lineage','15',pg_temp.id(99),'Production','full_price','{"status":"verified","currency":"AED","amount":"999"}',false,now());

-- PROPOSAL_INSERTION_POINT

DO $$ DECLARE w jsonb; c jsonb; p jsonb; x record; BEGIN
w:=public.marketing_webinar_activity_v1();c:=public.marketing_consultation_activity_v1();p:=public.marketing_historical_payments_v1();
ASSERT jsonb_array_length(w->'webinars')=3;
SELECT value INTO w FROM jsonb_array_elements(w->'webinars') WHERE value->>'slug'='an-introduction-to-performance-nutrition';
ASSERT (w->>'recorded_registrations')::int=3; ASSERT (w->>'identifiable_registrants')::int=2;
ASSERT (w->>'server_participants')::int=1; ASSERT (w->>'server_completions')::int=1;
SELECT value INTO w FROM jsonb_array_elements(public.marketing_webinar_activity_v1()->'webinars') WHERE value->>'slug'='post-workout-nutrition';
ASSERT w->'recorded_registrations'='null'::jsonb; ASSERT (w->>'server_participants')::int=1; ASSERT (w->>'server_completions')::int=0;
ASSERT (c->>'clients')::int=4; ASSERT (c->>'appointments')::int=2; ASSERT (c->>'assessments')::int=1;
ASSERT (c->>'reports_approved')::int=2; ASSERT (c->>'reports_released')::int=3; ASSERT (c->>'reports_delivered')::int=2;
ASSERT (c->>'subsequent_app_registrations')::int=1; ASSERT (c->>'subsequent_registrations_currently_paying')::int=1;
ASSERT (c->'appointment_statuses'->>'cancelled')::int=1;
ASSERT (p->>'verified_payment_transactions')::int=3; ASSERT (p->>'unavailable_value_transactions')::int=2;
ASSERT (p->>'zero_value_transactions')::int=1; ASSERT (p->>'non_payment_transactions')::int=1;
SELECT value INTO w FROM jsonb_array_elements(p->'currencies') WHERE value->>'currency'='AED';
ASSERT w->>'verified_transaction_value'='0.3'; ASSERT (w->>'transactions')::int=2; ASSERT (w->>'transactions_marked_refunded')::int=1;
SELECT value INTO w FROM jsonb_array_elements(p->'currencies') WHERE value->>'currency'='USD';
ASSERT w->>'verified_transaction_value'='12345678901234567890.12';
FOR x IN SELECT oid,provolatile,prosecdef,proconfig FROM pg_proc WHERE proname IN ('marketing_webinar_activity_v1','marketing_consultation_activity_v1','marketing_historical_payments_v1') LOOP
ASSERT x.provolatile='s'; ASSERT x.prosecdef; ASSERT x.proconfig=ARRAY['search_path=pg_catalog'];
ASSERT NOT has_function_privilege('anon',x.oid,'EXECUTE'); ASSERT NOT has_function_privilege('authenticated',x.oid,'EXECUTE'); ASSERT has_function_privilege('service_role',x.oid,'EXECUTE');
END LOOP;
RAISE NOTICE 'PASS: source eligibility, distinct recipients, null/zero, delivery/resend deduplication, registration order, exact currency totals, and restricted permissions';
END $$;
SET TRANSACTION READ ONLY;
SET LOCAL ROLE service_role;
SELECT public.marketing_webinar_activity_v1()->>'schema_version' AS webinar_contract,
public.marketing_consultation_activity_v1()->>'schema_version' AS consultation_contract,
public.marketing_historical_payments_v1()->>'schema_version' AS payments_contract;
RESET ROLE;
