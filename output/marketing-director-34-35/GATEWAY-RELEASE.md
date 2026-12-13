**D3.4/3.5 isolated MCP gateway — implementation candidate, activation not authorized**

Implementation commit: `93e0641f56bbc05000f2b2bb7e6c457bad8b8330`. The evidence/package commit is recorded in `gateway-release-manifest.json`.

This candidate resolves the direct-SQL integration permission blocker by moving all privileged work into the existing trusted EPPT website backend. The new MCP deployment receives only a dedicated gateway key and opaque caller OAuth access tokens. It has no PostgreSQL, Supabase, owner-consent, OAuth client-secret, analytics or marketing-provider credential. Existing shared database permissions and reporting contracts are unchanged. The existing backend remains privileged/trusted; unrelated PUBLIC/coaching permission findings in `production-preflight.json` are not repaired or certified by this release.

The implementation is based on accepted commits `09fdfad798c9e6988ec7b1a77e9d85420287b128` and `7b68ab98b4af555d25145a396ab3511b25ccfdf7` (see the Git manifest for authoritative hashes). It changes only the gateway, transport, OAuth storage adapter, proposed MCP SQL, local fixture separation and associated verification/release files. The website's build scripts, deployment project, dashboard, marketing reports and other developers' work are unchanged. No remote push, Vercel project creation, DNS change, production SQL or deployment occurred.

**Runtime boundaries**

- Isolated resource: `https://mcp.elitepocketpt.com/mcp` — proposed; not deployed or DNS-configured.
- Protected-resource metadata: `https://mcp.elitepocketpt.com/.well-known/oauth-protected-resource/mcp`.
- Issuer metadata: `https://www.elitepocketpt.com/.well-known/oauth-authorization-server`.
- Authorization: `https://www.elitepocketpt.com/api/marketing-director/oauth/authorize`.
- Token exchange: `https://www.elitepocketpt.com/api/marketing-director/oauth/token`.
- Revocation: `https://www.elitepocketpt.com/api/marketing-director/oauth/revoke`.
- Internal gateway: `POST https://www.elitepocketpt.com/api/internal/marketing-director`.

The gateway accepts exactly `authenticate`, `get_marketing_report`, `submit_marketing_recommendation`. Both the gateway credential and OAuth bearer are required; the backend derives grant identity and scope from durable records, not transport assertions. It independently checks client, audience, expiry, revocation, limits and strict input schemas. The reporting adapter filters raw contracts before any response leaves the trusted backend. Organic accounts remain denied unless explicitly permitted; restricted/expired/disconnected accounts and restricted fields are excluded. Report snapshots are saved only after a final live authorization check.

Submission uses one atomic RPC with a grant lock, same-subject/idempotency-key advisory lock, unique constraint, canonical payload hash plus JSON equality, evidence resolution and audit insertion. The same retry returns the same draft, including after source evidence ages out. Conflicting content is rejected. Audit failure rolls back the draft. Token exchange/refresh and replay revocation also remain atomic; expected denial returns commit their required revocation/audit records. Review remains the existing administrator-JWT workflow; service-role and gateway calls cannot invoke review. `Accepted` leaves physical status `draft`; there are no action triggers, outboxes or execution tools.

**Exact proposed SQL**

`production-review.sql` is the complete replacement review bundle: core, workflow and gateway SQL in one transaction. It supersedes the old direct-SQL production bundle. Do not execute historical SQL from the prior commit.

1. `docs/sql/marketing-director-predeployment-gate.sql`: read-only fresh-install/dependency gate; requires separate production access approval.
2. `docs/sql/marketing-director-core.proposed.sql`: new private namespace and OAuth/draft/audit/limit tables; no new LOGIN.
3. `docs/sql/marketing-director-workflow.proposed.sql`: existing proposed recommendation fields/admin functions, private report snapshots and approved-report wrapper; runtime SQL grants removed.
4. `docs/sql/marketing-director-gateway.proposed.sql`: ten service-only atomic RPCs and five private helpers. Exact signatures and complete bodies are supplied.
5. `docs/sql/marketing-director-preflight.sql`: read-only post-install checks for the new API boundary, not general database remediation.

All ACL changes target newly created MCP objects only. The bundle fails if the namespace/functions already exist instead of modifying an unknown installation. It creates no PostgreSQL role, role membership, global default ACL, PostgREST hook or exposed schema. No organic account is permitted by default. Any production organic allowlist entries need separate explicit account/provider approval. Existing approved-operator maintenance SQL remains available; no maintenance job was scheduled.

