# VIP Coaching Pathway — Stage 3 local implementation

Implemented locally on 28 November 2026. No production SQL, real client programme writes, deployment, commits, branch changes or stashing. Nutrition remains a navigation placeholder. The owner approved the VIP-only management shell branch and the essential mobile workout-context change.

## Targeted migration safety validation — 28 November 2026

**The revised migrations can be installed before the compatible mobile release, with `vip_coaching_training_release.assignments_enabled` left at its default `false`.** Installation does not enable manual assignment. Do not enable that switch until the updated protocol-2 mobile build is released and verified. The selected client must then open its Training screen, producing a receipt within the preceding 10 minutes. Valid open-workout heartbeats also refresh that receipt. The existing editor displays the reason while assignment is locked.

Confirmed defects fixed locally:

- Opening used to create an indefinite `in_progress` history record. It now creates only a private five-minute context, renewed once per foreground minute and released when the workout screen is disposed. Failed exit/network loss expires safely. Existing logging RPCs still create real history on save. Recorded sessions remain immutable, but an abandoned partial manual programme can be archived/replaced once its open contexts expire or are released; all recorded data is retained. A legacy automatic programme with an existing in-progress log still requires that workout to finish before replacement/adoption as a replacement.
- The original workout wrappers were SECURITY DEFINER. Opening/reading and logging wrappers are now SECURITY INVOKER and delegate to the unchanged reader/writer functions with the caller's privileges. Only private capability/context maintenance is elevated. Contexts bind authenticated UUID, JWT session UUID, active owned profile, week/session and a prescription fingerprint. Exercise/block/log-parent identity is checked, including attempts to call the context helper and retained writer directly. Readiness and load guidance are not disabled.
- Manual saving previously lacked a mobile-release gate. It now requires both the operator-controlled default-off switch and the selected client's authenticated protocol-2 receipt. Anonymous/authenticated clients cannot change the switch or register another user's receipt. This is protocol negotiation, **not cryptographic app-store binary attestation**; client-supplied version strings would not provide that either. Release verification remains an operational prerequisite.
- The legacy log trigger no longer imposes active-profile/context restrictions merely because someone has a coaching designation. Such clients acquire the save/activity lock, then retain existing automatic-programme write behavior until an assignment is actually manual.

Final targeted validation uses only isolated synthetic data. Native PostgreSQL 17 observes actual second-connection advisory-lock waits, not simulated concurrency: competing coach saves; open versus edit in both orders; workout session/exercise activity versus coach saves; completion versus replacement in both orders; and coach rollback versus opening. The tests check the committed prescription returned after waiting and preserve completed/partial history bytes.

| Targeted check | Result |
|---|---|
| Native PostgreSQL safety/authorization/legacy lifecycle checks, including eight multi-connection contention scenarios | 79 checks pass |
| PGlite training suite using retained RLS policies as well as constraints/readers/writers | 49 checks pass |
| Targeted Flutter service/parser/lifecycle and existing programme navigation, Functional Longevity and Fat Loss V2 regression suites | 27 tests pass |
| Flutter analysis of the three changed services/screen files and VIP test | No issues |

Reproduce database checks from the backend root:

```sh
PGLITE_MODULE=/path/to/@electric-sql/pglite node supabase/tests/vip_coaching/training_tests.mjs
arch -arm64 /usr/bin/python3 supabase/tests/vip_coaching/training_contention_test.py /private/tmp/ept-vip-safety-<isolated-cluster> <port>
```

The native runner permits only a task-owned `/private/tmp/ept-vip-safety-*` Unix socket and creates a new fixture database. Retained definitions come from `program_generator_baseline_20261102`: actual tables, constraints, policies, programme/session readers, logs, completion and replacement orchestration. Generator catalogue selection is deterministic synthetic input; load-guidance/session-plan dependencies and gamification remain stubs. Installed pre-existing function definitions are hashed before/after and unchanged. This proves the targeted repository contracts, not a new production inspection or a full exercise-catalogue generation run. No production SQL or real client writes were performed.

Exact files changed by this final safety pass (relative to each repository):

