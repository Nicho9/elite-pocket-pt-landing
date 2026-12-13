-- PROPOSAL: approved operator/maintenance job only, never the MCP runtime.
-- Retain recommendations, their embedded evidence and audit indefinitely until
-- the owner approves a retention policy. No production execution authorized.
BEGIN;
DELETE FROM mcp.consent WHERE expires_at<now()-interval '1 day';
DELETE FROM mcp.limits WHERE bucket IN ('requests','token','consent','owner-login')
  AND window_id<floor(extract(epoch FROM now()-interval '1 day')/
    CASE WHEN bucket IN ('consent','owner-login') THEN 600 ELSE 60 END);
DELETE FROM mcp.report_snapshots WHERE created_at<now()-interval '30 days';
-- Retain used refresh/code hashes for the complete grant lifetime so replay
-- revocation remains effective. Only expired families can be cleaned up.
DELETE FROM mcp.tokens WHERE grant_id IN (SELECT id FROM mcp.grants WHERE expires_at<now()-interval '1 day');
DELETE FROM mcp.codes WHERE grant_id IN (SELECT id FROM mcp.grants WHERE expires_at<now()-interval '1 day');
DELETE FROM mcp.grants WHERE expires_at<now()-interval '1 day';
COMMIT;
