**Deliverables 3.4/3.5 — isolation decision for approval**

Recommendation: replace the proposed direct PostgreSQL connection from the MCP runtime with a fixed-operation HTTPS API in the existing trusted EPPT website backend. Put the small public MCP transport in a separate Vercel project/environment under the existing team. Keep OAuth authorization/token/revocation and all privileged storage/reporting work in the existing backend. No existing shared database grants need changing for this design.

This is a proposal, not an implemented fix. No production SQL, permission changes, deployments or tests were performed for this assessment. The accepted commits and unattended staging evidence remain unchanged. The previous release candidate must not be deployed unchanged.

**Security boundary and limitation**

The MCP transport receives only a revocable gateway credential and forwards the caller's opaque OAuth access token. It receives no database password, Supabase secret/service-role key, JWT signing key, owner-consent secret, analytics key or marketing execution credential. The existing backend independently authenticates both credentials and enforces the read/submission scope on every operation. The gateway credential alone cannot obtain a report, create a draft, mint an OAuth grant or review/accept a recommendation.

This confines the MCP principal to aggregate reads and draft creation without introducing a new broadly privileged database login. It relies on the existing EPPT backend as the trusted data-access boundary. It does not make the backend's existing service-role credential least-privileged, protect against compromise of that trusted backend, or certify unrelated publicly reachable coaching APIs. Those existing infrastructure issues remain with their owners. If the requirement is instead that every backend credential itself have strictly restricted SQL privileges, this alternative does not meet that stronger requirement; a separate database/security boundary or shared-permission correction would then be required.

The source already uses SB_SERVICE_ROLE_KEY/SUPABASE_SERVICE_ROLE_KEY in the website backend. Confirm its approved hosted configuration before implementation/release; never copy it to the MCP project. Supabase service-role keys are elevated, not scoped integration tokens.

**Smallest alternatives**

| Alternative | Shared permission changes | Assessment |
|---|---|---|
| Existing direct SQL role plus private schema, NOINHERIT, RLS, restricted search_path or revoking only that role | None | Insufficient: PUBLIC privileges still apply; search_path is not an authorization boundary and SECURITY DEFINER functions can cross RLS boundaries. |
| MCP calls Supabase directly with a service-role key, or remains in a process containing the website's shared secrets | None | Insufficient credential isolation; it retains broad database capabilities. A custom JWT alone also does not subtract PUBLIC privileges. |
| Separate small MCP deployment calls fixed operations in the existing trusted backend | None on existing objects | Recommended. Reuses the database, reporting contracts, dashboard, OAuth behavior and existing subscriptions. Requires a bounded HTTP/storage adapter and independent project secrets. |
| Separate dedicated data store containing aggregate snapshots and drafts, with a trusted publisher/admin bridge | Potentially none | Stronger data-store separation, but requires provisioned durable capacity, copying/refreshing aggregates, freshness handling and a dashboard bridge. Not the smallest change; existing suitable managed capacity has not been established. No new database/project/subscription is proposed now. |
| Retain direct SQL and remove the inherited PUBLIC privileges | Yes | Keeps more application code, but touches shared HTTP objects and unrelated definer functions. Caller/dependency analysis and shared regression work would be required. Avoid this route for 3.4/3.5. |

**Approved implementation would require the following exact boundaries**

1. One new isolated Vercel project, proposed name `eppt-marketing-mcp`, in the existing team. Its deployment root contains only MCP transport, tool schemas and the gateway client. Do not link team-wide production secrets or marketplace database integrations. Confirm existing project/usage allowances; stop rather than purchase or upgrade. Proposed resource URL: `https://mcp.elitepocketpt.com/mcp`, using an existing-domain subdomain subject to DNS/hosting approval. This URL has not been created or checked for configuration.
2. Keep the OAuth issuer `https://www.elitepocketpt.com`, with the existing proposed `/api/marketing-director/oauth/authorize`, `/oauth/token`, `/oauth/revoke` paths and authorization metadata. Owner consent and client-secret exchange go directly to this trusted backend, not through the MCP transport. Advertise this issuer from the MCP project's protected-resource metadata. Make the expected resource an explicit server configuration value, exactly `https://mcp.elitepocketpt.com/mcp`; never derive it from forwarded Host headers or accept arbitrary audiences. Existing production client ID remains `eppt-marketing-production`; use its exact approved ChatGPT callback. Staging issuer/resource remain unchanged.
3. Add exactly one backend route, proposed `POST /api/internal/marketing-director`, with a strict operation enum: `authenticate`, `get_marketing_report`, `submit_marketing_recommendation`. Authenticate is for MCP initialization/listing and returns only minimum authorization state. The two data operations retain their current input/output contracts. No SQL, RPC name, table, schema, URL, HTTP method, actor identity, granted scope or review status is accepted as a caller-selected execution target.
4. Require a dedicated random gateway key (at least 32 random bytes, base64url), over HTTPS in `X-EPPT-MCP-Gateway-Key`, plus the original OAuth bearer token in Authorization. Store only the gateway-key SHA-256 hash in the trusted backend and compare in constant time. Redact both headers from logs. Pin the gateway origin and path, reject redirects, validate content type/body limits, and keep bounded timeouts/rate limits. Neither the gateway key nor a frontend assertion substitutes for OAuth validation. The trusted backend derives subject/client/scopes/resource from its own durable records.
5. Keep aggregate projection and evidence resolution in the trusted backend before any data returns to the MCP project. Continue using the eight existing reporting functions unchanged and the existing traffic reader. Preserve per-source periods, currencies, nulls, freshness and restrictions. Keep the organic allowlist checks at the backend/database boundary. No customer/detail/export endpoint, provider payload or general Supabase proxy is added.
6. Replace production raw-SQL pool calls with bounded internal storage commands implemented as service-role-only RPCs in the existing database. Preserve the nine proposed private tables: `mcp.consent`, `grants`, `codes`, `tokens`, `drafts`, `audit`, `limits`, `report_snapshots`, `organic_permissions`. Keep `mcp` outside PostgREST's exposed schemas and deny direct access by PUBLIC/anon/authenticated. Create no `eppt_mcp_runtime` production LOGIN, database password, pooler connection or JWT impersonation role. Do not add memberships to authenticator or alter global PostgREST hooks/settings.

