> Superseded for production activation by `GATEWAY-RELEASE.md` and the current `production-review.sql`. Historical direct-SQL credential and LOGIN instructions below must not be followed. Accepted staging evidence remains valid.

**Deliverables 3.4 and 3.5 — implementation prepared for release review**

Implemented in the existing website and the verified OAuth/MCP service. Production has not been queried, migrated or deployed. No subscription was purchased. Tasks 4 and 5 were not started. The original connectivity acceptance remains valid for the earlier tool schema; acceptance of the updated schema is still required.

The existing staging tunnel now runs the updated service against synthetic contract fixtures in `eppt_marketing_mcp_staging` on `127.0.0.1:55432`. Organic analytics staging data was not modified. Existing connectivity drafts and audit records were retained. The tunnel health check after restart reported healthy and ready on 13 December 2026 at 08:16 UTC.

**Implemented behavior**

`get_marketing_report` reads fixed, existing reporting contracts through a restricted SQL wrapper. A whitelist projects aggregate fields; unknown fields, recipient/customer records, provider payloads and restricted organic measurements are excluded. Existing decimal monetary strings, currencies, timestamps, nullable metrics and source periods are preserved. No currency conversion or replacement metric definitions are introduced. Unavailable or incompatible sources are reported explicitly, independently of other sources. Each returned aggregate report is saved for evidence validation.

`submit_marketing_recommendation` saves a durable review-only draft with a title, recommendation, evidence references, commercial rationale, proposed action, Low/Medium/High priority and success measurement. Evidence must resolve to an available scalar in the same owner's saved report from the last 30 days. The server saves the resolved value and the filtered source context. Retrying the same UUID and payload returns the same recommendation; changed content with that UUID conflicts. A previously saved retry remains valid after the report's evidence window expires.

The Marketing dashboard has a dedicated **Marketing Director Recommendations** section with creation dates in Dubai time, expandable supporting evidence, status filters and pagination. New, Reviewed, Accepted and Dismissed are review states. **Accepted changes only review metadata; the underlying record remains a draft.** There is no email, publication, scheduling, advertising, campaign mutation or execution integration. Administrator review uses the existing authentication guard, the user's JWT and a second database administrator check. Version checks prevent lost updates, and review retries use a stable request UUID.

The OAuth authorization-code/PKCE S256 flow, confidential-client authentication, exact resource/callback binding, separate `marketing:read` and `marketing:submit` scopes, five-minute access tokens, refresh rotation/replay revocation and 30-day grant expiry are retained. Successful reads, submissions, retries and reviews are audited. A failed audit write rolls back the associated snapshot, draft or review. Credentials and recommendation text are not written to audit records. SQL privileges and RLS prevent the MCP role from reviewing drafts or modifying/deleting drafts and audit rows.

**Existing contracts reused**

| Area | Existing contract | Preserved interpretation |
| --- | --- | --- |
| Commercial | `marketing_business_dashboard_v1`, `marketing_commercial_report_v1`, `marketing_historical_payments_v1` | Current eligible accounts; acquisition-attributed purchases separate from verified historical payments; currencies remain separate; refunds/archives retain their limitations. |
| Acquisition | Business snapshot, `marketing_acquisition_funnel_v1`, commercial acquisition status | Consented tracking cohort, acquisition start and attribution window; optional Dubai calendar bounds passed to the existing funnel. Current paying status is not historical conversion. |
| Newsletter | `marketing_newsletter_campaigns_v1` | Campaign aggregates only; accepted versus delivered, legacy sender acknowledgement, recorded open/click counts and original completion percentage. No recipient endpoint. |
| Webinars | `marketing_webinar_activity_v1` | Registrations, participants and completions remain separate; missing registration coverage stays null. |
| Consultations | `marketing_consultation_activity_v1` | Existing verified-email cohort and eligible app/paying overlaps; counts only, no clinical or customer records. |
| Website traffic | Existing Vercel traffic query, extracted unchanged to `trafficReport.ts` | Same website/project filter and completed 7/14/30 UTC-day windows; lifetime retains its own window and errors. MCP exposes totals and daily aggregates only. |
| Organic social | `marketing_organic_report_v1`, accounts/account modes | Explicit account permission table plus connected/enabled status; approved scalar metrics only; basis, units, measurement windows, freshness and stale/retained provenance retained. No content/detail payloads. |