**Credential configuration — never put values in Git, CLI arguments or release evidence**

| Location | Exact setting | Required value/source |
|---|---|---|
| MCP project | `EPPT_MCP_ENABLED` | `false` until separate activation approval |
| MCP project | `EPPT_MCP_RESOURCE` | `https://mcp.elitepocketpt.com/mcp` |
| MCP project | `EPPT_MCP_AUTHORIZATION_SERVER` | `https://www.elitepocketpt.com` |
| MCP project | `EPPT_MCP_GATEWAY_URL` | `https://www.elitepocketpt.com/api/internal/marketing-director` |
| MCP project | `EPPT_MCP_GATEWAY_KEY` | New independent 32-random-byte base64url secret, 43 characters |
| Existing website | `EPPT_MCP_ENABLED` | `false` until separate activation approval |
| Existing website | `EPPT_MCP_ORIGIN` | `https://www.elitepocketpt.com` |
| Existing website | `EPPT_MCP_RESOURCE` | `https://mcp.elitepocketpt.com/mcp` |
| Existing website | `EPPT_MCP_CLIENT_ID` | `eppt-marketing-production` |
| Existing website | `EPPT_MCP_REDIRECT_URIS` | JSON array containing exactly the separately registered production ChatGPT callback; no wildcard/query; do not assume the staging callback |
| Existing website | `EPPT_MCP_GATEWAY_KEY_HASH` | SHA-256 lowercase hex of the exact gateway secret string, no added newline |
| Existing website | `EPPT_MCP_CLIENT_SECRET_HASH` | SHA-256 lowercase hex of an independent production OAuth client secret |
| Existing website | `EPPT_MCP_OWNER_SECRET_HASH` | SHA-256 lowercase hex of an independent owner-consent secret |
| Existing website | `SB_URL` or `NEXT_PUBLIC_SUPABASE_URL` | Existing `https://bbxhhjyvzwkddazcioqr.supabase.co`; runtime pins this project |
| Existing website | `SB_SERVICE_ROLE_KEY` or `SUPABASE_SERVICE_ROLE_KEY` | Existing approved backend-only credential; never copy to the MCP project |
| Existing website | `VERCEL_ANALYTICS_TOKEN` | Existing approved website traffic reader credential; absent credential makes traffic unavailable |
| ChatGPT production connection | OAuth client ID/secret | Client ID above and independently generated secret matching the backend hash |
| ChatGPT production connection | Default scopes | `marketing:read marketing:submit`; leave base scopes empty |
| ChatGPT production connection | Token authentication | `client_secret_post`; PKCE S256 and the advertised authorization-code/refresh flow |
| Owner | Owner-consent secret | Retain privately for interactive grant approval; never give it to the MCP project |

The three secrets must differ. Do not configure any `EPPT_MCP_DB_*` variables. Do not link team-wide Supabase, database, analytics, ads, email or provider environment variables to the isolated project. Build/runtime guards reject known broad credential settings; deployment review must additionally inspect the project's actual environment and linked integrations. Feature flags fail closed. Access tokens last at most five minutes; grants last 30 days; rotating refresh tokens cannot extend grant expiry. Revocation blocks access immediately through the backend's live check. Gateway-key rotation and OAuth-grant revocation are independent.

**Verification completed**

- 16 targeted gateway/security/transport tests passed against a disposable `eppt_mcp_gateway_test_<pid>` database on the existing `127.0.0.1:55432` cluster. The harness verifies its data directory before creation and removes only its own disposable database. It does not mutate accepted staging records or organic analytics data.
- 3 targeted runtime/feature-flag/configuration tests passed. No live network requests in these tests.
- Real PostgreSQL tests exercised the exact proposed functions with `SET LOCAL ROLE service_role`, transaction-per-operation behavior, concurrent cross-grant duplicates, report/source restrictions, denial/audit paths, code/refresh replay and revocation, audit rollback, new object ACLs and advisory admin acceptance. Existing shared-permission sentinels were unchanged.
- The real MCP SDK transport called the real gateway and SQL adapter in the local harness. Only two tools were listed; synthetic aggregate read, draft creation and identical retry succeeded. Invalid gateway keys, wrong scopes/audiences/clients, revoked/expired access, arbitrary SQL/RPC/review fields, oversized bodies, redirect attempts and upstream error leakage were rejected.
- Clean accepted-base TypeScript compilation passed. The isolated package's dependency/import/environment build guard passed; its lockfile contains no PostgreSQL/Supabase/provider SDK. Existing dependency resolutions were reused and pruned, without adding/upgrading unrelated packages.
- Logs: `gateway-security.log`, `gateway-runtime.log`, `gateway-typecheck.log`, `gateway-package-build.log`.

