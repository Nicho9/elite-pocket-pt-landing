# VIP personal coaching — Stage 2

Local implementation only. No training/nutrition editor or programme writes.

## Configuration and security

The server requires `NEXT_PUBLIC_SUPABASE_URL` (or `SB_URL`),
`SUPABASE_SERVICE_ROLE_KEY` (or `SB_SERVICE_ROLE_KEY`), and a new server-only
`VIP_COACHING_ADMIN_IDS` containing comma-separated existing administrator UUIDs.
Never prefix the allowlist or service key with `NEXT_PUBLIC_`. No environment
files or real administrator IDs are included in this change. Missing/malformed
configuration fails closed with HTTP 503.

Each API request validates the bearer token with Supabase `auth.getUser`, requires
the verified UUID in the allowlist, then requires `is_admin(p_uid: verified UUID)`
to return exactly true. The client role check only controls presentation. Tokens
and database error details are never logged or returned by these handlers.

The repository helper in backend migration
`20260222182556_fix_user_rls_recursion.sql` is a stable SECURITY DEFINER SQL lookup
of `public."User".role` by UUID with fixed search_path and row_security disabled
to avoid policy recursion. However, that migration plus
`20260222183112_grant_user_table_privileges.sql` permits own-row role updates.
The owner approved the additional feature-specific UUID allowlist. No shared
authentication, grants, policies or User columns are changed to address this.
Even a self-promoted user cannot access the new table/RPCs directly.

## Database artifact (prepared, not applied to production)

Backend: `supabase/migrations/20261128180000_vip_personal_coaching_designation.sql`.

Repository searches found no independent coaching designation. The migration
additionally refuses known coaching table/column candidates and an admin helper
that differs from the audited implementation. If either preflight fails, inspect
the actual definition and reuse/review it; do not remove the guard to force an
installation. Production helper existence was confirmed by the owner, but its
complete definition was not supplied to this implementation session.

One table, `public.vip_coaching_clients`, links to the existing User UUID, with
designation time and administrator UUID. Primary-key uniqueness makes add
idempotent without changing the original designation metadata. Removal deletes
only that designation row. No subscription or programme relationships are added.

The table has RLS enabled, no browser policies, and service-role select/insert/
delete only. Two bounded, service-role-only SECURITY INVOKER RPCs search users
and list/get designated clients. Search treats SQL wildcard characters literally.
Existing User SELECT permission for the server service role is required, as in
the existing backend. The API is the sole feature administrator boundary.

## Website

`/admin/vip-clients` searches names/emails, adds, lists and removes designations.
Results use 20-item pages. Removal has an explicit confirmation. A designated
client opens `/admin/vip-clients/<UUID>`, with `/training` and `/nutrition`
navigation. These pages show availability messages, not editors or fabricated
programme data. Removed/non-designated UUIDs return 404 from the detail API.

The API uses bearer tokens, no cookies, no shared response cache, and checks
mutation Origins when supplied. All account/programme/history data is retained.

## Local checks

- Website: `node --test tests/vip-coaching.test.mjs tests/management-portal.test.mjs`
- Website: `./node_modules/.bin/tsc --noEmit --incremental false`
- Backend: `node supabase/tests/vip_coaching/run_tests.mjs` (requires PGlite;
  `PGLITE_MODULE` can point to a host-installed `@electric-sql/pglite` package).
- Browser: `node tests/vip-coaching.browser.cjs` against an isolated local preview;
  configure `PLAYWRIGHT_MODULE`, `CHROME_EXECUTABLE`, `VIP_BASE_URL` as needed.

The database test runs PostgreSQL in memory through PGlite/WASM with synthetic
records. It never opens a network connection, reads database credentials or
loads environment files. Unit/browser tests mock all remote services. This
avoids the current Mac's exhausted native PostgreSQL shared-memory slots.

Production remains unchanged. The migration and allowlist configuration are
required before this stage can be used against the production service.

## Verification on 2026-11-28

- 108 website API/management tests passed, including every endpoint rejecting
  missing/expired tokens, ordinary users, unallowlisted administrators and an
  allowlisted non-administrator.
- 34 in-memory PostgreSQL checks passed, including broad default-grant removal,
  direct RPC/table rejection, existing-designation/helper preflights, literal
  name/email search, duplicate preservation and unchanged account/history rows.
- Stage 2 and management-portal Chromium suites passed with mocked services.
  Stage 2 covers both programming routes, removal confirmation/cancellation,
  keyboard focus, removed-client rejection, error retry, stale searches and
  320/390/768/1440px layouts. No programme editor is present.
- TypeScript (full repository and feature scope), feature ESLint and diff
  whitespace checks passed. Temporary concurrent consultation type errors
  cleared without changes from this stage.
- Browser runs used an isolated source snapshot and fallback fonts; no shared
  `.next` output or live credentials were used. Native PostgreSQL initialization
  was blocked by host shared-memory exhaustion; SQL ran in PGlite instead.