Contract shapes were checked against the local backend sources: `ops/marketing_attribution/091_business_dashboard_performance.sql`, `065_commercial_archive_reporting.sql`, `080_acquisition_funnel.sql`, `082_reporting_exclusion_integration.sql`, and migrations `20261210100000_newsletter_campaign_summary_performance.sql`, `20261210114422_marketing_activity_reporting.sql`, `20261212120000_marketing_organic_metadata_reporting.sql`. These files were read, not changed. Deployed versions have not been checked against production.

**Test evidence**

All checks in [verification.json](verification.json) passed:

| Check | Result | Evidence |
| --- | --- | --- |
| OAuth, real loopback TLS, SDK, adapter and SQL workflow | 31/31 | [Log](oauth-adapter-workflow.log) |
| Dashboard/API behavior and existing traffic regression suite | 14/14 | [Log](dashboard-traffic.log) |
| Whole-project TypeScript | Exit 0 | [Log](typescript.log) |
| Focused lint | Exit 0 | [Log](lint.log) |
| Credential-free Next 16.4.6 production build and local HTTP | Pass; all new routes built; disabled MCP/OAuth returns 503; unsigned admin request returns 401 | [Log](hosted-build-http.log) |

Coverage includes independent scopes; revocation and refresh after access expiry; PKCE/callback/client/resource binding; concurrent duplicate submission; restart persistence; fabricated, foreign-owner, stale, null and restricted evidence; per-source failures; currency precision; administrator-only listing/review; every review status; stale-review conflicts; rollback on audit failure; runtime privilege denials; UI error/loading/empty states, pagination and request races. The hosted build uses actual new source files in a temporary application without `.env` files. The dashboard tests exercise components and API handlers with synthetic authentication; SQL review tests use the isolated PostgreSQL database. They are not a claim of a live browser/Supabase administrator session.

The SDK's `cross-spawn` dependency was updated within its compatible range after npm identified Windows command-injection advisories. The final production audit has no high/critical findings; three moderate findings remain in the pre-existing `resend → svix → uuid` dependency chain. Those unrelated packages were not upgraded. See [dependency-audit.json](dependency-audit.json).

**Hosting and operating cost**

Use the existing Vercel project `elite-pocket-pt-landing` (`prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA`) and existing Supabase database. The service runs as stateless Node route handlers, returns finite MCP JSON responses, and uses a private `mcp` schema through a restricted `eppt_mcp_runtime` role. No Mac or tunnel is needed for production. The endpoint is disabled unless `EPPT_MCP_ENABLED=true` and its separate configuration validates.

The proposed production MCP URL is **`https://www.elitepocketpt.com/api/marketing-director/mcp`**. This is a release target, **not a deployed or verified live endpoint**.

