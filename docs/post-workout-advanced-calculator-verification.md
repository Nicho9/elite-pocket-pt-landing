# Protein teaching and advanced recovery calculator — local verification

24 November 2026. Implementation complete locally; no deployment or publication.

## Implemented scope

The earlier protein-subsection redesign and the subsequent Section 6 upgrade are both complete. All changes are presentation-only for `post-workout-nutrition`.

- Section 3 content block `154f1a98-2cb5-4bdf-9b60-99fafb818ce7`, inside section `4b0373cd-000f-4475-9615-3ed3b2b34170`: numerical reference feature, three worked cards, accessible floating-interval SVG, independent interactive example, six-factor grid, research spotlight and complete Coach Mike coaching application. The original 25 paragraphs, numerical values, caveats and sequence remain. The existing Trommelen reference is also shown beside its research feature; the original reference list remains intact. Exact slug, section and content IDs scope the renderer. Unexpected source structure falls back to full original prose.
- Section 6 `00805478-28a2-4fc3-9e97-08fbe62cdf10`: sequential Details / Recovery targets / Understand your prescription stages; compact nine-input grid; protein/carbohydrate/hydration results; all existing dynamic explanations; evidence-linked amino-acid teaching. No new inputs, persistence or analytics were added.
- Routine daily carbohydrate targets are **not active**. The [scientific proposal](post-workout-carbohydrate-proposal.md) and [numerical review fixture](post-workout-carbohydrate-proposal.json) are documentation only, with no runtime import or activation switch. Owner approval is required before a future implementation.

## Exact files changed by this work

Existing files modified:

1. `src/app/vip-webinars/[slug]/page.tsx` — exact-ID protein-block renderer and adjacent existing citation; no access, grading or progression edits.
2. `src/app/vip-webinars/_components/PostWorkoutNutritionCalculator.tsx` — three stages and education integration; existing controls, validation and evaluator retained.
3. `src/app/vip-webinars/_components/PostWorkoutWebinar.module.css` — scoped calculator layout/typography only.
4. `tests/post-workout-nutrition-calculator.test.mjs` — ten additional tests, component imports and updated layout expectations; content comparison handles whitespace around semantic inline punctuation.

New files:

5. `src/app/vip-webinars/_components/PostWorkoutProteinRequirements.tsx` — subsection renderer, source guard, graph and worked-example interaction.
6. `src/app/vip-webinars/_components/PostWorkoutProteinRequirements.module.css` — isolated subsection styles.
7. `src/app/vip-webinars/_components/PostWorkoutRecoveryEducation.tsx` — sourced EAA/leucine/BCAA and recovery education, without calculations.
8. `docs/post-workout-carbohydrate-proposal.md` — scientific and operational proposal requiring approval.
9. `docs/post-workout-carbohydrate-proposal.json` — inactive ranges and 82 kg arithmetic examples for testing.
10. `docs/post-workout-advanced-calculator-verification.md` — this report.

Pre-existing unrelated working-tree changes were preserved.

## Numerical and content preservation

`src/lib/postWorkoutNutritionCalculator.ts` is byte-for-byte unchanged from the pre-task snapshot (SHA-256 `8f473ab05cb6eec45fa5471b7b96916ddaee9a68ef3636f37e55cb0a5cfd2888`).

| Check | Verified result |
| --- | --- |
| Protein reference | 0.25–0.40 g/kg per feeding, existing whole-gram rounding |
| 60 / 80 / 100 kg examples | 15–24 / 20–32 / 25–40 g; both original multiplication lines retained for each |
| SVG intervals | Exact floating intervals on a common linear 0–50 g axis, not bars starting at zero |
| 82 kg routine recovery | Protein 21–33 g; no daily or hourly carbohydrate number |
| 82 kg demanding mixed session, 60 min, RPE 7, <4 h turnaround | Protein 21–33 g; existing conditional 82–98 g/hour carbohydrate |
| 80 kg baseline | 20–32 g; demanding rapid recovery still 80–96 g/hour |
| Brief intense / low-intensity / long turnaround | Existing conservative classification and qualitative advice unchanged |
| Amino-acid education | Approximately 2–3 g leucine is a qualified educational reference within a feeding; no personalised dose or supplement requirement |
| Curriculum | All 7 sections, 51 blocks, 18 question records, approved media and references preserved in the content-integrity regression |

