# Newsletter editor reliability — local implementation and validation

Date: 27 November 2026. Scope: landing repository only. No deployment, live draft writes, SQL, emails, or authentication policy changes.

## Verified failure mechanism

1. The installed Supabase auth SDK handles browser visibility restoration in `node_modules/@supabase/auth-js/src/GoTrueClient.ts`, `_onVisibilityChanged` (around line 5018). It calls `_recoverAndRefresh`, which can emit `SIGNED_IN` for the same valid session (around line 4591). An actual new login is not required.
2. `src/app/admin/_components/useAdminAccess.ts` revalidates administrator access for this event and temporarily publishes `checking`. `TOKEN_REFRESHED` alone already has special handling; blaming token refresh alone would miss the actual failure.
3. `src/app/admin/_components/ManagementShell.tsx` renders its access-checking screen instead of its children while revalidation runs. This unmounts the newsletter composer.
4. Both newsletter composers previously kept composition fields only in component `useState`. New compositions reset to defaults. Existing drafts refetched and unconditionally applied older server fields after remount. Neither had recovery storage.
5. Existing-draft save responses also unconditionally applied their fields, overwriting edits typed while a save was pending. The rich-text initialization effect could run before the editor DOM mounted.

Before changing implementation, the production build was exercised with isolated synthetic drafts. A same-session `SIGNED_IN` broadcast changed the new subject from `UNSAVED SYNTHETIC RESEARCH` to an empty string, and the existing-draft subject to `Server subject`. No mutation requests occurred. Evidence: `tmp/newsletter-reliability/original-defect.json`.

The existing management access guard, role queries, server administrator checks and Supabase listeners are unchanged. Recovery makes the composer resilient to legitimate unmounting rather than suppressing security revalidation.

## Implementation

- `src/lib/newsletterDraftStore.ts`: external in-memory state plus versioned browser recovery, keyed by authenticated administrator, draft identity and independent editing branch. Full subject, preview, rich HTML, campaign type, audience and test-email setting are retained. Server draft metadata includes scheduling information.
- `src/app/admin/newsletter/_components/useNewsletterDraft.ts`: React subscription, before-unload protection and cross-tab recovery-copy notifications. Opening a session happens after the existing administrator checks succeed.
- `src/app/admin/newsletter/_components/NewsletterRecovery.tsx`: compact save/recovery status, explicit review and selection of server/browser copies, and recovery JSON export. Copy switching is disabled while a manual save is pending.
- `src/app/admin/newsletter/new/page.tsx` and `src/app/admin/newsletter/drafts/[id]/page.tsx`: use the shared recovery session and rehydrate the rich-text DOM on mount. A late fetch never replaces dirty content; a late save only replaces fields when the local edit revision still matches the submitted snapshot.
- New compositions keep the ID returned by their first successful manual save; later saves update that draft. Recovery is also discoverable from its permanent draft URL. A separate explicit action starts another composition, retaining the previous recovery copy.
- Browser documents fork recovery branches, including when a duplicated tab inherits sessionStorage. Storage events expose other copies without automatically applying them. A corrupt branch does not prevent recovery of another readable branch. Quota/storage failures are visible and retain current work in memory, with export available.
- `src/app/api/admin/newsletter/drafts/[id]/route.ts`: manual PATCH requires the loaded `updated_date`, and updates only a matching draft revision still in `draft` status. The timestamp comparison and write occur in one existing-table update. Conflicts return 409; missing revision returns 428. No schema migration or SQL is involved. Existing content normalization and independent administrator authorization remain intact. Scheduling is neither reset nor modified.
- No autosave API calls, queue operations, sending operations or automatic retries were added. Existing send-test, queue, send-pending, tracking and recipient functionality remains unchanged.

## Validation

