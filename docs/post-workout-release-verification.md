# Post-workout webinar release corrections — local verification

24 November 2026. No deployment or publication. This report covers this task only; pre-existing working-tree changes were retained.

## Image failure and correction

The existing development log contains three `upstream image response timed out for` errors:

- `post-workout-section-2-individual-recovery-infographic.png`
- `post-workout-section-3-muscle-protein-synthesis-infographic.png`
- `post-workout-section-3-hero.png`

Evidence: [original server errors](/private/tmp/pwn-release-evidence/original-image-timeouts.json). Next 16.2.4's installed `image-optimizer.js:942` uses a 7,000 ms upstream fetch timeout and converts this failure to HTTP 504. This identifies the failing delivery stage; it does not establish whether the transient upstream latency originated in the local network or storage service. The URLs and remote-image configuration are valid. All current original files decode successfully.

The former renderer had no error handler or retry, leaving broken images in large grey frames. `PostWorkoutImage` now keeps responsive Next optimisation, retries the identical original URL on error, and bounds a stalled request with a 12-second timeout per delivery attempt. If the original also fails, the aspect-ratio frame collapses into a readable error with keyboard-accessible retry and original-image link. Retry does not alter the source or create alternative artwork. The first hero is eager/high-priority; subsequent images remain lazy until near the viewport. Original proportions, embedded typography and infographic enlargement are preserved.

Real Chromium delivery observations (no mocked image responses):

| Check | Result |
|---|---|
| Original public webinar images | 18/18 decoded; median 485.5 ms, maximum 709 ms |
| Mobile optimiser audit, cache-busting 17 database image URLs | 18/18 HTTP 200; median 1,218.1 ms, maximum 1,954.2 ms; Section 6 retained its existing URL |
| Final mobile/desktop webinar | 22/22 decoded at each width: 18 webinar images plus four genuine app screenshots |
| Controlled HTTP 504 optimiser failure | Original asset rendered successfully |
| Controlled optimiser and original failure | Compact error; keyboard retry restored the real original |

[Original delivery measurements](/private/tmp/pwn-release-evidence/original-source-delivery.json), [mobile requests](/private/tmp/pwn-release-evidence/live-images-390.json), [desktop requests](/private/tmp/pwn-release-evidence/live-images-1440.json).

Local full-journey observations: mobile initial LCP 4,688 ms, desktop 624 ms; initial CLS 0 at both widths. Maximum observed interaction events were 168 ms and 56 ms respectively. These are unthrottled local observations with mixed cache states, not field Core Web Vitals or an INP certification. The mobile LCP observation exceeds the earlier 2.5-second target. Original-image fallback also transfers a larger PNG than successful optimisation. Neither constraint is concealed by a fabricated performance score.

## Quiz review and completion

[The full quiz review](post-workout-quiz-review.md) covers all 18 graded questions and five optional checks, with six exact old/new proposals and rationales. Graded stems, options, keys and passing rules have not been changed. Optional checks keep the existing questions/keys and now include exact source-lesson excerpts, guarded against future source mismatch.

All zero-question sections in this webinar now show **Complete section and continue**, never Take quiz, Check answers or an empty quiz form. They use the same result, completion, unlocking, persistence and retry path as a passed quiz, with no fabricated score. Other webinars retain their original flows. Chromium verified Section 6's keyboard activation, immediate focused result, failed-save message, successful retry, retained calculator inputs/results and Section 7 unlock.

## Section 7 and media inventory

The exact Section 7 UUID remains inside the existing unlocked/access boundary. The existing Coach Mike hero and credentials lead into a genuine four-screen product gallery. Original sales passages remain intact in labelled expandable sections; the existing infographic and its full explanation remain present. One premium membership offer retains **Start your membership — $29 USD/month** and `/#pricing`, with the app-based versus one-to-one distinction visible. All three graded questions remain unchanged.

Reused approved landing-page screenshots, each 1,320 × 2,868:

- `public/hero/Home-PageV2.PNG`
- `public/hero/workout-pageV2.png`
- `public/hero/nutrition-main.png`
- `public/hero/health-dashboardV2.png`

