# Webinar editor: isolated Phase 2

The editor at `/admin/webinars/new` and `/admin/webinars/[id]` creates local working copies only. There is no webinar mutation endpoint, publication action, upload request or simulated server-save success. Existing catalogue queries remain restricted to published records. `loadEditorSource` only reads existing accessible data; the Post-Workout Blueprint retains its existing dedicated content API and access checks, without a direct-table fallback.

## Recovery and isolation

- Every document is scoped to the authenticated administrator UUID and document ID.
- Each browser tab uses a separate recovery branch. Other tabs never replace current editor state automatically. A reload first recovers that tab's own branch.
- Updates are written to module memory and local storage immediately on each edit. Module memory outlives editor unmounts caused by administrator access revalidation. Authentication and authorisation rules have not changed.
- A recovered draft is not replaced by a fresh catalogue response. Opening another recovery copy requires an explicit choice and preserves earlier copies.
- Corrupt/unsupported recovery records are retained and reported, not overwritten. Storage errors are visible; export remains available and in-memory edits survive access revalidation. Closing the page while recovery is failing can lose those edits.
- Leaving via an editor link or sign-out warns about changes not saved to the server. Reload/close uses the browser's native before-unload warning. Back/forward navigation also has immediate local recovery; browsers control whether native warnings appear.
- Drafts remain on this browser after sign-out and are only offered after the same administrator signs back in. This is device-local recovery, not server storage or encryption. Clearing site data removes it. Export JSON for an independent backup; importing exported drafts is not part of this phase.
- Local media is never uploaded or serialized into recovery. Object URLs survive auth remounts in the same document; after a reload, the file name remains and the UI requests reattachment. Existing HTTPS/local media URLs are retained.

## Protected content and preview

The Blueprint's editing controls are disabled. Its existing IDs, sections and specialised source components are preserved. Its preview uses the existing pure calculator, protein-lesson and app-section components, without mounting the learner route. All sections are open for review; the generic preview is an editorial rendering, not a claim of pixel-identical learner playback. Link navigation, registration, progress persistence and assessment email are disabled. Quiz interaction is in-memory only.

Publishing states are local editorial intent. Server saves, live scheduling, coming-soon announcements, publication and analytics are unavailable. Registration and completion metrics explicitly say “Unavailable”.

## Local regression commands

```sh
node --test tests/*.test.mjs
./node_modules/.bin/tsc --noEmit --incremental false
npm run build
```

Run `tests/management-portal.browser.cjs` and `tests/webinar-editor.browser.cjs` against localhost with the supplied Playwright and Chrome environment variables. Both intercept service traffic; do not substitute live login, registrations, progress, email, upload or billing calls. The editor browser suite covers five tabs, blocks, sections, quizzes, previews, responsive layouts, `TOKEN_REFRESHED`, `SIGNED_IN` revalidation, background/foreground switching, reload recovery, independent concurrent tabs, storage quota failure, navigation warnings, account isolation and protected Blueprint denial.

## Mandatory pre-deployment newsletter gate

The owner's reported newsletter draft-loss issue remains a separate release blocker. This phase does not redesign the newsletter or claim that defect is repaired. Before **any** deployment of management changes, validate both `/admin/newsletter/new` and an existing `/admin/newsletter/drafts/[id]` using isolated service fixtures:

1. Type a distinctive unsaved subject and rich email body, including formatting and links.
2. Switch browser tabs and windows repeatedly; leave the composer backgrounded long enough for token refresh, then return.
3. Exercise both `TOKEN_REFRESHED` and repeated `SIGNED_IN` notifications, plus an administrator access revalidation. Confirm the actual notifications execute.
4. Verify subject, body and formatting remain byte-equivalent to the edited values, not reset to defaults or the older server draft.
5. Confirm that a late draft-fetch response cannot overwrite newer edits. Test two open composer tabs independently.
6. Check navigation, reload/recovery expectations and sign-out separately; never send, queue or track a real email as part of these tests.

Do not waive this gate because the new webinar recovery tests pass. Its result must be recorded before deployment approval.

## Backend work still required