Use the existing Supabase shared transaction pooler on port 6543, username `eppt_mcp_runtime.<existing-project-ref>`, one application-side connection per warm instance, unnamed parameterized queries and certificate/hostname verification. Copy the actual pooler host and CA from the existing project; do not infer them or use its administrator password. Supabase recommends transaction pooling for serverless workloads and documents custom-role usernames and TLS verification. [Supabase connection guidance](https://supabase.com/docs/guides/database/connecting-to-postgres)

The MCP handler has a 30-second maximum duration; source queries have bounded timeouts. Reports are capped at 512 KiB, evidence snapshots at 512 KiB in application validation and 600,000 bytes of JSONB text in SQL. Five recommendations per page plus one look-ahead stay below the host response cap. [Vercel function limits](https://vercel.com/docs/functions/limitations)

**New fixed subscription cost proposed: $0.** Existing Vercel compute/requests/transfer and Supabase compute/storage/egress allowances still apply. Actual plan, remaining allowances and region were not inspected, so zero incremental billing is not guaranteed. As an illustration, 1,000 monthly requests at 0.2 seconds active CPU and five seconds of 2 GB memory each cost approximately **US$0.04 in function compute/invocations in iad1**, before credits, transfer, database usage, taxes or other website traffic. This uses US$0.128/CPU-hour, US$0.0106/GB-hour and US$0.60/million invocations; it is not a measured workload or account quote. [Vercel pricing](https://vercel.com/docs/functions/usage-and-pricing)

At one maximum-size report and recommendation daily, a rolling 31-day report window is about 15.5 MiB raw report JSON; retained recommendations add up to about 17.7 MiB raw evidence monthly, before payloads, indexes, audit, WAL and backups. Typical fixture records are much smaller. The server makes no model API calls. Dot/ChatGPT usage remains subject to the owner's existing plan. No automatic paid upgrade or new provider is configured.

**SQL prepared, not run in production**

Apply only after the Lead Developer approves the SQL and release:

1. [`docs/sql/marketing-director-core.proposed.sql`](../../docs/sql/marketing-director-core.proposed.sql): private OAuth/draft/audit schema and restricted role, initially NOLOGIN.
2. [`docs/sql/marketing-director-workflow.proposed.sql`](../../docs/sql/marketing-director-workflow.proposed.sql): aggregate snapshots, explicit organic account permissions, rich draft/review fields and constraints, reporting wrapper, administrator list/review functions, grants and RLS. No existing reporting function/table is replaced.
3. [`docs/sql/marketing-director-preflight.sql`](../../docs/sql/marketing-director-preflight.sql): read-only contract/privilege checks before enabling access. PUBLIC privileges still apply to NOINHERIT roles; stop for unexpected access or security-definer functions and obtain approval for a narrow correction. Do not blanket-revoke production privileges.
4. [`docs/sql/marketing-director-maintenance.proposed.sql`](../../docs/sql/marketing-director-maintenance.proposed.sql): optional approved maintenance of expired OAuth state, old rate-limit buckets and snapshots. Recommendations, embedded evidence and audit are retained. Refresh replay evidence remains until the grant expires.

The core and workflow proposals were applied only in `eppt_marketing_mcp_staging` with synthetic contract functions and synthetic administrator/member identities. The fixture preparation script refuses a different database/cluster. **Never run `prepare-contract-staging.mjs` against production, copy fixture SQL into production, or replay the core proposal after the workflow proposal**: the workflow narrows column INSERT permissions granted by the core. Treat these as ordered, once-only migrations. Stop if an unrelated `mcp` schema or role already exists.

**Production configuration**

| Setting | Required value |
| --- | --- |
| `EPPT_MCP_ENABLED` | `false` until release checks and approval; then `true` in the approved deployment only |
| `EPPT_MCP_ORIGIN` | `https://www.elitepocketpt.com` exactly, with no trailing slash |
| `EPPT_MCP_CLIENT_ID` | New dedicated identifier, e.g. `eppt-marketing-production` |
| `EPPT_MCP_REDIRECT_URIS` | JSON array containing the exact callback shown by the new ChatGPT server form; no wildcard or query string |
| `EPPT_MCP_OWNER_SECRET_HASH` | SHA-256 hex of a new, independent random 32-byte owner authorization secret |
| `EPPT_MCP_CLIENT_SECRET_HASH` | SHA-256 hex of a different new random 32-byte OAuth client secret |
| `EPPT_MCP_DB_HOST`, `EPPT_MCP_DB_PORT` | Actual existing shared-pooler host ending `.pooler.supabase.com`; `6543` |
| `EPPT_MCP_DB_NAME`, `EPPT_MCP_DB_USER` | `postgres`; `eppt_mcp_runtime.<existing-project-ref>` |
| `EPPT_MCP_DB_PASSWORD`, `EPPT_MCP_DB_CA` | New restricted-role password and verified server CA PEM, supplied privately |
| `VERCEL_ANALYTICS_TOKEN` | Existing analytics-read credential; no permission expansion. Missing/unsupported coverage remains unavailable. |
| Existing Supabase URL/anon configuration | Reused by the administrator dashboard; reviews retain the signed-in user's JWT. No service-role key is used by the new review API. |

Store secrets only in the existing protected environment/credential store. Generate strong new production secrets; do not reuse staging credentials, publish them, put passwords in command arguments, or commit environment files. Give ChatGPT the actual client secret privately, and the owner the separate authorization secret. The application stores only their hashes. The new DB role can be enabled with `ALTER ROLE eppt_mcp_runtime LOGIN CONNECTION LIMIT 8` and its password set using an approved secure interactive administrator session. This statement also requires production SQL approval; it has not been executed.

OAuth issuer: `https://www.elitepocketpt.com`. Authorization endpoint: `/api/marketing-director/oauth/authorize`; token endpoint: `/api/marketing-director/oauth/token`; revocation endpoint: `/api/marketing-director/oauth/revoke`. Authorization-server metadata: `/.well-known/oauth-authorization-server`; protected-resource metadata: `/.well-known/oauth-protected-resource/api/marketing-director/mcp`. Use a user-defined confidential OAuth client, `client_secret_post`, authorization code with PKCE S256, and default scopes **`marketing:read marketing:submit`**. Leave base scopes empty. Do not request additional scopes.

**Remaining dependencies and release sequence**

1. Run the prepared updated-schema Dot acceptance in [DOT-ACCEPTANCE.md](DOT-ACCEPTANCE.md). Its new unattended result is not yet available. The earlier accepted synthetic-7d-v1/draft `d761a0af-ccfb-450e-9426-eb929cfec285` run is preserved as historical evidence.
2. Obtain approval for the named SQL files and the existing-project deployment. Confirm the actual deployed contract versions, canonical domain, database region/pooler/CA, available connection budget, host plan and Node runtime. Target Node 24 LTS; current local checks used Node 25.8.2. Confirm the existing analytics token's permitted scope and list only explicitly permitted organic account UUIDs. The proposal permits **no production organic accounts by default**.
3. Prepare a clean release checkout. The workspace had unrelated changes before this task. Use [changed-files.json](changed-files.json) and [implementation.patch](implementation.patch); review the four-line dashboard-page integration separately from its pre-existing changes. Do not deploy the entire dirty workspace or copy `.local`, staging fixtures, logs or credentials. `.vercelignore` excludes `staging` and `**/.local`.
4. Apply the core then workflow SQL as the approved database administrator (expected owner `postgres`) while the runtime role remains NOLOGIN and MCP remains disabled. Keep existing reporting functions untouched. Run the read-only preflight; verify all contract dependencies and restricted privileges. Load only separately approved organic account UUIDs. Keep `mcp` outside PostgREST's exposed schemas. Reload the PostgREST schema cache through the existing approved procedure if needed for the two new public administrator RPCs.
5. Set the restricted role password privately, enable its login after privilege review, configure the production environment, and deploy only the reviewed release to the existing Vercel project. No deployment command was run here. Confirm approved Node 24 build/runtime behavior and hosting timeouts, SSL, metadata discovery and canonical-origin behavior. A permitted hosted acceptance deployment is still required; local compilation does not prove Vercel/pooler connectivity.
6. Create the production ChatGPT connection with the exact callback/client/default scopes above. Mike completes owner consent once. Verify aggregate results against the existing dashboard, source freshness/currencies, missing-source behavior, actual admin visibility and all four review states. Confirm Accepted produces no activity. Run actual unattended Dot read/submission/retry after access-token expiry, and correlate its run with server audit/database records. Test revocation and reconnection before sign-off.
7. Establish ownership of secret rotation, monitoring and approved maintenance. Access tokens refresh without interaction only within the 30-day grant. A new owner authorization is required after grant expiry. Production credential rotation, grant renewal and hosted unattended execution remain unverified. Use the existing logging/monitoring and backup arrangements; monitor unavailable report sources, failed refreshes, function usage and DB storage. Schedule no additional service or Task 4/5 work as part of this release.

For an approved rollback, disable MCP and redeploy the prior reviewed website revision, revoke the dedicated client's grants through the OAuth revocation endpoint or a separately approved parameterized administrator statement, and set its DB role NOLOGIN if needed. Preserve the additive schema, drafts and audit; do not drop or rewrite reporting infrastructure. The existing Mac tunnel remains staging only and must not be treated as production hosting.