The protein lesson and comprehensive calculator have separate local state. Changing the worked example to 100 kg leaves the calculator's 82 kg entry and results unchanged.

## Before/after layout measurements

Real Chromium, local production builds, 1,000 px viewport height, same approved-content fixture and 82 kg routine recovery inputs. Values measured from DOM bounding rectangles. Results context has moved into Stage 3, as requested. “Primary results end” measures the bottom of the results region from the calculator top. “Results start” makes the effect of the new sequential ordering explicit.

| Width | Primary results end: before → after | Results start: before → after | Whole calculator height: before → after | Horizontal overflow |
| --- | --- | --- | --- | --- |
| 1440 | 1642 → 1316 px (19.8% less) | 279 → 830 px | 1835 → 3125 px | None |
| 768 | 2527 → 1803 px (28.6% less) | 1311 → 1053 px | 2745 → 4084 px | None |
| 390 | 3479 → 2737 px (21.3% less) | 1786 → 1668 px | 3780 → 6301 px | None |
| 320 | 3966 → 3030 px (23.6% less) | 1871 → 1777 px | 4318 → 7396 px | None |

At 1440 px, the empty old layout left approximately **638 px** below its short results column beside the form. The new layout has no side-by-side form/results column to create that gap. The input region is now 445 px tall (the old empty form was 984 px). Inputs use 3 columns at desktop, 2 at tablet, and 1 on mobile. Results use 3 columns at desktop and stack at narrower widths.

The first result starts farther down on desktop because inputs now precede results. All primary results finish sooner. **Total calculator height increases** because the new amino-acid education is visible and all existing explanations are retained. This is additional teaching content, not a claim of lower total page height.

Raw measurements: [before](</private/tmp/pwn-advanced-evidence/layout-before.json>), [after and accessibility checks](</private/tmp/pwn-advanced-evidence/advanced-report.json>).

## Browser evidence

Actual screenshots from the implemented local production website; content/API responses isolated, public media requests real. No preview route, access bypass or production registration was added.

| Width | Calculator | Protein subsection | Worked example in use |
| --- | --- | --- | --- |
| 1440 | [Inputs](</private/tmp/pwn-advanced-evidence/calculator-inputs-1440.png>) · [Results](</private/tmp/pwn-advanced-evidence/calculator-targets-1440.png>) · [Full](</private/tmp/pwn-advanced-evidence/calculator-after-1440.png>) | [Full](</private/tmp/pwn-advanced-evidence/protein-subsection-1440.png>) · [Graph](</private/tmp/pwn-advanced-evidence/protein-graph-1440.png>) | [100 kg selected](</private/tmp/pwn-advanced-evidence/protein-interactive-100kg-1440.png>) |
| 768 | [Inputs](</private/tmp/pwn-advanced-evidence/calculator-inputs-768.png>) · [Results](</private/tmp/pwn-advanced-evidence/calculator-targets-768.png>) · [Full](</private/tmp/pwn-advanced-evidence/calculator-after-768.png>) | [Full](</private/tmp/pwn-advanced-evidence/protein-subsection-768.png>) · [Graph](</private/tmp/pwn-advanced-evidence/protein-graph-768.png>) | [100 kg selected](</private/tmp/pwn-advanced-evidence/protein-interactive-100kg-768.png>) |
| 390 | [Inputs](</private/tmp/pwn-advanced-evidence/calculator-inputs-390.png>) · [Results](</private/tmp/pwn-advanced-evidence/calculator-targets-390.png>) · [Full](</private/tmp/pwn-advanced-evidence/calculator-after-390.png>) | [Full](</private/tmp/pwn-advanced-evidence/protein-subsection-390.png>) · [Graph](</private/tmp/pwn-advanced-evidence/protein-graph-390.png>) | [100 kg selected](</private/tmp/pwn-advanced-evidence/protein-interactive-100kg-390.png>) |
| 320 | [Inputs](</private/tmp/pwn-advanced-evidence/calculator-inputs-320.png>) · [Results](</private/tmp/pwn-advanced-evidence/calculator-targets-320.png>) · [Full](</private/tmp/pwn-advanced-evidence/calculator-after-320.png>) | [Full](</private/tmp/pwn-advanced-evidence/protein-subsection-320.png>) · [Graph](</private/tmp/pwn-advanced-evidence/protein-graph-320.png>) | [100 kg selected](</private/tmp/pwn-advanced-evidence/protein-interactive-100kg-320.png>) |