- Backend modified: `supabase/migrations/20261129090000_vip_manual_training.sql`, `supabase/migrations/20261129091000_vip_workout_context.sql`, `supabase/tests/vip_coaching/training_tests.mjs`.
- Backend created: `supabase/tests/vip_coaching/training_fixture.mjs`, `supabase/tests/vip_coaching/training_contention_test.py`.
- Flutter modified: `lib/features/workouts/data/services/workout_contract_service.dart`, `lib/features/workouts/data/services/workout_log_service.dart`, `lib/features/workouts/presentation/workout_log_screen.dart`, `test/vip_manual_training_test.dart`.
- Website documentation only: `docs/VIP_COACHING_STAGE_3.md`. No editor, shared auth, shared RLS, generators or unrelated application code was changed in this pass.

No additional migration is needed; these are corrections to the two uninstalled Stage 3 migration files. Repository branches/HEADs remain unchanged, and concurrent consultation test edits were detected and left untouched. The initial-stage results below are historical; this section supersedes their abandoned-workout and outstanding-contention notes.

## Repository status and preservation

| Repository | Branch | Unchanged HEAD | Initial status |
|---|---|---|---|
| `/Users/nicho/elite-pocket-pt-landing` | `main` | `a6b95437155da4e2aed7c76fc7ff6efd47f7268e` | Existing modified/untracked work, including Stage 2 and consultations |
| `/Users/nicho/elite-pocket-pt-backend` | `main` | `376b61065410e89dd255b102a09cce47b8e1b5c7` | Existing untracked development |
| `/Users/nicho/elite_pocket_pt_frontend` | `feature/v8-upgrade` | `16f4f8adc8ac51b25c66e0ab80c26c90cd363961` | Clean |

A SHA-256 baseline of tracked and untracked nonignored files was captured in `/private/tmp/ept-vip-stage3-ugozhqe6/manifest.json`. The final comparison detected concurrent consultation development; those files were not edited, restored or included in this change list. Shared authentication hooks, existing RLS policies, User columns, subscriptions, billing, generators and protected programme reader/writer bodies are unchanged.

## Implemented behaviour

The existing client workspace now loads the actual active `workout_generator_profile`, its `UserProgramEnrollment`, exercise selections, conditioning selections and session activity. Strength & Conditioning and Bodybuilding programmes can be created manually or edited. Existing specialised or inconsistent programme contexts fail closed into a read-only view.

The editor provides programme name, start date, duration, frequency, training days, week/session navigation, session names, existing library search, demonstrations and instructions, prescription fields appropriate to the catalogue logging type, exercise ordering/removal, warm-up blocks, conditioning blocks, session/week duplication and filling empty later weeks. Conditioning supports steady work, intervals, rounds, AMRAP, EMOM and for-time prescriptions through the existing generic conditioning logger. Work/rest timings, movement targets and instructions are delivered through existing prescription fields; no new timer or logging system was created.

Prescriptions retain unknown existing JSON keys. Ordinary exercises expose sets, repetitions/per-side repetitions, load instruction, RPE, rest, tempo, time or distance as appropriate. Calories and other conditioning targets use conditioning movements. Per-side behaviour follows the existing library laterality contract. General programme/session instructions are not offered because the retained mobile readers do not expose them. Custom exercise instructions are offered only when library instructions are null; otherwise the existing reader prioritises library instructions.

`trainingServer.ts` uses Stage 2's verified bearer token, `is_admin(uuid)` and server-only `VIP_COACHING_ADMIN_IDS` allowlist. Every client route checks designation. The transactional writer independently rechecks designation, administrator role, active profile ownership and stale-version fingerprints. Because retained programme ownership is email-based, the database also verifies the client's public email against `auth.users` for the same UUID and rejects ambiguous public identities. No service-role key enters client code.

`vip_training_save_v1` takes the same per-email advisory lock as the retained replacement flow. A single RPC updates programme metadata and changed unstarted sessions atomically. Recorded sessions are compared against the saved document and cannot be changed or removed. Metadata is locked once activity exists. Replacement archives old enrolments/profiles and retains selections and logs. Existing destination phase names are retained so mobile week navigation does not lose sessions. Generated conditioning-template matches are materialised and, where necessary, visibly distinguished with “Coach prescription” so the unchanged reader uses the saved manual target.

