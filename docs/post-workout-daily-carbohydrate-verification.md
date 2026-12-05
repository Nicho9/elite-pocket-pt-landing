# Approved daily carbohydrate reference — local implementation

24 November 2026. Implemented and verified locally. No deployment or publication.

## Behaviour

Section 6 now includes an independent daily carbohydrate reference in Stage 2. The participant selects their overall training demand; the selector starts empty. The calculation uses only the existing body-weight value and that explicit choice. It never infers a band from activity, duration, RPE, age, height, goal or recovery window.

| Selected band | Approved reference | Verified at 82 kg |
| --- | --- | --- |
| Light training | 3–5 g/kg/day | 246–410 g/day |
| Moderate training | 5–7 g/kg/day | 410–574 g/day |
| High endurance training | 6–10 g/kg/day | 492–820 g/day |
| Very high endurance training | 8–12 g/kg/day | 656–984 g/day |

Each endpoint is body weight × its selected reference factor, rounded with `Math.round`, matching existing whole-gram conventions. Weight validation uses the existing 30–300 kg guardrails and the same decimal-string parsing. Weight and category changes recalculate immediately. Empty/invalid weight removes any stale daily result. “Clear my entries” also clears the training-demand selection. Reloading clears all calculator inputs, including the new choice.

The output shows the chosen band, g/kg/day factors, prominent g/day result, underlying multiplication and the exact approved educational caveat. It links to [Thomas, Erdman & Burke (2016), Nutrition and Athletic Performance](https://doi.org/10.1016/j.jand.2015.12.006).

Daily reference and rapid glycogen restoration are separately labelled **g/day** and **g/hour**. The existing rapid-recovery calculation, conditions and explanations are unchanged. At 82 kg in the existing rapid-recovery scenario, the hourly display remains 82–98 g/hour regardless of the selected daily band. Values are never added together. The explanation states that hourly refuelling is a timing strategy within overall daily intake, not additional carbohydrate on top of the daily reference.

The new selector is not a prerequisite for the existing protein/hydration/session guidance, quizzes or section completion. It supplies only the new educational daily calculation. No calorie calculation or new physiological multiplier was added.

## Exact files changed in this implementation

Created:

- `src/lib/postWorkoutDailyCarbohydrateReference.ts` — approved bands, independent two-input pure evaluation, shared weight guardrails and rounding.
- `src/app/vip-webinars/_components/PostWorkoutDailyCarbohydrateReference.tsx` — controlled selector, accessible live output, calculation, caveats and citation.
- `docs/post-workout-daily-carbohydrate-verification.md` — this report.

Modified:

- `src/app/vip-webinars/_components/PostWorkoutNutritionCalculator.tsx` — local category state/reset, daily component integration, explicit hourly label and updated explanatory wording.
- `src/app/vip-webinars/_components/PostWorkoutWebinar.module.css` — scoped compact daily-reference layout, responsive stacking and result styling.
- `tests/post-workout-nutrition-calculator.test.mjs` — 11 new tests plus loader and no-selection expectations updated for the approved feature.
- `docs/post-workout-carbohydrate-proposal.md` — approval notice separating the now-approved user-selected bands from the archived, unapproved automatic-classification proposal.

The original proposal JSON remains an archived test fixture and is not imported into runtime. The proposed automatic duration/RPE mapping was not implemented. Pre-existing unrelated working-tree changes were preserved.

## Verification

- `node --test tests/*.test.mjs`: **218 passed, 0 failed, 0 skipped**.
- `npm run lint`: passed without warnings/errors.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed, including TypeScript and generation of all 38 static pages.
- All four bands and all four 82 kg results verified in both automated tests and actual Chromium rendering.
- Weight/category changes, no default category, invalid input, decimal rounding, unit separation, unchanged protein/rapid outputs and reset behaviour covered.
- Keyboard selection works through the native select; visible focus, associated label, polite atomic output announcement, and reduced-motion preference verified.
- Input interactions generated **zero fetch/XHR requests and zero browser-storage writes** during the instrumented browser checks. A new mount/reload starts with an empty category.
- Section 6 completes without selecting a daily category and without fabricating a quiz score. Simulated persistence failure remains visible; retry saves and unlocks Section 7. Existing calculator values survive continuation; progress survives reload while calculator inputs clear. Membership CTA remains `/#pricing`.
- No JavaScript page errors in the final Chromium run.

## Responsive evidence

Real local production Next.js page in Chromium, using approved content/API fixtures and isolated guest progress. Public images load normally. No preview bypass, production signup or production progress write was introduced.

| Viewport | Daily selector/output columns | Horizontal overflow | Selector height | Screenshot |
| --- | --- | --- | --- | --- |
| 1440 px | 2 | None | 49 px | [Actual webinar](</private/tmp/pwn-daily-evidence/daily-in-webinar-1440.png>) |
| 768 px | 2 | None | 49 px | [Actual webinar](</private/tmp/pwn-daily-evidence/daily-in-webinar-768.png>) |
| 390 px | 1 | None | 49 px | [Actual webinar](</private/tmp/pwn-daily-evidence/daily-in-webinar-390.png>) |
| 320 px | 1 | None | 49 px | [Actual webinar](</private/tmp/pwn-daily-evidence/daily-in-webinar-320.png>) |

The result has a measured 12.87:1 foreground/background contrast. The daily reference uses approximately 454 px of vertical space on desktop (including the exact caveat, timing clarification and citation); it stacks on mobile without horizontal overflow. The existing compact input layout is unchanged.

More screenshots: [empty selection](</private/tmp/pwn-daily-evidence/daily-unselected-1440.png>), [light](</private/tmp/pwn-daily-evidence/daily-light-1440.png>), [moderate](</private/tmp/pwn-daily-evidence/daily-moderate-1440.png>), [high endurance](</private/tmp/pwn-daily-evidence/daily-high-endurance-1440.png>), [very high endurance](</private/tmp/pwn-daily-evidence/daily-very-high-endurance-1440.png>), [separate hourly result](</private/tmp/pwn-daily-evidence/hourly-in-webinar-1440.png>).

[Raw browser report](</private/tmp/pwn-daily-evidence/report.json>) · [Automated test log](</private/tmp/pwn-daily-tests.log>) · [Build log](</private/tmp/pwn-daily-build.log>).

## Isolation and limitations

The existing `src/lib/postWorkoutNutritionCalculator.ts` is byte-for-byte unchanged. Pre-task hashes also confirm the webinar page/progression code, registration/access APIs and cookies, quiz fixture and answer data, protein subsection, amino-acid education, dependency manifests and local configuration are unchanged. No new dependencies, API endpoints or infrastructure were introduced.

This is educational daily reference information based on the participant's own choice, not a measurement of glycogen depletion or a clinical prescription. Browser verification is Chromium with fixtures; it is not a live production persistence test or a complete screen-reader/cross-browser certification.

No Flutter/app code or backend, Supabase records/schema/migrations/RLS, authentication, subscription entitlements, billing, registration, quiz records or section progression were modified. **Nothing was deployed or published.**