Additional evidence: [desktop amino-acid module](</private/tmp/pwn-advanced-evidence/calculator-amino-acids-1440.png>), [mobile module](</private/tmp/pwn-advanced-evidence/calculator-amino-acids-390.png>), [save failure](</private/tmp/pwn-advanced-evidence/section-6-save-failure.png>), [successful retry/completion](</private/tmp/pwn-advanced-evidence/section-6-complete.png>).

## Verification results

- `node --test tests/*.test.mjs`: **207 passed, 0 failed, 0 skipped** (197 prior tests plus 10 new tests).
- `npm run lint`: passed, no warnings/errors.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed, including Next.js TypeScript and static generation. The initial sandboxed attempt failed only because existing Geist downloads were blocked; the authorized network-enabled rebuild passed. No font/configuration replacement was introduced.
- Chromium at 320, 390, 768 and 1440 px: no horizontal overflow; all nine controls labelled and at least 44 px tall; keyboard Tab sequence and radio arrow-key selection work; visible focus; exact numerical updates; invalid input removes stale results; no daily gram targets; SVG endpoints mathematically correct at every width with labels at least 14 px.
- Scoped computed text-contrast checks: 152–153 visible text elements checked per width; minimum observed ratio **5.18:1**, no failed thresholds. Reduced-motion preference enabled and supported. This is targeted verification, not a complete assistive-technology/WCAG certification.
- Section 6 zero-question completion: keyboard activation, no invented score, visible failed persistence, successful retry, retained inputs/results, Section 7 unlock and focus all pass. [Browser log](</private/tmp/pwn-advanced-completion.log>).
- All original scientific words and references remain in source order (allowing semantic markup around punctuation). Existing quiz scoring, cookies/access, registration, introductory/insulin-resistance flows and subscription checkout regressions pass with mocks.
- Clean Chromium: no JavaScript page errors. The earlier development-log hydration warning involving an extra `xk-pk-bridge` attribute on `<html>` was not reproduced in the isolated browser; no root-layout or unrelated development workaround was applied.

## Remaining review items and isolation

The daily carbohydrate proposal requires owner approval of ranges, context mapping and conditional wording. A single-session questionnaire cannot establish total daily workload; ambiguous situations intentionally have no proposed numerical mapping. No new personalised nutritional prescription is enabled.

Browser checks use approved-content fixtures to avoid writes or access bypasses; they do not claim a live subscriber checkout or production persistence test. No new dependencies or fonts were introduced. Safari, VoiceOver and field performance metrics were not tested.

Pre-task file hashes confirm all existing files outside the four listed modifications remain unchanged (apart from generated build/type-check output). [Protected-file checks](</private/tmp/pwn-advanced-evidence/protected-files.json>) include the calculation library, fixture, quiz review, existing shared presentation/result components, API/access/cookie files, dependency manifests and local configuration. The six quiz revisions were not changed.

No Flutter/app code, app backend, authentication, entitlements, subscription/billing logic, production data, Supabase schema/RLS/records, registration or completion rules were modified. **Nothing was deployed or published.**