- Production build: passed.
- TypeScript: `npx tsc --noEmit --incremental false`, passed.
- ESLint scoped to the six affected implementation files: passed without warnings.
- `node --test tests/*.test.mjs`: 491 tests passed, including 19 new newsletter recovery/concurrency tests and all existing management, webinar, consultation, navigation, checkout and protected-webinar suites.
- `tests/newsletter-editor.browser.cjs`: both new and existing drafts, complete rich HTML/settings, repeated tab switching, a separate research window, actual SDK visibility recovery, `SIGNED_IN` and `TOKEN_REFRESHED`, actual expired-session SDK refresh against the mocked auth endpoint, route remount, reload warning/recovery, offline edits and failed saves, delayed reads, typing during delayed saves and auth remount, first-save identity handoff, concurrent tabs with rejected stale save and explicit resolution, administrator isolation, storage quota failure and downloadable recovery. Desktop 1440px and mobile 390px checked for overflow; screenshots inspected.
- Existing `management-portal.browser.cjs`, `webinar-editor.browser.cjs` and `consultation.browser.cjs`: passed with their isolated service fixtures, including access protection, editor recovery, responsive layouts, consultation calculations/report/email previews and protected Blueprint access.
- Test fixtures intercept all external services and newsletter APIs. Any queue/send request is rejected and fails the newsletter test. Synthetic image URLs are intentionally blocked; image HTML and URLs are verified as preserved.
- The PATCH handler itself is also executed under unit mocks: two writes based on one revision produce one successful update and one conflict; queued/sent and stale updates fail; administrator denial remains independent; scheduling survives.
- Preservation check: 686 pre-existing files were hashed before work. Only the two newsletter editor pages and newsletter draft PATCH route changed; the other 683 hashes match and no files are missing. Consultation, webinar, management layout/auth, public pages, newsletter delivery/tracking and all other pre-existing work were preserved.

Validation logs, original reproduction, final browser results, preservation manifest and screenshots are under `tmp/newsletter-reliability/`. Browser regressions can be rerun against a local preview with the host Playwright module and Chrome executable specified in the test header. `--reproduce` is for the original implementation only; it intentionally expects the old loss and must fail against the repaired implementation.

## Operational limits and owner review

- Browser recovery is a local convenience, not a cross-device backup. It stores newsletter composition in browser storage; use a trusted browser profile. Clearing browser data removes those copies. Auth tokens, recipient lists and consultation health data are not added to the recovery payload. Manual server saves remain necessary.
- Initial/reloaded administrator access still needs successful existing authentication/role validation. Offline work in an already open editor is preserved; a fully offline page reload may need connectivity restored before access can be revalidated and the copy displayed.
- The existing create-draft endpoint has no idempotency contract. If a first POST commits but its response is lost, the browser cannot know the assigned ID. Content is retained, no automatic retry occurs, and the administrator should check the draft list before manually retrying creation. After a confirmed first save, subsequent saves use the known ID and revision.
- Recovery branches are retained deliberately. Browser storage exhaustion is surfaced, with recovery export; it never silently claims successful persistence.
- Optimistic concurrency assumes all draft-content writers maintain `updated_date`. The landing-page writer now does so atomically. Other repositories were not accessed. An old editor tab without the revision field receives 428 and must reload before saving.
- Local validation satisfies the newsletter draft-preservation regression gate for this change. Owner acceptance and a controlled post-approval production smoke test are still required before any deployment. No deployment or genuine campaign test was performed.

## 3 December 2026 — narrowed editor reliability candidate

This section supersedes the implementation status and operational limits in the historical 27 November record above. The rejected queue infrastructure prototype is not part of this candidate. The release is limited to editor availability, automatic/manual database saving, recovery, insertion selection and test-email persistence.