Local test Node was v25.8.2; the isolated deployment specifies Node 24.x. A Node-24 hosting build and real HTTP/PostgREST routing remain activation checks. The local harness models the RPC HTTP boundary with actual PostgreSQL transactions; it is not evidence of a deployed PostgREST/Vercel round trip. No completed unrelated suite, original 45-test suite or connectivity investigation was rerun.

The accepted actual Dot run (report `f651c003-d484-46d7-830f-7beeb35fd1a9`, draft `c67016db-4770-4b44-bd85-638bf4898352`) remains the baseline for the earlier staging architecture. It is not represented as acceptance of this newly isolated hosting arrangement.

**Activation requirements — all pending separate approval**

1. Review the new commits, complete SQL, checksums, scope and trust boundary. Confirm the existing backend server credential and reporting contract ownership are approved. Confirm existing Vercel project capacity/usage allowances; stop for review rather than upgrade or purchase.
2. Approve one isolated Vercel project under the existing team. Project root: `services/marketing-director-mcp`; framework: Other; Node 24.x; install/build settings from its `vercel.json`. Keep source files outside the root excluded. No linked database/marketplace integration or broad team secrets. Preserve the website's existing project/root/build/promote workflow; do not relink its `.vercel` configuration.
3. Approve production SQL separately. Run the read-only predeployment gate, apply the reviewed `production-review.sql` once as the existing migration administrator with stop-on-error, then run the read-only post-install preflight. Keep both feature flags disabled. Validate the private schema is not exposed by PostgREST; only the new explicitly granted RPCs should be reachable. Do not change shared ACLs or global API settings to make a failing check pass.
4. Provision the independent secrets privately and register the exact production ChatGPT callback. Approve DNS and attach `mcp.elitepocketpt.com` only to the isolated project. DNS target must come from the newly approved Vercel project; none is invented here.
5. Approve deployment separately. Deploy the existing website through its normal workflow and the isolated service through its own project, initially disabled. Verify Node-24 build, source/dependency boundary, project environment, absence of broad credentials in the isolated artifact, routing, metadata and no request-body/auth-header logging. Do not import production secrets into a preview/test environment.
6. With explicit activation approval, enable the trusted backend then the isolated transport. Complete owner OAuth consent. Verify a valid aggregate request, an insufficient-scope denial, one advisory submission and identical retry through the actual hosted path. Observe the exact stored report/draft and audits using approved read-only evidence access.
7. Run one actual Marketing Director Dot unattended check on the new resource, then separately verify administrator dashboard visibility. Keep existing review-only permissions. Do not treat browser/manual or local harness results as unattended acceptance. Record any prompts as a failure of unattended acceptance. OAuth refresh/revocation and 30-day reauthorization remain operational duties; any live revocation test must be scoped to a disposable production-test grant.

Prepared Dot instruction after approved activation: "Use only EPPT Marketing Director API. Retrieve the permitted aggregate report. Create one clearly labelled release-verification advisory recommendation with supporting evidence from that report, a commercial rationale, proposed action, priority and success measurement. Generate one UUID idempotency key, submit it, then repeat the exact submission with the same key. Do not accept, publish, send, schedule, change spend or call another integration. Return the report ID, recommendation ID from each call, UTC timestamps and whether any owner/browser/sign-in/approval interaction was needed. Stop after this check."

Operator evidence must show one draft row for the subject/key, one `created` plus `replayed` audit, physical `draft` status, no execution, actual Dot timestamps and the administrator review screen. Release-verification data is advisory and must not become a campaign.

Rollback: disable the isolated transport and gateway feature flags using the approved deployment workflow; revoke the affected OAuth grant or rotate the gateway credential if needed. Retain drafts/evidence/audit. Do not drop shared objects, blanket-revoke permissions or fall back to the direct-SQL MCP design.

No additional subscription is proposed. Fixed subscription cost increment is zero only if existing Vercel/team capacity allows this project; compute, bandwidth, analytics/API and database usage consume existing allowances and may create existing-plan overages. No exact marginal usage bill is claimed before observing approved hosting. The Mac is not a production dependency.
