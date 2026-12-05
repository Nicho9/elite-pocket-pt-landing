# VIP AI Programming Assistant — follow-up review

Reviewed locally on 2 December 2026. No deployment, production queries/writes, paid model calls, catalogue changes, backend/Edge Function changes or Flutter edits. Only assistant implementation, assistant tests and documentation were changed during this review.

## Four failed browser suites

None is attributable to the assistant based on the controlled comparison. The original failures and their causes are:

| Suite and original assertion | Exact failure | Cause and classification |
| --- | --- | --- |
| `tests/management-portal.browser.cjs:186` | `locator.click: Timeout 15000ms exceeded`; `Try again` resolves, then detaches | **Pre-existing test-fixture mismatch.** The test toggles `state.roleFails`, which fails only the legacy `User.role` mock. VIP access uses `/api/admin/vip-clients/access`; that mock still returns 200. The retry state therefore is not stable or expected. An assistant-disabled focused probe returns the coaching directory with `roleFails=true`, a successful access request, and zero retry buttons. |
| `tests/webinar-editor.browser.cjs:40` | `locator.waitFor: Timeout 15000ms exceeded` waiting for the `Management portal` heading after login | **Pre-existing shared administrator-access bootstrap/timing problem in the local browser environment.** Token and role requests succeed; the portal shell authorizes, but the nested `PortalContent` instance of `useAdminAccess()` remains checking while awaiting Supabase session/access acquisition. Both assistant-enabled and assistant-disabled builds reproduce it before entering the webinar editor. A source-instrumented assistant-disabled probe traces the pending session call and a held/pending browser auth lock. This is not a provider, AI route or VIP editor error. The precise reason the browser lock is delayed is not established; no Supabase/Chrome fix is claimed. |
| `tests/consultation.browser.cjs:50` | `page.waitForURL: Timeout 15000ms exceeded`; expected `/login`, remained `/admin/consultations` | **Pre-existing obsolete navigation assertion.** This is initial signed-out navigation, not a failed sign-out. `ConsultationManagementShell` now renders `ConsultationSignIn` in place when access is `signed-out`. Both builds display the consultation sign-in UI with no protected data requests. |
| `tests/consultation-design.browser.cjs:34` | `locator.isDisabled: Timeout 15000ms exceeded` waiting for `Redeem invitation · coming soon` | **Pre-existing obsolete UI assertion.** The public page now has `Contact about an invitation` and `Consultation registration` links. The disabled coming-soon button no longer exists in either build. |

The four test files and all their product features were left unchanged. Appropriate separate follow-up would update the portal failure mock to the VIP access endpoint, investigate the shared auth bootstrap delay, and reconcile consultation assertions with the current sign-in/registration flows. None requires a VIP AI correction to make its existing assertion valid.

### Comparison method and limits

Two isolated production builds used the same synthetic Supabase URL and intercepted service traffic. One contained the assistant as it stood at the start of this review; the other removed its runtime files and reversed its editor/CSS/library-search integration. All other application source hashes matched. The repository contains substantial uncommitted/untracked pre-existing work, so this is a reconstructed assistant-disabled control, **not a historical Git checkout**.

The four original suite assertions/mocks were unchanged in the copied tests; diagnostic logging was added only to those copies. Fresh full management runs stopped earlier at the same shared portal bootstrap failure as the webinar suite. The original retry assertion was therefore separately investigated with the focused assistant-disabled VIP access probe; it was not reported as an identical full-suite rerun.

Evidence is retained in `tmp/vip-ai-review/`:

- `with-assistant/*/results.log` and `without-assistant/*/results.log`: full suite failures and captured UI/network state.
- `trace-results.log`: source-instrumented auth and focused VIP retry probe, in a disposable assistant-disabled copy only.
- `before-hashes.json`, `with-assistant-hashes.json`, `without-assistant-hashes.json`, `scope-check.json`: source comparison and review change scope.
- Original failures remain in `tmp/vip-programming/<suite>/results.log`.
- Reproduction scripts: `/private/tmp/vip-ai-review.py`, `/private/tmp/vip-ai-trace.py`; workspace location: `tmp/vip-ai-review/workspace.txt`.

