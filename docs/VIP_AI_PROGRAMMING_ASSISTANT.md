# VIP AI Programming Assistant

Implemented locally on 2 December 2026. Website repository only. No deployment, production writes, migrations, exercise-catalogue changes, Flutter edits, Edge Function edits or generator changes.

## Behaviour

The expandable panel in the VIP Training Programme editor targets the selected client's current week and scheduled training day. It accepts instructions for a new session or a patch to an existing session. Generate creates a separate preview; Discard cancels pending work and removes the preview. Apply updates the existing administrator/client-scoped recoverable draft and increments its revision. **Save programme remains the only publishing action.**

New sessions show a compact workout preview, with resolved library identities in expandable controls. Existing sessions retain current/proposed comparisons and require the coach's explicit Apply action. Unique catalogue names/display names, spacing variants such as BikeErg/Bike Erg, and explicit equipment spellings/abbreviations such as DB/dumbbell resolve automatically. Equipment may precede or follow the same movement name; movement qualifiers are never removed to force a match. Equipment-free names with multiple equipment variants, conflicting equipment metadata, partial names, duplicate identities and unmatched names require an explicit library selection. No model-generated exercise UUID is accepted. Existing draft exercise IDs are also checked against the catalogue, including retained inactive exercises. Ordinary Strength & Conditioning and Bodybuilding searches query active `Exercise` records directly; specialised searches retain their existing contract RPC.

Missing relevant quantities and format-specific values stay absent. The manual row helper's automatic defaults are explicitly cleared for AI additions. Applying an incomplete draft requires acknowledgement; the coach can then fill the missing fields in the existing builder. Proposed defaults and values without supporting evidence require separate approval. Exact time/distance unit conversions and explicitly supplied text do not require an extra approval. Unverified paraphrases and different quantities still do. A new single continuous timed warm-up is recorded as one set only when its explicit instruction and the catalogue's time logging contract agree; the preview shows that representation. Repeated or multi-stage warm-ups and existing set counts are not converted to one set. Missing RPE/rest is not flagged for that continuous warm-up, between-set rest is not flagged for a single set, and numeric RPE is not requested when that row preserves an explicit zone prescription. No RPE is inferred from Zone 2. Explicit total/alternating repetition requests are blocked when the selected exercise logs repetitions per side. Coach review and Apply remain required for every proposal.

Edits reuse `TrainingDocument`, `TrainingRow`, `LibraryExercise`, `manualExerciseRow`, `editPrescription`, `validateDocument` and `compactDocument`. Existing prescriptions retain unknown metadata. Conditioning retains its structure and movement metadata, including loading conventions. Existing templates are materialized from their effective prescription when edited. Unaffected sessions and the saved baseline remain unchanged.

## Endpoint and privacy

`POST /api/admin/vip-clients/[userId]/training/assistant`