- The queue, recipient-preview and send-pending API files have been restored byte-for-byte to the pre-task SHA-256 baseline, independently verified against deployed Vercel source. The newly introduced signed preview helper is removed. The editor no longer treats null scheduling dates as a sender-readiness condition.
- The editor still disables queueing while dirty, saving, conflicted or lacking a fresh matching recipient preview. Previews expire after 15 minutes. An explicit queue action checks the saved server revision and fetches the recipient set again; changed content/audience/recipients stop the action. It calls the unchanged queue endpoint with `{draftId}` only. No automatic queue or subscriber-send call was added. This client preflight does not eliminate the existing cross-client race after the final read.
- Draft POST accepts omitted IDs for the deployed frontend. Updated clients always supply their locally durable UUID; explicit invalid IDs fail instead of silently allocating another draft. Exact-content duplicate-key reconciliation remains in place for updated clients.
- Test-send accepts the deployed content-based payload under the unchanged administrator authorization rule. Requests containing either draft identity or revision opt into strict saved-revision validation and cannot fall back to legacy behavior. Updated editable editors must successfully save before testing. Locked editors read the current server revision without modifying it. Legacy tests retain their existing behavior and do not create extra database drafts.
- Login routing is unchanged. The shared access hook consumes subsequent auth-event sessions outside the SDK callback and ignores a late INITIAL_SESSION so it cannot invalidate initial verification. Its User.role query uses that exact session token through a client with an accessToken callback; it no longer triggers another SDK session read. The role still comes from the existing server/RLS query. Initial access and changed identities remain hidden until verification succeeds, sign-out/revocation wins over late responses, and verification has a bounded timeout/retry. Already-authorized, unexpired newsletter editors remain mounted during transient revalidation failures.
- The autosave coordinator, permanent identity, optimistic PATCH concurrency, local recovery, stable contentEditable DOM/ref and selection restoration are retained.

The independently discovered delivery defects and the rejected queue prototype are tracked in [newsletter-delivery-backlog.md](newsletter-delivery-backlog.md). Worker, cron, schema, providers and email templates are outside this release.

The candidate is reconstructed from deployment `dpl_HY5Uq6GpJhZ97CjTPpVt74vCnTY9` using verified source hashes and an explicit overlay allowlist. Git HEAD alone is not a valid baseline because production was built from a dirty working tree. Existing deployed dependencies and unrelated deployed functionality remain in the baseline; unrelated local additions are excluded. No production environment file is copied into the validation candidate.



### Editor behavior retained in this release

- New and existing drafts save after one second of inactivity; hiding a tab or a page attempts an immediate save. A permanent UUID is durably stored before a new-client POST. Ambiguous responses reconcile the same identity and exact content. Saves serialize and drain edits made in flight; optimistic PATCH revision checks and draft-only writes remain intact. Server timestamps, including database-trigger precision, become the next expected revision.
- Local recovery writes are coalesced, acknowledged history is bounded and unsynchronized copies are retained. Offline/failed saves, conflicts and quota errors remain visible; only server confirmation produces “All changes saved”. Manual saves share the same coordinator. Autosaving neither navigates nor rewrites the editor DOM.
- Stable contentEditable refs and captured ranges preserve cursor placement through toolbar actions and native prompts. Images, links, formatting, video thumbnails and supported HTML image paste use selection restoration. Missing insertion points and binary clipboard files produce actionable messages. Sanitization, responsive images and native undo/redo remain intact.
- Both editable editors save before testing; the API uses the exact confirmed database revision. A save failure retains the composition and prevents test delivery. Queued/sent campaigns remain locked, with their existing explicit test/send actions. A null scheduled_date does not impose a new delivery restriction.

### Candidate and isolation

The release changes 17 files (13 existing and four new). The source archive and patch are prepared from the verified deployed source, not from the dirty working tree. The candidate’s validation build uses synthetic configuration and must not be deployed as a prebuilt bundle; rebuild the source using the approved deployment environment after lead review. All other 988 files in the original 1001-file preservation baseline are unchanged, with no missing files.

The change introduces no subscriber queue or send calls outside the existing explicit actions. Autosave writes only draft content. Existing queue/worker interruption, concurrency and scheduler defects remain in the separate backlog; this release neither repairs them nor adds preparation markers or new worker prerequisites. Client preflight does not make the legacy queue endpoint atomic.

The browser gate waits for login navigation before asserting guarded content, and separately asserts editor node, cursor, scroll and request-count stability across tab changes. This avoids counting navigation/chunk loading against the access assertion. The unrelated broad management fixture’s VIP access-error setup and webinar fixture’s video asset handling remain outside this release; passing focused authentication coverage must not be represented as a pass of those entire suites.

### Deployment and rollback plan — review only