No media assets were generated, edited or copied into the repository. The existing `core-stability-workout-demo.mp4` was visually inspected: it is a physique clip, not the required product/exercise walkthrough. Landing-page hero videos are promotional material, not verified food-logging demonstrations. Recordings in the local demo folder were inspected but were not verified as approved website product demonstrations. None were mislabelled or reused as a substitute.

**Remaining media required** (suggested delivery filenames, currently absent and not requested by the UI):

- `public/webinar-demos/exercise-demonstration.mp4` — approved real Elite Pocket PT exercise demonstration.
- `public/webinar-demos/food-logging-demonstration.mp4` — approved real app food-logging walkthrough.
- Matching poster images and English `.vtt` captions if either contains speech; any personal account/health information must already be approved for public use.

Both slots honestly say **Demonstration video coming soon**, without play buttons or missing-file requests. The reusable media component supports native controls, optional captions, deferred loading and failure/retry when approved sources are supplied. Section 7's existing Coach Mike video placeholder also remains; no substitute presenter video was invented.

## Browser evidence

- [Complete Section 7 — desktop](/private/tmp/pwn-release-evidence/section-7-complete-1440.png)
- [Complete Section 7 — mobile](/private/tmp/pwn-release-evidence/section-7-complete-390.png)
- [Gallery — desktop](/private/tmp/pwn-release-evidence/section-7-gallery-1440.png)
- [Gallery — mobile](/private/tmp/pwn-release-evidence/section-7-gallery-390.png)
- [Membership offer — mobile](/private/tmp/pwn-release-evidence/section-7-offer-390.png)
- [Honest media slots](/private/tmp/pwn-release-evidence/section-7-demos-1440.png)
- [Section 6 completion](/private/tmp/pwn-release-evidence/section-6-complete.png)
- [Section 6 failed-save state](/private/tmp/pwn-release-evidence/section-6-save-failure.png)
- [Image retry state](/private/tmp/pwn-release-evidence/image-failure-retry.png)

The complete seven-section journey passed at 390 and 1,440 px: 18 graded questions, partial-result retry, zero-question completion, unlocking, browser persistence/reload, final CTA, registration-screen navigation and calculator baseline (80 kg → 20–32 g; conditional rapid-recovery 80–96 g/hour). No payment or real registration was submitted.

The showcase additionally passed reflow checks/screenshots at 320, 375, 390, 430, 768, 1024, 1440 and 1920 px. Accessibility checks covered 749 visible text samples with no contrast failures, no heading skips or missing image alt text, 3 px focus outlines, keyboard controls, reduced motion and 200% zoom. This is targeted verification, not a full assistive-technology certification.

All browser image requests used real public sources/Next optimisation. Lesson and registration API responses were isolated using the verified curriculum to prevent production writes. The live database was read only to confirm current content; all seven sections, 51 blocks and 18 questions matched the fixture by ID and educational fields. Authenticated account persistence and access regressions are covered with isolated automated tests, not production-account writes.

## Automated verification and isolation

- `node --test tests/*.test.mjs`: **197 passed, 0 failed, 0 skipped**.
- `npm run lint`: passed.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed.
- `git diff --check`: passed.

One early accessibility browser run exceeded the harness's 12-second startup wait; the rerun with a 30-second wait passed. Initial regression failures for the deliberately removed empty-quiz UI were updated to assert direct completion, and a newly added test's retry callback typo was corrected. No failing final checks remain.

Exact task files:

1. `src/app/vip-webinars/[slug]/page.tsx` — scoped media/showcase integration and shared post-workout completion path.
2. `src/app/vip-webinars/_components/PostWorkoutWebinarContent.tsx` — resilient images, lesson-backed practice feedback, gallery, media slots, disclosures and offer.
3. `src/app/vip-webinars/_components/PostWorkoutWebinar.module.css` — scoped image states and responsive showcase styling.
4. `tests/post-workout-nutrition-calculator.test.mjs` — updated and additional release regressions.
5. `docs/post-workout-quiz-review.md` — approval-only scientific wording proposals.
6. `docs/post-workout-release-verification.md` — this report.

Baseline hashes confirm no changes to calculator algorithms, registration/access APIs, cookies, authentication, subscription/billing logic, environment configuration, existing assets, dependencies or approved fixture content during this task. No app/Flutter/backend files were written. No Supabase records, schema, policies, permissions or publication status were modified. Nothing was deployed.
