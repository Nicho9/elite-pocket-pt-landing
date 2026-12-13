-- Run only in the separate eppt_marketing_mcp_staging database.
DO $$ BEGIN
  IF current_database() <> 'eppt_marketing_mcp_staging' THEN
    RAISE EXCEPTION 'Refusing non-MCP staging database';
  END IF;
END $$;
CREATE SCHEMA mcp;
REVOKE ALL ON SCHEMA mcp FROM PUBLIC;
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
CREATE INDEX ON mcp.tokens(grant_id);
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
-- Runtime cannot delete/alter drafts or audit records, or reach other schemas.
GRANT USAGE ON SCHEMA mcp TO eppt_mcp_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON mcp.consent TO eppt_mcp_runtime;
GRANT SELECT, INSERT, UPDATE ON mcp.grants, mcp.codes, mcp.tokens, mcp.limits TO eppt_mcp_runtime;
GRANT SELECT, INSERT ON mcp.drafts TO eppt_mcp_runtime;
GRANT INSERT ON mcp.audit TO eppt_mcp_runtime;
GRANT USAGE ON SEQUENCE mcp.audit_id_seq TO eppt_mcp_runtime;
