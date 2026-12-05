# Consultation website integration

**Assessment checkpoint:** this document records the earlier implementation
through private approval. Its PDF/release/email restrictions are superseded by
the completed local [report delivery integration](consultation-report-delivery.md).
New-account creation remains disabled; the independent newsletter enrollment
dependency is described in that document.

This phase connects the installed consultation foundation to the existing website
through private report approval. It does not deploy, create production records,
send emails, release reports or change database/authentication infrastructure.

## Operational routes

- `/admin/consultations`: independent consultation administrator login; client
  directory; invitations; appointment creation/editing; price versions;
  assessment creation; approved-report and delivery metadata.
- `/consultations/register#token=…`: existing-account login, recipient-bound
  redemption, independent consent and client profile. The fragment is removed
  from the address bar and retained only in memory. Reopen the original invitation
  after a reload before redemption. No token is placed in a server URL or storage.
- `/admin/consultations/assessments/[id]`: existing assessment fields, automatic
  server draft saves, recovery, conflict reconciliation, scientific calculation,
  professional interpretation, private notes, review and snapshot approval.
- `/admin/consultations/reports/[id]`: approved immutable report, privately viewed
  by a consultation administrator using the existing report design.
- `/account/consultations`: own released report history. Unreleased approvals
  remain inaccessible to clients. PDF downloading is not enabled by this phase.
- `/admin/consultations/preview`: the existing synthetic studio remains available,
  now protected by consultation-specific authority.

The management shell selects independent consultation authority only for
`/admin/consultations` and its descendants. All other management paths retain
the existing shared access hook. The shared login form and authentication client
are unchanged. Consultation login calls the existing Auth password sign-in
without requiring or writing an app `User` row.

## Registration boundary confirmed by owner

**New Auth account creation remains disabled**, as explicitly requested during
this implementation. Existing verified accounts can complete the entire
consultation registration flow.

The exact unresolved dependency is the production state of the historical
Auth-to-app account-creation trigger:

- Backend `supabase/migrations/20260220075306_002_auth_user_trigger.sql` creates
  `auth.users` trigger `on_auth_user_created`, calling
  `public.handle_new_auth_user()` to insert/update `public.User`.
- Backend `supabase/migrations/20260222170000_disable_auth_user_trigger.sql`
  drops that trigger and function. The owner has **not confirmed its production
  state**. The installed consultation tables/RPCs do not establish that state.

No production query was executed and no shared trigger, account record, role,
entitlement, billing or newsletter behavior was changed. No `signUp`, account
creation, marketing enrollment or email-sending endpoint is exposed by the
consultation gateway. Existing waitlist/webinar registration paths are not reused.

## API and security

`POST /api/consultations/[action]` accepts a bearer token and a bounded JSON body.
It verifies the Auth identity and confirmed email, then invokes the exact
allowlisted consultation RPC using that user's JWT. The database independently
checks its administrator allowlist, client ownership and consent. No authority
is derived from `public.User.role`, submitted profile fields or URL identifiers.

Actions: `overview`, `me`, `redeem`, `consent`, `profile`, `invite`, `revoke`,
`price`, `appointment`, `create-assessment`, `assessment`, `draft`, `calculate`,
`approve`, `report`, `reports`. No generic RPC proxy, worker-input passthrough,
release, delivery or signup action exists.

Only `calculate` uses the existing server service credential, after the caller
passes the consultation administrator RPC and expected-revision check. It loads
the immutable saved input from `consultation_worker_input_v1`, runs the existing
scientific engine, and attests the outputs with
`consultation_record_calculation_v1`. Browser-supplied calculations and input
hashes are ignored. The engine SHA-256 is pinned and checked against `science.ts`
by tests; its source and scientific equations were not modified.

The server verifies date-of-birth/assessment age and measurement provenance,
reuses the engine's caliper-range validation, preserves full precision and raw
fuel percentages, and leaves unverified RMR unavailable. Client-side calculation
feedback in the editor is provisional. Approval uses the saved server calculation
hash and exact revision, with a separate explicit review checkbox.

API responses are private/no-store. Error responses exclude raw database details
except safe revision-conflict metadata. Request bodies, health values and tokens
are not logged. Analytics events on consultation registration, administrator and
client-dashboard paths are excluded. No production environment values are added
or changed; the existing Supabase URL, anon and server-service variables are reused.

## Draft behavior

