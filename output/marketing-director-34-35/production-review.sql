-- COMPLETE REVIEW COPY. PRODUCTION RELEASE IS BLOCKED BY PUBLIC PRIVILEGES.
-- Do not execute until privilege remediation and this release have explicit approval.
-- Use psql -X -v ON_ERROR_STOP=1; gate, core and workflow are ordered.
-- No LOGIN/password statement is included. No production account permissions are enabled.

-- SOURCE: docs/sql/marketing-director-predeployment-gate.sql
-- READ ONLY. Mandatory before the core/workflow proposals and again before LOGIN.
-- Run with psql -X -v ON_ERROR_STOP=1. A failure blocks release; it does not repair grants.
-- Production metadata on 2026-12-13 FAILS this gate. No production mutation is authorized.
BEGIN READ ONLY;
DO $$
DECLARE findings integer;
BEGIN
  SELECT count(*) INTO findings
  FROM pg_namespace n
  CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a
  WHERE a.grantee=0 AND a.privilege_type='CREATE'
    AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema';
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC can create application-schema objects'; END IF;

  SELECT count(*) INTO findings
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL aclexplode(coalesce(c.relacl,
    acldefault(CASE WHEN c.relkind='S' THEN 's'::"char" ELSE 'r'::"char" END,c.relowner))) a
  WHERE a.grantee=0 AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
    AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s
      WHERE s.grantee=0 AND s.privilege_type='USAGE');
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC has application table/sequence privileges (%)', findings; END IF;

  SELECT count(*) INTO findings
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  CROSS JOIN LATERAL aclexplode(a.attacl) x
  WHERE x.grantee=0 AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
    AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s
      WHERE s.grantee=0 AND s.privilege_type='USAGE');
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC has application column privileges (%)', findings; END IF;

  SELECT count(*) INTO findings
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE p.prosecdef AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema'
    AND EXISTS(SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND a.privilege_type='EXECUTE')
    AND EXISTS(SELECT FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) s
      WHERE s.grantee=0 AND s.privilege_type='USAGE');
  IF findings>0 THEN RAISE EXCEPTION 'Release blocked: PUBLIC can execute application SECURITY DEFINER functions (%)', findings; END IF;
END $$;
ROLLBACK;

