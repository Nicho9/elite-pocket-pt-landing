> Superseded for production activation by `GATEWAY-RELEASE.md` and the current `production-review.sql`. Historical direct-SQL credential and LOGIN instructions below must not be followed. Accepted staging evidence remains valid.

**Deliverables 3.4/3.5 release candidate — production activation BLOCKED**

Prepared 13 December 2026. No production mutations or deployments occurred. No Tasks 4/5 or new product features. The actual Dot acceptance is verified; production security preflight was completed read-only and failed isolation requirements.

**Actual unattended evidence**

Owner reports actual Marketing Director Dot execution 08:56:26–08:57:46 UTC without intervention. The database independently records:

| UTC time | Audit ID | Event |
|---|---|---|
| 08:57:23.028 | 1452 | token / refreshed |
| 08:57:24.975 | 1457 | get_marketing_report / success |
| 08:57:31.938 | 1458 | token / refreshed |
| 08:57:36.859 | 1463 | submit_marketing_recommendation / created |
| 08:57:42.374 | 1464 | token / refreshed |
| 08:57:46.447 | 1469 | submit_marketing_recommendation / replayed |

Report `f651c003-d484-46d7-830f-7beeb35fd1a9`; draft `c67016db-4770-4b44-bd85-638bf4898352`. Exactly one stored row, status draft, review_status New, review_version 1, payload_version 2. Actual key `7d4ca0d7-2af6-4832-8428-cd323b1c1e47` differs from the prompt's proposed key; both actual calls used the actual key. Stored payload hash matches its schema-normalized payload. Evidence references the exact report/commercial paying-account metric and resolves to 32. All seven report sections are available. The last audit timestamp is within the owner's reported final second.

The original prepared-key collector returned zero because Dot used the different key; no data was missing. `actual-dot-acceptance.json` and `acceptance-security-summary.json` contain the correlated records. The audit includes transient MCP protocol 400 responses followed by successful negotiation and tools; no acceptance tool failed. SQL corroborates the actions and refresh; the owner's run record establishes actual Dot identity and no UI intervention.

**Security review**

Staging effective permissions: no role memberships or elevated role flags, no direct application table privileges, no schema CREATE, and only the reporting wrapper is executable among application SECURITY DEFINER functions. All nine MCP tables have RLS. The role has column-limited draft INSERT, cannot insert review/status columns, cannot UPDATE/DELETE/TRUNCATE drafts, cannot execute admin review, cannot read the organic allowlist, and can only INSERT audit rows. No user-defined MCP triggers exist.

The read tool accepts only fixed section/date/period parameters. Parameterized calls reach the fixed reporting wrapper. Explicit projections strip customer/recipient records, provider-native identities, payloads, restricted organic metrics and traffic paths. The captured report contains none of the forbidden fixture fields or sentinel values. Source contract definitions were inspected without executing reports in production: the eight required functions exist with expected signatures; user/recipient identities are used internally for counts, not returned by the MCP projections. This is aggregate-schema enforcement, not an anonymisation or small-cell suppression guarantee for arbitrary source labels.

Submission accepts the fixed rich-draft schema, resolves evidence against the same subject's saved report, and writes only draft/audit records. No marketing execution client, webhook, outbox or scheduling call exists in the MCP path. Admin acceptance updates review metadata only. Existing automated tests already cover scope isolation, invalid executable input, evidence validation and review no-execution behavior; they were not rerun.

Production preflight used Supabase's enforced read-only endpoint and confirmed transaction_read_only=on. Project `bbxhhjyvzwkddazcioqr`; PostgreSQL 17.6. No production MCP schema/runtime role exists yet. The eight source reporting contracts and auth.uid()/User identity dependencies exist.

**Blocking finding:** PUBLIC has USAGE on `public` and `net`; 19 privilege entries cover `net.http_request_queue`, `net._http_response` and their queue sequence. PUBLIC also has EXECUTE on 29 application SECURITY DEFINER functions, including customer-context functions. The candidate runtime would inherit these PUBLIC privileges even with NOINHERIT and no explicit memberships. The MCP application does not invoke these objects, but the database credential would not be confined as required. No customer functions, HTTP calls, network queues or production report data were executed/read to test exploitability.