A private `vip_coaching_training_assignments` table records manual ownership and revision. Narrow triggers prevent automatic profile replacement, deactivation, selection deletion/rewrite and enrolment rescheduling for those assignments. Existing scheduler counters, readiness and load guidance are retained. Removing a coaching designation does not remove the account, programme, history or manual protection. There is no force-release action in this stage.

The approved mobile compatibility change uses `WorkoutContractService` for the protocol receipt and `WorkoutLogService` plus the standard workout screen for context lifecycle. `vip_training_open_workout_v1` reads the workout under the same advisory lock as coach saves and returns a renewable context without creating a history record. Subsequent exercise/session/completion writes carry the opened profile and context UUIDs to `vip_training_log_workout_v1`, which validates the context and delegates with caller privileges to unchanged logging functions. A different active programme causes rejection rather than misattributed results. Ordinary non-coaching clients continue using the existing writes. Functional Longevity and Fat Loss V2 retain their existing paths.

An in-progress session is immutable to the coach, but other unstarted sessions can still be programmed. Programme replacement waits until open contexts end or expire; partial manual workout records remain archived intact. Completed workouts, prescribed/actual exercise results and conditioning results retain their original profile and session identities.

## Focus and recovery

The shared shell previously hid/unmounted VIP children when Supabase emitted repeated same-user `SIGNED_IN` events on visibility recovery. The approved VIP-only branch now uses one feature-local provider and server authorisation endpoint. Successful same-user revalidation keeps children mounted; sign-out, identity changes and access denial hide protected content. Request revisions prevent stale verification responses from restoring access.

Administrator/client-scoped tab stores preserve directory search/results, drafts, selected week/session and scroll position. The selected client/section remain in the route. Switching to Nutrition or returning to the directory preserves the training draft. Draft revision checks prevent late responses from overwriting newer edits. Session storage enables reload recovery; quota/storage failures are reported while memory state remains available. No tokens are stored in these draft records.

The existing `.next/dev/logs/next-development.log` identifies the red development issue as a root `<html>` hydration mismatch involving `xk-pk-bridge` and `xk-injected` attributes. These appear to be browser-injected attributes, not VIP markup. No root-layout suppression was added. Clean-browser VIP tests showed no issue indicator.

## Validation

All tests used synthetic fixtures. No database URL or production credentials were used by tests.

| Check | Result |
|---|---|
| `tsc --noEmit --incremental false` | Pass |
| Scoped ESLint: VIP library, pages, APIs and management shell | Pass, no warnings |
| `node --test tests/vip-training.test.mjs tests/vip-coaching.test.mjs tests/management-portal.test.mjs` | 131 pass |
| `supabase/tests/vip_coaching/run_tests.mjs` with PGlite | 34 pass |
| `supabase/tests/vip_coaching/training_tests.mjs` with PGlite | 47 pass |
| `tests/vip-coaching.browser.cjs` | Pass: designation/search/removal/security regression |
| `tests/vip-training.browser.cjs` | Pass: creation, library, prescriptions, ordering/removal, session/week copy, conditioning, save/error states, real Supabase visibility recovery, DOM/scroll retention, tab navigation, reload recovery, revoked access, 320/390/768/1440 widths |
| Flutter analysis of the two changed source files and new test | Pass, no issues |
| `flutter test --no-pub test/vip_manual_training_test.dart` | 2 pass |
| Existing Flutter programme-log, programme-navigation, Functional Longevity shared-RPC and Fat Loss V2 integration suites | 25 pass |
| `npm run build -- --webpack` | Pass: optimized build, TypeScript and 48 prerendered pages |
| `git diff --check` in website and Flutter repositories | Pass |

The production build and browsers ran from an isolated source copy at `/private/tmp/ept-vip-stage3-ugozhqe6/preview`, using synthetic environment values and a local Google-font response mock. The real workspace's running development server/build output was not replaced. Screenshots are under `/private/tmp/ept-vip-stage3-ugozhqe6/`.

Database tests apply both actual migrations against retained table definitions, constraints, enrolment/dashboard views, prescription resolvers, programme/session readers, logging functions and immutable-profile triggers from the repository's `program_generator_baseline_20261102` capture. Generator-session-plan/load-guidance/conditioning-output dependencies are synthetic, and gamification side effects are stubbed. The resulting programme/session JSON is consumed by actual Flutter parsers and workout drafts. These tests are evidence of the retained repository contracts, not a new inspection of production. PGlite is a single connection; the final targeted native PostgreSQL suite above now verifies multi-connection contention.