**Atomic database command requirements**

Proposed names below are new objects, not changes to existing coaching/reporting functions. Their exact typed SQL signatures and bodies must be returned for approval before any production execution.

| Proposed service-only RPC | Required atomic operation |
|---|---|
| `public.marketing_director_consent_begin_internal_v1` | Consent rate limit, nonce/request persistence and audit. |
| `public.marketing_director_consent_finish_internal_v1` | Consume nonce once; after backend owner/CSRF checks, create grant and single-use PKCE code with audit, or record denial. |
| `public.marketing_director_code_exchange_internal_v1` | Lock code/grant, verify exact callback/resource/client/PKCE and expiry, consume code, issue hashed token records and audit; replay revokes the grant. |
| `public.marketing_director_refresh_internal_v1` | Lock token/grant, validate scope/expiry, rotate refresh and access records, revoke on reuse, and audit. |
| `public.marketing_director_revoke_internal_v1` | Revoke the matching client's grant and audit. |
| `public.marketing_director_authenticate_internal_v1` | Check opaque-token hash, grant, resource, client, expiry, required scope and rate limit; derive identity server-side. |
| `public.marketing_director_report_source_internal_v1` | Fixed dispatch to the same approved reporting contracts, including organic allowlist enforcement. No arbitrary function/SQL dispatch. |
| `public.marketing_director_report_commit_internal_v1` | Recheck the live read grant after source retrieval, save only the validated aggregate snapshot, and audit in one transaction. |
| `public.marketing_director_submit_internal_v1` | Recheck the live submission grant, validate same-owner saved evidence, lock/enforce the existing subject+idempotency key, compare payload hash, save draft+resolved evidence or return the identical draft, and audit atomically. |
| `public.marketing_director_audit_internal_v1` | Bounded protocol/denial audit and associated request-rate accounting; no arbitrary table writes or audit modification/deletion. |

Use static, schema-qualified SQL with a fixed safe search_path. Grant EXECUTE only to the existing trusted backend service role (and object owner), revoking default PUBLIC/anon/authenticated privileges on these NEW functions in the same creation transaction. Do not change existing functions' ACLs or default privileges globally. Do not create a generic SQL/batch proxy to avoid refactoring storage.

Each logical transaction must fit inside one RPC. Independent HTTP calls cannot preserve the current row-lock/transaction semantics. Audit failure must still roll back the associated successful mutation. Expected denial/replay outcomes must preserve the required audit/revocation record rather than accidentally rolling it back with an exception. Keep five-minute access tokens, rotating refresh, 30-day grants, PKCE S256, exact callback/resource binding and separate marketing:read/marketing:submit scopes.

Keep the existing proposed administrator list/review functions and dashboard path separate, authenticated with the real administrator JWT and auth.uid()/admin-role checks. Do not grant the gateway access to review, Accepted, publishing, scheduling, email, advertisements or provider writes. Physical draft status remains draft for all four review states. No execution trigger, queue consumer, webhook or background job is introduced.

**Credential placement**

