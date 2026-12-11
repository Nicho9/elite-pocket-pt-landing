-- Restricted Assignment 03.2 / Deliverable 2 — PROPOSAL ONLY.
-- Not a migration-directory file. Do not apply without separate owner approval.
-- Adds aggregate, read-only reporting; changes no existing function or table.
BEGIN;

CREATE FUNCTION public.marketing_webinar_activity_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $webinars$
WITH registrations AS (
    SELECT s.email, s.created_date
    FROM public.email_list_signup s
    WHERE s.source = 'free_webinar_performance_nutrition'
      AND NOT EXISTS (
          SELECT 1 FROM public."User" u
          WHERE lower(btrim(u.email)) = lower(btrim(s.email))
            AND NOT public.marketing_reporting_eligible_v1(u.id)
      )
), progress AS (
    SELECT p.id, p.user_id, p.webinar_id, p.completed, p.created_at, p.updated_at, p.completed_at
    FROM public.vip_webinar_user_progress p
    WHERE public.marketing_reporting_eligible_v1(p.user_id)
), rows AS (
    SELECT w.id, w.slug, w.title, w.access_tier, w.is_published,
        CASE WHEN w.slug = 'an-introduction-to-performance-nutrition'
             THEN (SELECT count(*) FROM registrations) END AS recorded_registrations,
        CASE WHEN w.slug = 'an-introduction-to-performance-nutrition'
             THEN (SELECT count(DISTINCT nullif(lower(btrim(email)), '')) FROM registrations)
             END AS identifiable_registrants,
        CASE WHEN w.slug = 'an-introduction-to-performance-nutrition' THEN 'dedicated_email_source'
             WHEN w.slug = 'post-workout-nutrition' THEN 'shared_waitlist_not_identifiable'
             ELSE 'no_dedicated_registration_source' END AS registration_coverage,
        CASE WHEN w.slug = 'an-introduction-to-performance-nutrition'
             THEN (SELECT min(created_date) FROM registrations) END AS first_registration_at,
        CASE WHEN w.slug = 'an-introduction-to-performance-nutrition'
             THEN (SELECT max(created_date) FROM registrations) END AS last_registration_at,
        count(p.id) AS progress_records,
        count(DISTINCT p.user_id) AS server_participants,
        count(DISTINCT p.user_id) FILTER (WHERE p.completed IS TRUE) AS server_completions,
        min(p.created_at) AS first_progress_at,
        max(greatest(p.created_at, p.updated_at, p.completed_at)) AS last_progress_at
    FROM public.vip_webinars w
    LEFT JOIN progress p ON p.webinar_id = w.id
    GROUP BY w.id, w.slug, w.title, w.access_tier, w.is_published
)
SELECT jsonb_build_object(
    'schema_version', 1, 'as_of', statement_timestamp(),
    'webinars', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.title, r.id) FROM rows r), '[]'::jsonb)
);
$webinars$;