The controller is scoped to authenticated administrator plus assessment ID and
held outside component/authentication render state. Every save includes its UUID
command, expected revision and immutable request payload. Saves are debounced
and serialized. A lost acknowledgement retries the same command and payload
before any newer edits are sent. Acknowledgements advance the saved revision
without replacing newer local edits.

Tabs, component remounts and same-owner authentication revalidation retain dirty
state. A transient verification outage does not masquerade as sign-out. Actual
sign-out/account change purges consultation draft memory and invalidates pending
responses. Each request also checks that the active session still belongs to the
editor owner. Server authorization remains mandatory for every operation.

Reload recovery uses saved immutable revisions. Conflicts retain local edits and
show the server document; the administrator explicitly chooses the server copy
or saves retained edits as a new revision on the reviewed server base. No silent
last-write-wins retry occurs. Saved/pending/saving/offline/error/conflict states,
server revision and acknowledgement time are visible.

No assessment values are stored in localStorage, sessionStorage or IndexedDB.
The pre-existing Auth client may store its authentication session. Unsaved
health edits during an outage remain only in memory: closing/reloading can lose
those edits. An unsaved-change prompt is registered, reconnection retries saving,
and tab hiding attempts a save; none is represented as guaranteed unload delivery.

## Commercial and workflow boundaries

Invitations default to complimentary for the upcoming appointments. Standard,
percentage, fixed and custom pricing use the database's historical quote
snapshots and integer fils. Invitation links are shared manually; the page shows
the one-time token and can copy it. If the creation response is lost, replay
cannot recover its plaintext token: revoke and reissue as the foundation requires.

Appointments use explicitly labelled Dubai time, configurable duration and
planned recording minutes, and manual payment status. Complimentary remains
`not_required`. Actual device duration is edited separately. Price-version
creation does not alter existing quotes or app billing.

Clients explicitly save all consent choices, including declined choices, using
version `consultation-consent-2026-11-v1`. Privacy/processing permission is recorded
before profile entry is enabled. Marketing refusal does not block registration,
assessment or results access. This phase records opt-in only; it does not enroll
anyone into newsletter infrastructure or change unsubscribe/suppression behavior.

The report projection and design remain assessment-only. Private notes and
screening never enter the client report. Approval freezes a private snapshot;
it does not render/store a PDF, release a report, enqueue a results email or
activate a paid app/coaching service. Released corrections use the existing
replacement-report contract rather than rewriting history.

## Isolated validation

- `node --test tests/consultation-integration.test.mjs`: engine reuse, authority
  gateway, safe errors, scope, draft concurrency, offline/lost acknowledgement,
  conflict recovery and identity purge.
- `python3 scripts/test-consultation-isolated.py`: disposable PostgreSQL 17 with
  the actual installed migration; isolated Next copy; local fictional Auth/RPC
  adapter; headless Chrome; browser-to-HTTP-to-database workflow. It creates three
  synthetic `example.test` identities and deliberately has no app `User` table.
  It rejects production URLs, does not read environment files or inherit service
  secrets, and exposes no email/signup adapter. Google font fetching is omitted
  only in the temporary test copy. Databases/processes are removed afterward.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false` and scoped
  ESLint validate the application integration without changing build state.

Validation on 28 November 2026:

- 26 consultation integration tests passed.
- 65 management tests passed, including independent consultation authority,
  unchanged shared-authority routing, and both sign-out destinations.
- Eight browser workflow checks passed against the actual foundation migration
  in disposable PostgreSQL. These covered complimentary/standard invitations,
  existing-account registration, explicit consent, profile, appointments, raw
  measurements, reload/authentication recovery, offline saving, lost-save
  acknowledgement, two-tab conflicts, calculation, approval and private access.
  The harness confirmed three synthetic Auth identities, no app `User` table,
  zero delivery outbox records and no unexpected service endpoints.
- Approved reports fit desktop, 390 px and 320 px viewports; synthetic report
  and registration screenshots were inspected.
- TypeScript and scoped ESLint passed.
- Full repository regression: **523 passed, 2 failed (525 total)**. Both failures
  are existing founder-video assertions in
  `tests/post-workout-nutrition-calculator.test.mjs` (lines 83 and 104). They
  concern the missing-caption/transcript notice and associated player markup;
  their source and tests were not changed by this consultation integration.
- The preservation manifest showed changes only to the ten existing files
  intentionally integrated for consultations. The scientific engine and backend
  foundation migration retained their original SHA-256 hashes.

No consultation migration was required. New-account creation is the sole held
registration operation. Private PDF generation/download, report release and
transactional delivery workers remain the subsequent report-delivery phase.