## Approved workflow audit

The workflow remains **typed instructions → structured proposal → review/resolve → Apply to existing VIP draft → coach review → existing Save programme publishing**.

The server uses the existing administrator authorization, client ID checks and explicit VIP coaching designation before catalogue/programme access. It makes read-only database calls. The model returns a closed patch schema with local row references, never exercise UUIDs. The UI creates a separate preview; only Apply invokes the existing scoped draft store. Apply does not publish or replace the saved baseline. Save programme remains the only publishing action, through the existing transactional route and lock checks.

Client/week/day identity, local revision, saved revision/version, replacement mode and document contents invalidate stale previews. Activity is read before and after generation and before Apply. Locked or completed existing sessions are rejected, API failures preserve the draft, and unaffected weeks/sessions are retained. Replacement mode creates a new programme draft; it does not edit completed historical workouts.

The Responses API model and `text.format` strict JSON Schema contract were rechecked against the official [model documentation](https://developers.openai.com/api/docs/models/gpt-6.1-terra) and [Responses API reference](https://developers.openai.com/api/reference/resources/responses/methods/create). Server credentials and account identifiers are not sent in provider input; only instructions and projected selected-session programming data are included.

## Matching, prescription and mobile findings

**Exercise matching is preserved.** Unique normalized exact names/display names resolve automatically against real active `Exercise` rows. Partial, duplicate and absent names require administrator resolution. A fabricated selected UUID cannot be applied unless it is an actual returned library candidate. Existing draft IDs are verified too, including retained inactive exercises. Ordinary S&C/Bodybuilding search stays on the lightweight direct library query; it does not expand Functional Longevity configurations.

**Exact scalar prescriptions are preserved in the tested contracts.** Tests cover sets, reps, RPE, rest, time, distance, load text, notes, template materialization and retained movement metadata. Missing fields remain blank in the draft; defaults, conversions and unsubstantiated values require approval. The evidence check is deliberately conservative, but it is not proof that a model understood every natural-language instruction. Coach review remains necessary.

**The review found and corrected actual assistant compatibility gaps:**

1. **Ranges could silently change at publishing.** The retained `resolve_prescription_json_exact` resolves strength `sets_range:[2,4]`, `reps_range:[6,8]`, `rpe_range:[7,9]`, `rest_seconds_range:[60,90]` to 4 sets, 7 reps, RPE 9, 90 seconds, dropping those range keys. Duration/distance ranges leave no exact target for the mobile input. The assistant now keeps the proposal visible but blocks Apply until the coach supplies exact targets. It never chooses a midpoint. RPE values the resolver would round beyond one decimal are also blocked.
2. **Stale higher-priority fields could override edits.** Mobile target aliases and assessed load suggestions can take precedence over `rpe`, `duration_seconds`, `distance_meters` or `load`. Conflicting edits are now blocked with an explicit remove/add rebuilding instruction; existing logging metadata is not silently deleted or rewritten.
3. **Conditioning mobile summary could hide the dose.** Mobile summary code prefers `prescription_line`. The assistant previously populated it with only coach prose, an old line, or a format name. It now deterministically includes the current format, rounds/intervals, ordered movement doses, work/rest, duration/cap and RPE, plus coach instructions. Retained prose is flagged for approval against changed structured targets. An explicit duration/cap edit also updates an existing nested `structure.duration_minutes`, which mobile detail lines prefer over the top-level value.
4. **Calorie target and logged amount could disagree.** A movement target such as “12 calories” previously could be paired with `calories:20`. Apply now rejects inconsistent amounts, units or calorie ranges instead of silently logging a different dose.

These are website VIP-only safeguards. They do not change mobile logging contracts or the retained publishing resolver. Range support therefore remains an explicit limitation, not a completed capability.

The current VIP publishing migration calls the retained resolver at `elite-pocket-pt-backend/supabase/migrations/20261129100000_vip_training_publishing.sql:183`. The mobile contract/reader were inspected read-only in `elite_pocket_pt_frontend/lib/features/workouts/data/models/workout_session_resolved_contract.dart` and `lib/features/workouts/presentation/workout_log_screen.dart` (summary at 6673; detailed target fields at 6884; assessed loads at 6952).

The retained SQL function from `/private/tmp/ept-vip-safety-tp224xnq/fixture.sql` was executed in an isolated in-memory PGlite database. Seven cases confirm supported fixed values survive while ranges collapse or omit exact targets, and RPE 7.25 becomes 7.3. The exact function hash, input/output and provenance are in `tmp/vip-ai-review/resolver-contract.json`. This validates the retained local contract, not a newly queried production database or a physical-device run.

## Files changed in this review

- `src/lib/vipCoaching/programming.ts`: compatibility guards, conditioning summary and calorie consistency.
- `src/lib/vipCoaching/programmingServer.ts`: interpretation instructions for unsupported ranges and updated conditioning prose.
- `tests/vip-programming.test.mjs`: targeted compatibility regressions.
- `tests/vip-programming.browser.cjs`: range blocking and conditioning payload checks through explicit Save.
- `docs/VIP_AI_PROGRAMMING_ASSISTANT.md`: correct supported scope and earlier consultation failure description.
- `docs/VIP_AI_PROGRAMMING_REVIEW.md`: this report, newly created.

## Verification and local reproduction

All service/database/provider traffic in the automated tests is synthetic.

- Complete Node suite: **743 passed, 0 failed, 0 skipped** (`tmp/vip-ai-review/node-tests.log`).
- Final production build, including TypeScript checking: **passed**, `npm run build -- --webpack` (`final-build-webpack.log`).
- ESLint for the changed implementation files: **passed**.
- Final assistant browser test: **passed**, including ambiguous/missing resolution, draft-only Apply, stale generation/preview, API failure retention, activity protection, explicit Save, range blocking, conditioning logging payload and 1440/390/320 widths (`final-vip-programming.log`).
- Existing VIP training and VIP coaching browser suites: **passed** (`corrected-vip-training.log`, `corrected-vip-coaching.log`). VIP training includes retained FL/Fat Loss contracts and locked history. The broad training run initially hit the review harness's 180-second process limit; an unchanged-assertion rerun with a 600-second process limit passed. Diagnostic progress logging exists only in the disposable copied test.
- Existing newsletter editor browser suite: **passed** (`corrected-newsletter-editor.log`), also rerun with a longer process limit after the initial 180-second harness timeout. No newsletter implementation or test assertion was changed.
- Retained SQL resolver: **7 isolated cases passed** (`resolver-contract.json`).
- Four reviewed suites: failures reproduced/classified as above; not an all-green browser suite.

Run the Node suite with `node --test tests/*.test.mjs` and production build with `npm run build`. For a normal local checkout, follow the staging-only manual instructions in `VIP_AI_PROGRAMMING_ASSISTANT.md`. The isolated review copies use `npm run build -- --webpack`: Turbopack rejects their node_modules symlink pointing outside the copy's filesystem root. No application configuration was changed for that harness limitation.

Use `VIP_BASE_URL` for the three VIP browser suites and `PORTAL_BASE_URL` for the four reviewed suites/newsletter. Point these only at a local server, and supply `PLAYWRIGHT_MODULE` and `CHROME_EXECUTABLE` when Playwright/Chrome are provided by the host. `/private/tmp/vip-ai-final-verify.py` reproduces the isolated production build and passing-suite checks without loading repository `.env` files.

Remaining limits: no live model interpretation evaluation, no physical mobile-device run or live publication, one session per request, exact scalar exercise targets only, no specialised Functional Longevity/Fat Loss conversion, no multi-stage conditioning or fractional-minute conditioning caps. Missing values are blank in the local draft; the existing downstream resolver may supply its established load guidance at Save. The four unrelated browser suites are not claimed green.