CREATE FUNCTION public.marketing_consultation_activity_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $consultations$
-- Keep the existing business report's consultation cohort: registered clients
-- with a nonblank verified email, including clients without an app account.
-- App-registration and paying overlaps use the existing account eligibility rule.
WITH clients AS MATERIALIZED (
    SELECT c.id, lower(btrim(c.verified_email)) AS email, c.registered_at
    FROM consultation.clients c
    WHERE nullif(btrim(c.verified_email), '') IS NOT NULL
), identities AS (
    SELECT email, min(registered_at) AS registered_at FROM clients GROUP BY email
), matched_clients AS (
    SELECT c.email,
        bool_or(public.marketing_reporting_eligible_v1(u.id)
            AND u.created_date > c.registered_at) AS subsequent_registration,
        bool_or(public.marketing_reporting_eligible_v1(u.id)
            AND u.created_date > c.registered_at AND EXISTS (
                SELECT 1 FROM commercial_reporting.current s
                WHERE s.user_id = u.id AND s.environment = 'Production'
                  AND s.body->>'paying' = 'true'
                  AND (s.body->>'period_end')::timestamptz > statement_timestamp()
            )) AS subsequent_currently_paying
    FROM identities c LEFT JOIN public."User" u ON lower(btrim(u.email)) = c.email
    GROUP BY c.email
), appointments AS MATERIALIZED (
    SELECT a.id, a.status, a.starts_at FROM consultation.appointments a JOIN clients c ON c.id = a.client_id
), assessments AS MATERIALIZED (
    SELECT a.id, a.assessed_on FROM consultation.assessments a JOIN clients c ON c.id = a.client_id
), reports AS MATERIALIZED (
    SELECT r.id, r.released_at, r.approved_at FROM consultation.reports r JOIN clients c ON c.id = r.client_id
), delivered AS (
    SELECT r.id FROM reports r
    WHERE EXISTS (
        SELECT 1 FROM consultation.deliveries d WHERE d.report_id = r.id
          AND ((d.status = 'delivered' AND d.provider_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM consultation.delivery_events e
                       WHERE e.delivery_id = d.id AND e.status = 'delivered' AND e.provider_id IS NOT NULL))
    )
)
SELECT jsonb_build_object(
    'schema_version', 1, 'as_of', statement_timestamp(),
    'clients', (SELECT count(*) FROM identities),
    'appointments', (SELECT count(*) FROM appointments),
    'appointment_statuses', coalesce((SELECT jsonb_object_agg(status, n) FROM (
        SELECT status, count(*) AS n FROM appointments GROUP BY status
    ) s), '{}'::jsonb),
    'assessments', (SELECT count(*) FROM assessments),
    'reports_approved', (SELECT count(*) FROM reports WHERE approved_at IS NOT NULL),
    'reports_released', (SELECT count(*) FROM reports WHERE released_at IS NOT NULL),
    'reports_delivered', (SELECT count(*) FROM delivered),
    'subsequent_app_registrations', (SELECT count(*) FROM matched_clients WHERE subsequent_registration),
    'subsequent_registrations_currently_paying', (SELECT count(*) FROM matched_clients WHERE subsequent_currently_paying),
    'first_client_registered_at', (SELECT min(registered_at) FROM clients),
    'last_client_registered_at', (SELECT max(registered_at) FROM clients),
    'first_appointment_at', (SELECT min(starts_at) FROM appointments),
    'last_appointment_at', (SELECT max(starts_at) FROM appointments),
    'first_assessment_on', (SELECT min(assessed_on) FROM assessments),
    'last_assessment_on', (SELECT max(assessed_on) FROM assessments)
);
$consultations$;

CREATE FUNCTION public.marketing_historical_payments_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $payments$
-- The ledger's PRIMARY KEY(lineage_key, transaction_id) provides uniqueness.
-- Never join lifecycle events: several events can refer to one transaction.
-- Money amounts are exact decimal MAJOR units in the authoritative contract.
WITH eligible AS MATERIALIZED (
    SELECT t.kind, t.money, t.refunded, t.verified_at
    FROM commercial_reporting.transactions t
    WHERE t.environment = 'Production'
      AND public.marketing_reporting_eligible_v1(t.user_id)
), valued AS (
    SELECT e.*,
        CASE WHEN money->>'status' = 'verified'
               AND money->>'currency' ~ '^[A-Z]{3}$'
               AND money->>'amount' ~ '^[0-9]+(\.[0-9]+)?$'
             THEN (money->>'amount')::numeric END AS amount,
        money->>'currency' AS currency
    FROM eligible e
), paid AS MATERIALIZED (
    SELECT * FROM valued WHERE kind IN ('full_price', 'discounted') AND amount > 0
), currencies AS (
    SELECT currency, count(*) AS transactions,
        sum(amount)::text AS verified_transaction_value,
        count(*) FILTER (WHERE refunded IS TRUE) AS transactions_marked_refunded,
        min(verified_at) AS first_verified_at, max(verified_at) AS last_verified_at
    FROM paid GROUP BY currency
)
SELECT jsonb_build_object(
    'schema_version', 1, 'as_of', statement_timestamp(),
    'currencies', coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY currency) FROM currencies c), '[]'::jsonb),
    'verified_payment_transactions', (SELECT count(*) FROM paid),
    'unavailable_value_transactions', (SELECT count(*) FROM valued WHERE kind IN ('full_price', 'discounted') AND amount IS NULL),
    'zero_value_transactions', (SELECT count(*) FROM valued WHERE kind IN ('full_price', 'discounted') AND amount = 0),
    'non_payment_transactions', (SELECT count(*) FROM valued WHERE kind NOT IN ('full_price', 'discounted')),
    'first_ledger_verification_at', (SELECT min(verified_at) FROM eligible),
    'last_ledger_verification_at', (SELECT max(verified_at) FROM eligible)
);
$payments$;

ALTER FUNCTION public.marketing_webinar_activity_v1() OWNER TO postgres;
ALTER FUNCTION public.marketing_consultation_activity_v1() OWNER TO postgres;
ALTER FUNCTION public.marketing_historical_payments_v1() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.marketing_webinar_activity_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketing_consultation_activity_v1() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.marketing_historical_payments_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marketing_webinar_activity_v1() TO service_role;
GRANT EXECUTE ON FUNCTION public.marketing_consultation_activity_v1() TO service_role;
GRANT EXECUTE ON FUNCTION public.marketing_historical_payments_v1() TO service_role;
COMMIT;