- Uses `authorize()`, `checkId()` and `getClient()` before reading a programme, exercise catalogue or calling the provider.
- Uses native server-side fetch, `OPENAI_API_KEY`, the Responses API, `store: false` and a strict JSON Schema. No new package dependencies.
- Uses `gpt-6.1-terra`, verified as supporting Responses and structured outputs in the current [model documentation](https://developers.openai.com/api/docs/models/gpt-6.1-terra). The `text.format` JSON Schema contract follows the current [Structured Outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs), checked on 2 December 2026.
- Only the coach's instructions, target week/session, programme style and projected programming fields from the selected session reach the model. Account IDs, client names/emails, programme/profile identifiers, dates, workout history and catalogue records are not sent. Row references are local `r0`, `r1`, etc. Coaches are reminded to exclude personal information from their text.
- Input is bounded to 200 KB, instructions to 12,000 characters and session context to 100 rows. Provider timeout is 60 seconds; preview output is capped and validated again at runtime. Failures, refusals, truncated responses, malformed values and unknown fields fail safely without changing the draft or exposing upstream errors/credentials.
- The only database operations are reads. Workout protection and saved programme version are checked before and after generation and again by a read before Apply. The existing transactional Save workflow provides the final publishing-time protection.

## Concurrent editing and supported scope

A preview captures client, week, session, local revision, saved revision, saved version, replacement mode and the compact document content. Any change invalidates the preview. The atomic draft-store update checks this capture again after Apply's asynchronous activity read. Navigation cancels pending work. A failed request never restores an old document.

Supported initially: Strength & Conditioning and Bodybuilding, one session per request; exercise additions/updates/removals, fixed targets, duration/distance, loading/tempo/notes, and the existing steady, interval, rounds, AMRAP, EMOM and for-time conditioning representations.

The follow-up compatibility review found that the retained VIP publishing resolver collapses exercise ranges to exact numbers or leaves no exact duration/distance logging target. Range proposals remain visible but are blocked from Apply until the coach supplies exact targets. RPE precision beyond one decimal is also blocked. Existing higher-priority mobile target/load aliases that conflict with an edit require an explicit remove/add proposal, preserving existing logging metadata until the coach rebuilds the row. These restrictions avoid changing the existing backend or Flutter contracts.

Conditioning summaries are rebuilt from the current structure, including movement doses, rounds, work/rest, duration/cap and RPE; otherwise mobile summaries can show only a format name or old prose. Retained conditioning prose requires approval against changed targets. Calorie amounts must agree with their movement targets. See [the follow-up audit](VIP_AI_PROGRAMMING_REVIEW.md) for evidence, corrections and current verification results.

Functional Longevity, Fat Loss and specialised logging contracts are explicitly unsupported by the assistant. They keep their manual editing workflow. Requests spanning other sessions or requiring structures the current generic conditioning editor cannot preserve (for example multi-stage conditioning or fractional-minute total caps) must be reported as unsupported. Existing conditioning format changes and exercise replacements require explicit remove/add proposals, rebuilding the relevant logging contract. The catalogue scan is bounded to 10,000 active records per preview and fails closed if that bound is exceeded.

## Files

Created:

- `src/app/admin/vip-clients/ProgrammingAssistant.tsx`
- `src/app/api/admin/vip-clients/[userId]/training/assistant/route.ts`
- `src/lib/vipCoaching/programming.ts`
- `src/lib/vipCoaching/programmingSchema.ts`
- `src/lib/vipCoaching/programmingLibrary.ts`
- `src/lib/vipCoaching/programmingServer.ts`
- `tests/vip-programming.test.mjs`
- `tests/vip-programming.browser.cjs`
- This document.

Modified:

- `src/app/admin/vip-clients/TrainingEditor.tsx` — panel integration and programme-style-aware library searches.
- `src/app/admin/vip-clients/TrainingEditor.module.css` — responsive panel, comparison and review styles.
- `src/lib/vipCoaching/trainingServer.ts` — direct ordinary library search; specialised contracts retained.
- `tests/vip-training.test.mjs` — supplies the library dependency to the existing isolated module loader.
- `tests/vip-training.browser.cjs` — identifies the second session by its navigation position, avoiding an outdated “Session 2” label when the editor displays a weekday.

## Validation and local testing

The following records the initial implementation run. The [follow-up review](VIP_AI_PROGRAMMING_REVIEW.md) contains the newer verification results and the four-suite root-cause analysis.

- Complete Node suite: **730 passed, 0 failed, 0 skipped**, including 54 new assistant tests.
- Production build: **passed** (Next.js 16.4.6 / Turbopack), including the dedicated assistant route.
- TypeScript and ESLint scoped to affected implementation files: **passed**.
- Assistant browser coverage against the production build: **passed**, including widths 1440, 390 and 320; desktop and mobile screenshots inspected.
- Existing VIP training browser regression: **passed**, including FL/Fat Loss retained contracts, locked history and publishing protections.
- Existing VIP coaching and newsletter editor browser regressions: **passed**.
- Four other existing browser regressions **failed** in areas outside this change: management portal (retry button detached during click), webinar editor (management heading did not become visible), consultation (initial signed-out admin navigation expected `/login` but now displays consultation sign-in in place), consultation design (expects the earlier disabled “Redeem invitation · coming soon” button). Their product code was not changed by this task. Exact logs are retained under the corresponding `tmp/vip-programming/<suite>/results.log` paths. The follow-up audit reproduces these issues without the assistant. This is not an all-green full browser run.
- The isolated consultation connected-workflow and registration runs were attempted but could not start their temporary PostgreSQL databases because the host exhausted its System V shared-memory limit (`shmget: No space left on device`). The connected-workflow run also failed when retried alone. Their corresponding Node tests pass. No host-wide memory settings or unrelated database processes were changed.

Provider responses and database operations in the automated assistant tests are synthetic. No paid live-model request or real client programme publication is part of verification. Logs and synthetic screenshots are in `tmp/vip-programming/`.

Run the complete Node suite and production build:

```sh
node --test tests/*.test.mjs
npm run build
npm run start -- --hostname 127.0.0.1 --port 4381
```

In a second terminal, run the browser test with Playwright and Chrome available on the host:

```sh
PLAYWRIGHT_MODULE=/path/to/playwright \
CHROME_EXECUTABLE='/path/to/chrome' \
VIP_BASE_URL=http://127.0.0.1:4381 \
node tests/vip-programming.browser.cjs
```

The browser test intercepts every API and external request and uses synthetic client/programme records. It checks preview/discard, missing and ambiguous resolution, draft-only application, API failure recovery, editing during generation, stale previews, new completion activity, preserved sessions, explicit publishing through a mocked Save, and desktop/mobile layouts. The existing VIP browser regressions accept the same environment variables.

For manual AI testing, use a local server configured for a **staging** Supabase project, its existing administrator allowlist and a designated staging client, plus server-side `OPENAI_API_KEY`. Open VIP Clients → the staging client → Training Programme, create/select a Strength & Conditioning or Bodybuilding draft and choose a week/day. Enter actual library names and explicit targets, generate, resolve flagged names, review proposed values and Apply. Confirm that only the local draft changes. No new database migration is required; the existing VIP programme-read/library/publishing infrastructure must already be installed. Do not use a production-connected local configuration to test Save.

## Refinements after the owner-confirmed live smoke test — 2 December 2026

The owner confirmed the genuine OpenAI Monday workout transferred correctly before this refinement. This subsequent verification uses synthetic provider/catalogue fixtures and local browser services; it does not claim a second live OpenAI request or physical-device test.

Seven existing files changed, with no new application files or dependencies:

- `src/lib/vipCoaching/programming.ts`: conservative spelling/equipment matching, exact time/distance conversion evidence (including decimal boundaries), compatible continuous warm-up representation, relevant missing-value checks, and new-session preview metadata.
- `src/lib/vipCoaching/programmingServer.ts`: interpretation prompt preserves explicitly supplied warm-up effort/rest and zone instructions, with precise source evidence.
- `src/app/admin/vip-clients/ProgrammingAssistant.tsx`: compact new-session preview and expandable resolved identities; existing-session comparisons and coach Apply remain.
- `src/app/admin/vip-clients/TrainingEditor.module.css`: assistant-scoped compact layout styles.
- `tests/vip-programming.test.mjs`: seven new targeted cases covering matching, conversions, assumptions, timed warm-ups, zone intensity and the complete Monday workout.
- `tests/vip-programming.browser.cjs`: compact preview, converted prescriptions, one-set warm-up, Zone 2, existing-change review and draft-only transfer checks.
- This document.

Final verification:

- **750 Node tests passed**, including all 73 assistant tests; zero failures or skips.
- **Production build and scoped ESLint passed.** `npm run build -- --webpack` ran against an isolated copy of the final source, with synthetic Supabase configuration and a local font-response fixture. No repository environment files or credentials were copied.
- **Four browser suites passed:** VIP programming, VIP training, VIP coaching and newsletter editor. The assistant suite also passed against the final rebuilt source, at 1440/390/320 widths. Desktop and mobile compact-preview screenshots were inspected.
- **Four retained SQL resolver cases passed in memory:** the warm-up remains `sets:1, duration_seconds:300`, without invented reps/RPE/rest; all three prescribed lift doses survive the existing resolver. Conditioning retains ten minutes, the library movement ID and Zone 2 in its mobile summary/instructions.
- **Four unrelated browser suites failed**, detailed below. No unrelated feature or test was altered to change these results.
- **Two isolated consultation suites could not start:** both `scripts/test-consultation-isolated.py` and its `--registration` mode failed at `initdb` with `shmget: No space left on device`, including retries outside the sandbox. This is exhausted host System V shared-memory capacity, not production database activity or disk capacity. Host settings and unrelated processes were left alone.

| Suite | Exact failure in this run | Cause / scope |
| --- | --- | --- |
| `management-portal.browser.cjs:186` | `locator.click: Timeout 15000ms exceeded`; “Try again” detached during click | Previously reviewed obsolete retry mock; it does not model the current VIP access endpoint. Portal implementation and test unchanged by this refinement. |
| `webinar-editor.browser.cjs:196` | Expected `state.unexpected` to be empty; received `Unexpected service path /storage/v1/object/public/vip-webinar-thumbnails/My-Training-Philosophy.mp4` | This run progressed beyond the earlier auth-bootstrap failure and reached the final assertion. The existing preview renders that video in `PostWorkoutSalesMedia.tsx:101`; the shared fixture permits only PNG/JPEG/WebP storage paths at `management-portal.browser.cjs:46`, then aborts the MP4 at line 70. Both were unchanged at the start of this task. No real storage request was sent. |
| `consultation.browser.cjs:50` | `page.waitForURL: Timeout 15000ms exceeded`; expected `/login`, stayed at `/admin/consultations` | Obsolete redirect expectation; the existing consultation sign-in renders in place. |
| `consultation-design.browser.cjs:34` | `locator.isDisabled: Timeout 15000ms exceeded` waiting for `Redeem invitation · coming soon` | Obsolete assertion for a removed button. |

Evidence: `/private/tmp/vip-ai-refinements-jkrbt5vd/` contains `final-node-tests.log`, `final-build.log`, `final-lint.log`, `browser-results.json`, `final-browser-results.json`, per-suite `results.log` files/screenshots, `mobile-resolver.json` and `scope-check.json`. The scope check confirms only the seven listed files changed under `src`, `tests`, `scripts` and `docs`; final build/test source matches the checkout. The passing browser suites use intercepted external requests and fictional records. No production data, catalogue records, authentication code, backend functions, Flutter code or publishing workflow changed. No deployment occurred.

Local reproduction: use the Node/build/browser commands above. The preserved isolated harness can also be rerun with `python3 /private/tmp/vip-ai-refinements-jkrbt5vd/run-browsers.py --final` for the final assistant build, or without `--final` for the full eight-suite browser run. Continuous warm-up inference is deliberately limited to an explicit single warm-up and compatible time logging; uncertain/repeated structures remain for coach resolution. Unsupported ranges and specialised programme restrictions are unchanged.