-- SOURCE: docs/sql/marketing-director-core.proposed.sql
-- Deliverables 3.4/3.5. PROPOSAL ONLY: apply only after production SQL approval.
-- Reuses the verified OAuth schema; no production reporting tables are altered.
BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='eppt_mcp_runtime') THEN
    CREATE ROLE eppt_mcp_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='eppt_mcp_runtime' AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)) THEN
    RAISE EXCEPTION 'MCP runtime must be a restricted role';
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS mcp;
REVOKE ALL ON SCHEMA mcp FROM PUBLIC;
CREATE TABLE IF NOT EXISTS mcp.consent (
  hash text PRIMARY KEY, request jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS mcp.grants (
  id uuid PRIMARY KEY, subject text NOT NULL, client_id text NOT NULL,
  resource text NOT NULL, scopes text[] NOT NULL,
  expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS mcp.codes (
  hash text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES mcp.grants,
  redirect_uri text NOT NULL, challenge text NOT NULL,
  expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE IF NOT EXISTS mcp.tokens (
  hash text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES mcp.grants,
  kind text NOT NULL CHECK (kind IN ('access','refresh')),
  scopes text[] NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX IF NOT EXISTS mcp_tokens_grant_id ON mcp.tokens(grant_id);
CREATE TABLE IF NOT EXISTS mcp.drafts (
  id uuid PRIMARY KEY, subject text NOT NULL, idempotency_key uuid NOT NULL,
  payload_hash text NOT NULL, payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(subject, idempotency_key)
);
CREATE TABLE IF NOT EXISTS mcp.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(), request_id uuid NOT NULL,
  event text NOT NULL, outcome text NOT NULL,
  subject text, grant_id uuid, draft_id uuid
);
CREATE TABLE IF NOT EXISTS mcp.limits (
  bucket text NOT NULL, window_id bigint NOT NULL, count integer NOT NULL,
  PRIMARY KEY(bucket, window_id)
);
-- Runtime cannot delete/alter drafts or audit records, or reach other schemas.
GRANT USAGE ON SCHEMA mcp TO eppt_mcp_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON mcp.consent TO eppt_mcp_runtime;
GRANT SELECT, INSERT, UPDATE ON mcp.grants, mcp.codes, mcp.tokens, mcp.limits TO eppt_mcp_runtime;
GRANT SELECT, INSERT ON mcp.drafts TO eppt_mcp_runtime;
GRANT INSERT ON mcp.audit TO eppt_mcp_runtime;
GRANT USAGE ON SEQUENCE mcp.audit_id_seq TO eppt_mcp_runtime;

COMMIT;

-- SOURCE: docs/sql/marketing-director-workflow.proposed.sql
-- Deliverables 3.4/3.5. PROPOSAL ONLY. Requires core proposal, existing reporting
-- contracts, auth.uid() and public."User". No production execution authorized.
BEGIN;
CREATE TABLE IF NOT EXISTS mcp.report_snapshots (
  id uuid PRIMARY KEY, subject text NOT NULL, body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(body)='object' AND octet_length(body::text)<=1048576)
);
CREATE INDEX IF NOT EXISTS mcp_report_subject_date ON mcp.report_snapshots(subject,created_at);
CREATE TABLE IF NOT EXISTS mcp.organic_permissions (
  account_id uuid PRIMARY KEY, permitted boolean NOT NULL DEFAULT false,
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
-- No accounts are permitted by this migration. Populate only explicitly approved
-- existing account UUIDs in a separately reviewed release statement.
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS payload_version integer NOT NULL DEFAULT 1;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS evidence_snapshot jsonb NOT NULL DEFAULT '[]';
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'New';
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS review_version integer NOT NULL DEFAULT 1;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE mcp.drafts ADD COLUMN IF NOT EXISTS review_request_id uuid;
ALTER TABLE mcp.drafts ADD CONSTRAINT marketing_director_review_status CHECK (review_status IN ('New','Reviewed','Accepted','Dismissed'));
ALTER TABLE mcp.drafts ADD CONSTRAINT marketing_director_payload CHECK (
  payload_version IN (1,2) AND (payload_version=1 OR (
    jsonb_typeof(payload)='object' AND
    octet_length(payload::text)<=32768 AND octet_length(evidence_snapshot::text)<=600000 AND
    payload ?& ARRAY['title','recommendation','supporting_evidence','commercial_rationale','proposed_action','priority','success_measurement'] AND
    jsonb_typeof(payload->'title')='string' AND jsonb_typeof(payload->'recommendation')='string' AND
    jsonb_typeof(payload->'commercial_rationale')='string' AND jsonb_typeof(payload->'proposed_action')='string' AND
    jsonb_typeof(payload->'success_measurement')='string' AND
    payload->>'priority' IN ('Low','Medium','High') AND
    length(payload->>'title') BETWEEN 5 AND 120 AND
    length(payload->>'recommendation') BETWEEN 10 AND 2000 AND
    length(payload->>'commercial_rationale') BETWEEN 10 AND 2000 AND
    length(payload->>'proposed_action') BETWEEN 10 AND 2000 AND
    length(payload->>'success_measurement') BETWEEN 10 AND 1000 AND
    jsonb_typeof(payload->'supporting_evidence')='array' AND
    jsonb_array_length(payload->'supporting_evidence') BETWEEN 1 AND 12 AND
    jsonb_typeof(evidence_snapshot)='array' AND jsonb_array_length(evidence_snapshot) BETWEEN 1 AND 12
  ) IS TRUE)
);
CREATE INDEX IF NOT EXISTS mcp_recommendation_review_date ON mcp.drafts(review_status,created_at DESC,id DESC) WHERE payload_version=2;
GRANT SELECT, INSERT ON mcp.report_snapshots TO eppt_mcp_runtime;
REVOKE INSERT ON mcp.drafts FROM eppt_mcp_runtime;
GRANT INSERT(id,subject,idempotency_key,payload_hash,payload,payload_version,evidence_snapshot) ON mcp.drafts TO eppt_mcp_runtime;
-- OAuth submission cannot set review status/version or execute a review.

CREATE FUNCTION mcp.report_contract_v1(p_section text, p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL, p_account uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; item jsonb;
BEGIN
  IF (p_from IS NULL) <> (p_to IS NULL) OR p_from>=p_to THEN RAISE EXCEPTION 'invalid_period' USING ERRCODE='22023'; END IF;
  CASE p_section
    WHEN 'business' THEN RETURN public.marketing_business_dashboard_v1();
    WHEN 'commercial' THEN RETURN public.marketing_commercial_report_v1();
    WHEN 'payments' THEN RETURN public.marketing_historical_payments_v1();
    WHEN 'funnel' THEN RETURN public.marketing_acquisition_funnel_v1(p_from,p_to,NULL);
    WHEN 'newsletter' THEN RETURN public.marketing_newsletter_campaigns_v1();
    WHEN 'webinars' THEN RETURN public.marketing_webinar_activity_v1();
    WHEN 'consultations' THEN RETURN public.marketing_consultation_activity_v1();
    WHEN 'organic_accounts' THEN
      result := public.marketing_organic_report_v1('accounts');
      RETURN jsonb_build_object('schema_version',1,'retrieved_at',result->'retrieved_at','accounts',
        coalesce((SELECT jsonb_agg(a) FROM jsonb_array_elements(result->'accounts') a
        JOIN mcp.organic_permissions p ON p.account_id=(a->>'id')::uuid AND p.permitted
        WHERE a->>'enabled'='true' AND a->>'status' NOT IN ('restricted','expired','disconnected')), '[]'::jsonb));
    WHEN 'organic_account' THEN
      IF NOT EXISTS (SELECT FROM mcp.organic_permissions WHERE account_id=p_account AND permitted) THEN
        RAISE EXCEPTION 'organic_not_permitted' USING ERRCODE='42501';
      END IF;
      result := public.marketing_organic_report_v1('account',p_account);
      IF result->'account'->>'enabled' IS DISTINCT FROM 'true' OR
        result->'account'->>'status' IS NULL OR result->'account'->>'status' IN ('restricted','expired','disconnected') THEN
        RAISE EXCEPTION 'organic_not_permitted' USING ERRCODE='42501';
      END IF;
      RETURN result;
    ELSE RAISE EXCEPTION 'unknown_contract' USING ERRCODE='22023';
  END CASE;
END $$;
REVOKE ALL ON FUNCTION mcp.report_contract_v1(text,timestamptz,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION mcp.report_contract_v1(text,timestamptz,timestamptz,uuid) TO eppt_mcp_runtime;

CREATE FUNCTION public.marketing_director_recommendations_v1(p_status text DEFAULT NULL,
  p_before timestamptz DEFAULT NULL,p_before_id uuid DEFAULT NULL,p_limit integer DEFAULT 5)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (SELECT FROM public."User" WHERE id=auth.uid() AND role='admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE='42501';
  END IF;
  IF p_limit IS NULL OR p_limit<1 OR p_limit>5 OR (p_status IS NOT NULL AND p_status NOT IN ('New','Reviewed','Accepted','Dismissed'))
    OR (p_before IS NULL)<>(p_before_id IS NULL) THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d.created_at DESC,d.id DESC),'[]'::jsonb) INTO result FROM (
    SELECT id,payload,evidence_snapshot,review_status,review_version,created_at,reviewed_at
    FROM mcp.drafts WHERE payload_version=2 AND (p_status IS NULL OR review_status=p_status)
      AND (p_before IS NULL OR (created_at,id)<(p_before,p_before_id))
    ORDER BY created_at DESC,id DESC LIMIT p_limit+1
  ) d;
  INSERT INTO mcp.audit(request_id,event,outcome,subject)
    VALUES(gen_random_uuid(),'recommendation_list','success',auth.uid()::text);
  RETURN jsonb_build_object('schema_version',1,'items',result,'page_size',p_limit);
END $$;

CREATE FUNCTION public.marketing_director_review_v1(p_id uuid,p_status text,p_expected_version integer,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE d mcp.drafts; actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT FROM public."User" WHERE id=actor AND role='admin') THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_request_id IS NULL OR p_expected_version IS NULL OR p_expected_version<1 OR p_status IS NULL
    OR p_status NOT IN ('New','Reviewed','Accepted','Dismissed') THEN RAISE EXCEPTION 'invalid_review' USING ERRCODE='22023'; END IF;
  SELECT * INTO d FROM mcp.drafts WHERE id=p_id AND payload_version=2 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE='P0002'; END IF;
  IF d.review_request_id=p_request_id THEN
    IF d.review_status<>p_status THEN RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001'; END IF;
    RETURN jsonb_build_object('id',d.id,'review_status',d.review_status,'review_version',d.review_version,'executes_actions',false);
  END IF;
  IF d.review_version<>p_expected_version THEN RAISE EXCEPTION 'review_conflict' USING ERRCODE='40001'; END IF;
  UPDATE mcp.drafts SET review_status=p_status,review_version=review_version+1,
    reviewed_at=now(),reviewed_by=actor,review_request_id=p_request_id WHERE id=p_id RETURNING * INTO d;
  INSERT INTO mcp.audit(request_id,event,outcome,subject,draft_id)
    VALUES(p_request_id,'recommendation_review',p_status,actor::text,p_id);
  -- Acceptance is exclusively this status change. There is no outbox, webhook,
  -- scheduling, campaign mutation, email, advertising or execution integration.
  RETURN jsonb_build_object('id',d.id,'review_status',d.review_status,'review_version',d.review_version,'executes_actions',false);
END $$;
REVOKE ALL ON FUNCTION public.marketing_director_recommendations_v1(text,timestamptz,uuid,integer) FROM PUBLIC,anon,service_role;
REVOKE ALL ON FUNCTION public.marketing_director_review_v1(uuid,text,integer,uuid) FROM PUBLIC,anon,service_role,eppt_mcp_runtime;
GRANT EXECUTE ON FUNCTION public.marketing_director_recommendations_v1(text,timestamptz,uuid,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.marketing_director_review_v1(uuid,text,integer,uuid) TO authenticated;

-- Private schema is not added to PostgREST's exposed schemas. RLS is additional
-- protection; SQL privileges still restrict the runtime's commands/columns.
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['consent','grants','codes','tokens','drafts','audit','limits','report_snapshots','organic_permissions'] LOOP
    EXECUTE format('ALTER TABLE mcp.%I ENABLE ROW LEVEL SECURITY',t);
    IF t<>'organic_permissions' THEN
      EXECUTE format('CREATE POLICY mcp_runtime ON mcp.%I TO eppt_mcp_runtime USING (true) WITH CHECK (true)',t);
    END IF;
  END LOOP;
END $$;
COMMIT;