## Remaining compatibility limits and release prerequisites

- Functional Longevity, Fat Loss V2, other specialised programme types and legacy/inconsistent enrolments are read-only. Supporting their editors requires an explicit contract-specific implementation; no safeguards were bypassed.
- General programme/session instructions and overriding non-null catalogue exercise instructions require a future mobile-reader decision. This stage does not pretend those fields are delivered.
- New conditioning-only sessions require an ordinary library exercise for the retained mobile schedule. Existing generated conditioning placeholder rows are retained and hidden consistently with the mobile reader, not duplicated in the editor.
- Manual load instructions are stored, while existing assessed/readiness load suggestions continue to operate and may take precedence in the app's suggested-load display. A strict fixed-load override would require a separate owner decision.
- The context-aware opening change covers the standard Start Workout flow. The existing detected/imported-workout route is unchanged; legacy writes to a manually assigned profile fail closed. Extending that route is a separate compatibility decision rather than bypassing the context guard.
- Older mobile builds cannot save manually assigned programmes and receive an update/reopen error. The updated mobile build and both migrations are prerequisites for using manual assignments. Neither was released or installed here.
- Open contexts temporarily block replacement. Leaving releases the context; failed exits expire after five minutes. Existing recorded sessions remain immutable, and replacing an abandoned partial manual programme preserves all history. No force-close/history deletion action was introduced.
- No unresolved TypeScript, lint, build or executed-test failures remain. Live end-to-end verification was not performed. Native concurrent-transaction testing has now passed as described above. No real client programmes were used.

Migration order: `20261129090000_vip_manual_training.sql`, then `20261129091000_vip_workout_context.sql`, after the installed Stage 2 migration. The context migration refuses installation if browser roles can create objects in the public schema. This report is not an instruction to execute production SQL or deploy.

## Exact files changed by this stage

Paths below are relative to each repository. “Modified” distinguishes edits to pre-existing work, including pre-existing untracked Stage 2 files; no other developer's changes were committed.

### Website: `/Users/nicho/elite-pocket-pt-landing`

- Modified: `src/app/admin/_components/ManagementShell.tsx`
- Modified: `src/app/admin/vip-clients/VipClientDirectory.tsx`
- Modified: `src/app/admin/vip-clients/VipClientWorkspace.tsx`
- Modified: `src/app/admin/vip-clients/page.tsx`
- Modified: `src/lib/vipCoaching/server.ts`
- Modified: `tests/management-portal.browser.cjs`
- Modified: `tests/management-portal.test.mjs`
- Modified: `tests/vip-coaching.browser.cjs`
- Created: `src/app/admin/vip-clients/TrainingEditor.tsx`
- Created: `src/app/admin/vip-clients/TrainingEditor.module.css`
- Created: `src/app/api/admin/vip-clients/access/route.ts`
- Created: `src/app/api/admin/vip-clients/[userId]/training/route.ts`
- Created: `src/app/api/admin/vip-clients/[userId]/exercises/route.ts`
- Created: `src/lib/vipCoaching/access.tsx`
- Created: `src/lib/vipCoaching/draftStore.ts`
- Created: `src/lib/vipCoaching/useCoachingState.ts`
- Created: `src/lib/vipCoaching/training.ts`
- Created: `src/lib/vipCoaching/trainingServer.ts`
- Created: `tests/vip-training.test.mjs`
- Created: `tests/vip-training.browser.cjs`
- Created: `docs/VIP_COACHING_STAGE_3.md`

### Backend: `/Users/nicho/elite-pocket-pt-backend`

- Created: `supabase/migrations/20261129090000_vip_manual_training.sql`
- Created: `supabase/migrations/20261129091000_vip_workout_context.sql`
- Created: `supabase/tests/vip_coaching/training_tests.mjs`

### Flutter: `/Users/nicho/elite_pocket_pt_frontend`

- Modified: `lib/features/workouts/data/services/workout_log_service.dart`
- Modified: `lib/features/workouts/presentation/workout_log_screen.dart`
- Created: `test/vip_manual_training_test.dart`
- Created: `test/fixtures/vip_manual_training/mobile_contract.json`