Do not enable the runtime login or MCP. The Lead Developer must approve a narrowly scoped existing-privilege correction with preserved legitimate callers, or an approved alternative isolation arrangement. A REVOKE from eppt_mcp_runtime alone cannot subtract PUBLIC privileges. No blanket revokes or unrelated function changes are included. PostgREST exposure and post-migration effective permissions remain release gates; the metadata capture did not establish a future exposed-schema configuration.

**Git scope and verification**

Implementation commit: `09fdfad798c9e6988ec7b1a77e9d85420287b128`.
Branch: `release/marketing-director-34-35` in `/private/tmp/eppt-marketing-director-rc-20261213`, based on local Git `3488947`.
The second commit records acceptance, the failed production preflight and this release package. See distributed `release-manifest.json` for both full commit IDs and file hashes.

No push or original-workspace commit occurred. Unrelated dirty changes were excluded. The recommendations integration alone was placed on the clean base; one test helper's trailing blank line was removed. All production module/SQL hashes otherwise match the previously verified implementation. The 45 completed automated tests and their logs are retained. Only the clean-base TypeScript check was repeated because the dashboard integration was rebased; it passed without environment files. Current local Node is 25.8.2; the approved hosted Node 24 build remains required. The current deployed website revision has not been matched to this local base: apply these scoped commits to the approved current release base to avoid reverting other releases.

**Exact SQL for review**

`production-review.sql` contains the complete read-only predeployment gate, unchanged core proposal and unchanged workflow proposal, in order. It contains no credentials or LOGIN activation. The gate is known to fail on captured production privileges. Run SQL only after separate privilege remediation and release approval; use `psql -X -v ON_ERROR_STOP=1` with a private approved administrator connection.

1. `docs/sql/marketing-director-predeployment-gate.sql` — READ ONLY, must pass before migration and activation.
2. `docs/sql/marketing-director-core.proposed.sql` — once only, creates restricted NOLOGIN role and private schema.
3. `docs/sql/marketing-director-workflow.proposed.sql` — once only after core, narrows INSERT and adds snapshots/review/RLS.
4. `docs/sql/marketing-director-preflight.sql` — READ ONLY after migration; required contracts present, expected privileges only, no unexpected rows.
5. `docs/sql/marketing-director-maintenance.proposed.sql` — optional, separately approved retention maintenance; not a deployment requirement.

Never replay core after workflow. Stop for an existing unrelated role/schema. Use the approved administrator (expected function owner postgres); do not expose `mcp` through PostgREST. No production organic accounts are enabled by these files. Approve only explicit existing account UUIDs in a separate statement. Refresh PostgREST's schema cache through the existing approved process for the two new administrator RPCs if required.

Only after the gate and effective-role checks pass, set the new restricted-role password privately with `\password eppt_mcp_runtime`; then separately approve `ALTER ROLE eppt_mcp_runtime LOGIN CONNECTION LIMIT 8;`. Neither was executed. Keep EPPT_MCP_ENABLED=false until the approved activation deployment.

**Production configuration**

Store these in the existing Vercel protected Production environment; no secrets in Git, command arguments, NEXT_PUBLIC variables, logs or this document.

| Setting | Exact requirement |
|---|---|
| EPPT_MCP_ENABLED | false until approved activation; then true |
| EPPT_MCP_ORIGIN | https://www.elitepocketpt.com |
| EPPT_MCP_CLIENT_ID | eppt-marketing-production |
| EPPT_MCP_REDIRECT_URIS | JSON array with exactly the new production ChatGPT callback, no query or wildcard |
| EPPT_MCP_CLIENT_SECRET_HASH | SHA-256 hex of the exact separately generated random OAuth secret string, no added newline |
| EPPT_MCP_OWNER_SECRET_HASH | SHA-256 hex of a different independently generated owner-consent secret string |
| EPPT_MCP_DB_HOST | aws-1-ap-south-1.pooler.supabase.com — found in existing linked CLI metadata; reconfirm transaction-pooler endpoint at release |
| EPPT_MCP_DB_PORT | 6543 — transaction pooling required by runtime; cached CLI URL uses session port 5432, which must not be copied |
| EPPT_MCP_DB_NAME | postgres |
| EPPT_MCP_DB_USER | eppt_mcp_runtime.bbxhhjyvzwkddazcioqr |
| EPPT_MCP_DB_PASSWORD | New restricted-role password; not postgres/service_role credentials |
| EPPT_MCP_DB_CA | Trusted CA PEM from the existing project; TLS hostname/certificate verification remains enabled |
| VERCEL_ANALYTICS_TOKEN | Reuse existing approved analytics-read credential; no extra scopes |
| Existing dashboard configuration | NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY and existing SB_URL/SB_ANON_KEY fallbacks; reviews use the administrator's JWT |