Verified writable schemas and administrator authority; safe drafts/revisions and concurrency; atomic content ordering and deletion rules; approved upload/media-delivery contracts; protected unpublished preview; general free-registration support; server-enforced publication scheduling; registration attribution and completion analytics. No schema, RLS, billing or subscription changes are included here.

## Validation recorded on 27 November 2026

| Check | Result |
| --- | --- |
| Full local unit/regression suite | **347 passed**, zero failures or skips |
| Explicit TypeScript check, incremental disabled | Passed |
| ESLint, webinar routes/components and three editor libraries | Passed |
| Production build, Next.js 16.2.4 | Passed; 42 static pages generated, new editor routes included |
| Existing management browser suite, production build | Passed: routing, continuation, independent authorisation, navigation, sign-out, unchanged empty coaching directory, existing app profiles and error/retry paths |
| Webinar editor browser suite, development and production | Passed: five tabs, section/block/quiz editing, preview, recovery, auth events, export, concurrent copies, storage failure, account isolation and protected Blueprint denial |
| Responsive browser checks | Editor: 1440, 768, 390 and 320px; management: additionally 1024px. No page overflow or hydration errors. Representative screenshots visually reviewed. |
| External effects | Browser tests intercept all services. All database requests were GET; no real registration, progress, email, upload or publication requests. |
| Preservation | Compared against 296 baseline file hashes: only the three existing files listed below changed; all unrelated work retained. |

The first sandboxed build stalled at compilation and was stopped. The build passed after granting build-worker/font-download access. No repository configuration was changed to obtain that result.

Production screenshots are stored at `/private/tmp/ept-webinar-editor-validation`; existing portal screenshots are at `/private/tmp/ept-management-portal-validation`. They use isolated fixture content, not live client or webinar data. The temporary production server was stopped after validation; the owner's existing development server was left running.

The newsletter composer preservation gate above remains **pending**. Neither these webinar tests nor the management navigation checks establish that the separate newsletter draft-loss defect is fixed. Real mobile-device/Safari testing and owner visual approval also remain outside the completed Chromium viewport checks.

## Changed file inventory

All paths are relative to `/Users/nicho/elite-pocket-pt-landing`. No public learner, newsletter implementation, authentication, database, dependency or global style files changed in this phase.

| File | Change |
| --- | --- |
| `src/app/admin/webinars/page.tsx` | Enhanced existing catalogue, filters, creation and browser draft entry points |
| `src/app/admin/webinars/new/page.tsx` | New independently guarded local-draft entry route |
| `src/app/admin/webinars/[id]/page.tsx` | New editor route |
| `src/app/admin/webinars/_components/WebinarEditor.tsx` | Five-tab editor and publication/insights boundaries |
| `src/app/admin/webinars/_components/WebinarEditor.module.css` | Scoped responsive management/editor styling |
| `src/app/admin/webinars/_components/useWebinarDocument.ts` | Editor lifecycle, recovery, conflicts and unsaved-change protection |
| `src/app/admin/webinars/_components/MediaField.tsx` | URL editing and local file preview/reattachment |
| `src/app/admin/webinars/_components/PreviewMedia.tsx` | Safe image/video preview and error presentation |
| `src/app/admin/webinars/_components/WebinarPreview.tsx` | Isolated editorial renderer and in-memory quizzes |
| `src/lib/webinarEditorModel.ts` | Local document model, source normalisation, ordering and validation |
| `src/lib/webinarDraftStore.ts` | Account/document/tab-scoped recovery and remount-safe memory |
| `src/lib/webinarEditorRead.ts` | Read-only catalogue/content loading and existing Blueprint access API |
| `tests/webinar-editor.test.mjs` | New model/recovery/source-read regressions |
| `tests/webinar-editor.browser.cjs` | New isolated end-to-end editor and recovery checks |
| `tests/management-portal.test.mjs` | Existing catalogue guard test imports updated for new dependencies |
| `tests/management-portal.browser.cjs` | Existing fixture shared with editor suite; catalogue assertion updated |
| `docs/webinar-editor-validation.md` | Recovery limits, backend boundaries, release gate, results and inventory |
