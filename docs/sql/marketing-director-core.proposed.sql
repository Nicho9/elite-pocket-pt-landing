-- Deliverables 3.4/3.5. PROPOSAL ONLY: apply only after production SQL approval.
-- Reuses the verified OAuth schema; no production reporting tables are altered.
BEGIN;
-- Fresh installation only. Refuse an existing namespace rather than altering it.
CREATE SCHEMA mcp;
REVOKE ALL ON SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE mcp.consent (
  hash text PRIMARY KEY, request jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE mcp.grants (
  id uuid PRIMARY KEY, subject text NOT NULL, client_id text NOT NULL,
  resource text NOT NULL, scopes text[] NOT NULL,
  expires_at timestamptz NOT NULL, revoked_at timestamptz
);
CREATE TABLE mcp.codes (
  hash text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES mcp.grants,
  redirect_uri text NOT NULL, challenge text NOT NULL,
  expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE mcp.tokens (
  hash text PRIMARY KEY, grant_id uuid NOT NULL REFERENCES mcp.grants,
  kind text NOT NULL CHECK (kind IN ('access','refresh')),
  scopes text[] NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX mcp_tokens_grant_id ON mcp.tokens(grant_id);
CREATE TABLE mcp.drafts (
  id uuid PRIMARY KEY, subject text NOT NULL, idempotency_key uuid NOT NULL,
  payload_hash text NOT NULL, payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(subject, idempotency_key)
);
CREATE TABLE mcp.audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(), request_id uuid NOT NULL,
  event text NOT NULL, outcome text NOT NULL,
  subject text, grant_id uuid, draft_id uuid
);
CREATE TABLE mcp.limits (
  bucket text NOT NULL, window_id bigint NOT NULL, count integer NOT NULL,
  PRIMARY KEY(bucket, window_id)
);
-- No integration LOGIN or direct table grants. Only owner-executed fixed RPCs.
REVOKE ALL ON ALL TABLES IN SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA mcp FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