Generate the two independent authorization secrets from at least 32 random bytes each and encode as base64url. ChatGPT receives the raw client secret privately; the owner retains the separate raw consent secret; the server receives only their hashes. No new service-role key, OpenAI API key or production tunnel key is required. Never reuse staging credentials. Missing analytics authorization remains unavailable coverage.

MCP URL/resource: `https://www.elitepocketpt.com/api/marketing-director/mcp` (proposed, not live).
Issuer: `https://www.elitepocketpt.com`.
Authorization: `https://www.elitepocketpt.com/api/marketing-director/oauth/authorize`.
Token: `https://www.elitepocketpt.com/api/marketing-director/oauth/token`.
Revocation: `https://www.elitepocketpt.com/api/marketing-director/oauth/revoke`.
Authorization metadata: `https://www.elitepocketpt.com/.well-known/oauth-authorization-server`.
Resource metadata: `https://www.elitepocketpt.com/.well-known/oauth-protected-resource/api/marketing-director/mcp`.
User-defined confidential client; authorization code + PKCE S256; client_secret_post; default scopes `marketing:read marketing:submit`; base scopes empty. Access tokens last five minutes; rotating refresh remains within a 30-day grant, after which owner authorization is required.

**Approval-dependent deployment procedure — do not run now**

1. Resolve the production privilege blocker with a separately reviewed correction; do not weaken the preflight to hide findings. Confirm legitimate callers still work after that approved correction. Obtain approval for the candidate SQL, credentials and existing-project deployment.
2. Import the Git bundle into the release repository and apply the two scoped commits to the approved current production base. Review the page integration when reconciling other Marketing work. Do not deploy the dirty source workspace or blindly replace newer production changes with local base 3488947.
3. Run the read-only gate. Apply core then workflow once as the approved administrator while the role stays NOLOGIN and MCP disabled. Run the post-migration effective-role preflight and explicitly verify no review permission, no unexpected table/column/function grants, no schema CREATE, RLS enabled, no execution triggers, and private schema unexposed. Approve any organic allowlist entries separately.
4. Configure the exact new production secrets/CA/callback and restricted role. Verify existing Vercel project `elite-pocket-pt-landing`, ID `prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA`, owner team `team_ruPT81i4pm2nDAsn37ocnRvT`, Node 24 and existing capacity. No new project/subscription. The application uses one pooler connection per warm instance and a 30-second request bound; verify the existing connection budget.
5. From the approved clean release checkout, using the owner's authenticated Vercel CLI, an explicitly approved staged production deployment is: `vercel deploy --project prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA --prod --skip-domain`. No CLI deployment was run here. Confirm the exact release tree, build, disabled endpoints and existing site behavior before domain promotion. Production-origin enforcement means the unique deployment hostname is not an alternate OAuth issuer. CLI --project selects the existing project; --skip-domain avoids automatic promotion. Reference: https://vercel.com/docs/cli/deploy .
6. After explicit activation approval, set EPPT_MCP_ENABLED=true in Production and create the approved activation deployment. Promote only its approved deployment URL through the existing Vercel Promote to Production operation. Record the deployed commit and URL; secrets must not be provided with CLI --env arguments.
7. Complete owner consent in the new production ChatGPT connector. Verify canonical HTTPS/discovery, trusted pooler TLS and no anonymous access; compare approved aggregate results to existing reporting definitions. Verify actual administrator visibility and all four review statuses, with Accepted preserving draft/no execution. Verify hosted unattended read/submission/retry and refresh, then revocation/reconnection. These hosted boundaries remain unverified by local staging. Owner renewal after 30 days remains a separate lifecycle acceptance item.
8. For an approved rollback, disable MCP and restore the prior reviewed website deployment, revoke the dedicated grant and disable runtime LOGIN as separately approved. Preserve draft/audit data and the additive schema; do not drop reporting objects.

New fixed subscriptions proposed: $0. Existing Vercel/Supabase usage limits and overages still apply; no plan change or purchase was made. Production does not depend on Mike's Mac. Account allowances, production CA/transaction-pooler connection, production OAuth callback, current deployed base, hosted administrator workflow and 30-day renewal remain dependencies.