| Component | Configuration/secrets allowed |
|---|---|
| Isolated MCP project | `EPPT_MCP_ENABLED`, `EPPT_MCP_RESOURCE`, `EPPT_MCP_AUTHORIZATION_SERVER`, fixed `EPPT_MCP_GATEWAY_URL`, raw `EPPT_MCP_GATEWAY_KEY`. No database/API/provider credentials. |
| Existing trusted website backend | Existing approved Supabase server credential and analytics credential; `EPPT_MCP_ENABLED`, `EPPT_MCP_ORIGIN`, `EPPT_MCP_RESOURCE`, `EPPT_MCP_CLIENT_ID`, `EPPT_MCP_REDIRECT_URIS`, `EPPT_MCP_OWNER_SECRET_HASH`, `EPPT_MCP_CLIENT_SECRET_HASH`; new `EPPT_MCP_GATEWAY_KEY_HASH`. Gateway/OAuth remain disabled until explicit activation approval. |
| ChatGPT | Production OAuth client ID/secret and the two scopes; no gateway or Supabase credential. |
| Owner | Separate owner-consent secret. |

Remove all production `EPPT_MCP_DB_*` requirements from this architecture. Use the same existing Supabase project and durable private schema. No new signing key capable of minting arbitrary Supabase roles is distributed. Gateway rotation revokes the integration's backend entry credential; OAuth grant revocation independently blocks the associated bearer tokens.

Proposed fixed values: `EPPT_MCP_ORIGIN` and `EPPT_MCP_AUTHORIZATION_SERVER` are `https://www.elitepocketpt.com`; `EPPT_MCP_RESOURCE` is `https://mcp.elitepocketpt.com/mcp`; `EPPT_MCP_GATEWAY_URL` is `https://www.elitepocketpt.com/api/internal/marketing-director`; `EPPT_MCP_CLIENT_ID` is `eppt-marketing-production`. `EPPT_MCP_REDIRECT_URIS` is a JSON array containing exactly the separately registered production ChatGPT callback, without wildcard matching. Do not reuse the staging callback by assumption. All three secret hashes are SHA-256 hex of their respective independently generated secret strings, without an added newline. Each project's `EPPT_MCP_ENABLED` starts as `false`.

**Implementation scope and release artifacts**

- Add `services/marketing-director-mcp/` for the isolated transport/build configuration; reuse the exact tool schemas and response format.
- Add `src/app/api/internal/marketing-director/route.ts` and a backend-only gateway authorization helper.
- Refactor the direct database operations in `src/lib/marketing-director/mcp.mjs` into explicit store operations; add `src/lib/marketing-director/rpc-store.mjs`. Preserve a local SQL adapter for the existing synthetic staging setup as needed; do not silently redirect it to production.
- Update `src/lib/marketing-director/runtime.mjs` and OAuth/resource metadata configuration to separate issuer, public resource and trusted backend. Replace production `databaseContracts` with a fixed RPC adapter; preserve projections and evidence semantics.
- Revise only the proposed 3.4/3.5 SQL, deployment manifest and credential instructions. Existing shared reporting SQL, coaching functions, net objects and callers remain unchanged. Admin component/review behavior remains unchanged.
- Replace the direct-SQL-role release criterion with evidence for the approved API boundary. Retain the previous PUBLIC-grant finding as unresolved existing infrastructure evidence; do not label it repaired or make the old direct-SQL candidate pass by weakening its checks.

**Verification after implementation approval**

Do not rerun the completed connectivity investigation or unchanged 45-test suite. Verify only changed boundaries: isolated project contains no broad credentials; invalid gateway key and invalid/revoked/wrong-scope OAuth fail independently; arbitrary operation/RPC/URL/review fields are rejected; source redaction remains at the backend; the new atomic RPCs retain refresh-replay revocation, concurrent idempotency and rollback-on-audit-failure. Follow with one actual Dot confirmation of the changed hosted transport and administrator visibility when a deployment is separately approved. Prior unattended staging acceptance remains valid evidence for the original architecture, not proof of an unimplemented gateway.

**Shared-permission corrections are not required by the recommendation**

No existing `net` or coaching objects are proposed for change. The previous captured metadata lists exact inherited objects/signatures in `production-preflight.json`; it does not establish all live callers. Therefore no caller-preservation claim, revocation SQL or coaching remediation is being proposed. If the Lead Developer instead requires the direct-SQL design, a separate scoped decision would first need owner-confirmed callers, grants/role memberships, static function/trigger dependencies, dynamic SQL and external jobs before any correction could safely be specified. PostgreSQL dependency catalogs alone cannot prove that caller inventory complete.

Approval requested is for this architecture and bounded implementation only: one isolated MCP deployment project on the existing Vercel account, a fixed-operation gateway in the existing backend, and new MCP-only RPC/storage changes. Production SQL, project creation, DNS changes and deployment require their own subsequent approval. No additional subscriptions or general database remediation are included.

**References checked**

- PostgreSQL 17 PUBLIC privileges: https://www.postgresql.org/docs/17/ddl-priv.html
- Supabase elevated server/API keys: https://supabase.com/docs/guides/getting-started/api-keys
- PostgREST transaction-per-request behavior: https://docs.postgrest.org/en/stable/references/transactions.html
- Vercel project and linked-team environment-variable boundaries: https://vercel.com/docs/environment-variables