1. Review the exact 17-file diff, the source hashes, preservation manifest and validation logs. Confirm the production source baseline has not changed since deployment dpl_HY5Uq6GpJhZ97CjTPpVt74vCnTY9; otherwise reconstruct and revalidate against the newly approved source.
2. Build the isolated source archive with the existing approved dependency lock and deployment environment. Do not deploy the working repository or the synthetic validation .next directory. Frontend and the two additive API changes ship as one landing-site release. No Supabase deployment, schema migration, worker, cron or provider action is included.
3. After separate deployment authorization, verify administrator entry and an isolated internal draft’s save/reload/test flow. Any real test email or production draft write requires the explicitly approved smoke-test scope. Never queue subscribers as a smoke test.
4. If a UI rollback is needed, retain the two backward-compatible API handlers while restoring the prior frontend. Do not blindly roll the API back while updated editor tabs remain open: the old create endpoint does not honor their UUID retry contract. Validate the rollback candidate and require clients to reload before later retiring the additive APIs.

Lifecycle saves remain best-effort under browser suspension/termination. Browser recovery depends on retained local storage, and a fully offline reload still needs connectivity to validate administrator access. Legacy deployed editors retain their original create/test behavior; duplicate prevention and save-before-test are guaranteed for updated editors. Cross-client queue races and existing sender delivery guarantees require the independent delivery release.

### Final validation — 3 December 2026

- All 778 unit tests passed, including 34 newsletter reliability tests and 70 management tests; the existing webinar, consultation and other unit suites are included.
- The final newsletter Chromium suite passed: new/existing autosave and identity, manual saving, frozen-timer hidden-tab flush, actual tab/focus/auth events without DOM/cursor/scroll replacement or extra recipient/analytics calls, consecutive image insertion between paragraphs, undo/redo/formatting/link/video/paste, save-before-test, offline/reconnect, ambiguous POST/reload/retry, distinct new compositions, draft-list visibility, concurrent edits/conflicts and in-flight changes, dirty/stale/expired recipient-preview queue guards, queued/sent protection including null scheduling dates, genuine sign-out/revocation, account isolation and quota/export. Desktop/mobile overflow checks passed; representative screenshots were inspected. Synthetic remote images are intentionally blocked.
- Focused management and webinar authentication Chromium tests passed: eight cold/prior-signed-out login/continuation cycles, webinar revalidation/revocation, role failure/retry/sign-out and expired-session rejection. The login form and routing match the original baseline. The previous timeout assertion mixed navigation/hydration with access checks; the regression gate now waits for the destination navigation before checking access, without changing administrator rules or bypassing the portal.
- TypeScript, scoped ESLint and the Next.js 16.4.6 webpack production build passed against the isolated source candidate. All database, auth, email and API browser requests used mocked fixtures; unit handlers use isolated ports. No customer data or real email was used.
- The queue, recipient-preview and send-pending APIs match the verified production and pre-task hashes byte-for-byte. The obsolete previewProof helper and queue-readiness UI condition are absent. No worker, cron, migration, provider or template change is included.

Exact release files:

- `docs/newsletter-delivery-backlog.md`
- `docs/newsletter-editor-reliability.md`
- `src/app/admin/_components/ManagementShell.tsx`
- `src/app/admin/_components/useAdminAccess.ts`
- `src/app/admin/newsletter/_components/NewsletterRecovery.tsx`
- `src/app/admin/newsletter/_components/useNewsletterDraft.ts`
- `src/app/admin/newsletter/_components/useNewsletterEditor.ts`
- `src/app/admin/newsletter/drafts/[id]/page.tsx`
- `src/app/admin/newsletter/new/page.tsx`
- `src/app/api/admin/newsletter/drafts/route.ts`
- `src/app/api/admin/newsletter/test-send/route.ts`
- `src/lib/newsletterDraftStore.ts`
- `src/lib/newsletterSaver.ts`
- `tests/management-portal.test.mjs`
- `tests/newsletter-auth.browser.cjs`
- `tests/newsletter-editor.browser.cjs`
- `tests/newsletter-reliability.test.mjs`

Recommendation: GO for the narrow editor reliability candidate, pending lead developer review. This does not approve or fix the independent delivery backlog. Do not infer atomic queue preparation or exactly-once delivery from these editor checks. No deployment, commit, push, migration, production-data modification or real email has been performed.

Review evidence and the isolated source archive are under `/private/tmp/newsletter-editor-release-j4upty2s/`. The final manifest records each original/candidate hash and preservation result; the patch is checked against the verified deployed baseline. Rebuild the source archive with the approved environment when deployment is separately authorized.
