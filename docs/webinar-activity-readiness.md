# Post-Workout Nutrition Masterclass · production readiness

> Historical review evidence. The combined release supersedes the standalone rollout instructions below. Use only [the combined migration](../supabase/migrations/20270102050455_combined_marketing_analytics.sql). Both feature flags share one collector. To stop collection, disable both flags and redeploy, or restore the previous deployment. Retain the tables and expiry job.

**2 January 2027 · Awaiting approval.** The webinar candidate is ready for review. It has not been deployed. No production migration, test signup or progress change was performed.

| Release reference | Value |
| --- | --- |
| Branch | `review/website-behaviour-20270102` |
| Original release used for comparison | `fe8081d` |
| Recovery checkpoint | `7c926d2` on `recovery/webinar-20270102-0735` |
| Participant tracking | `18e22a6` |
| Tested candidate | `ca2219dbb62fc38e6b0d0f4934480596f82002b0` |
| Website | `elite-pocket-pt-landing` |
| Main Supabase project | `bbxhhjyvzwkddazcioqr` |

The 28 changed files matched the isolated candidate byte for byte. Use a clean export of the tested commit for review. The development worktree also contains ongoing landing-page and commercial edits outside this candidate.

## What the administrator sees

Open [Admin → Webinars](https://www.elitepocketpt.com/admin/webinars) and expand **Post-Workout Nutrition Blueprint · Registrations and progress**. After release, the directory will filter by customer, QA or internal/excluded records. Search by name or email and select **View lesson activity**. A member who accessed the course without a registration has a separate account row. Registration totals count distinct registration rows across devices.

A read-only application of the proposed classification to production at 08:26 Dubai time returned these figures.

| Cohort | Registrations | Started | Completed |
| --- | ---: | ---: | ---: |
| Customers under the proposed rules | 5 | 5 | 1 |
| QA | 2 | 2 | 2 |
| All | 7 | 7 | 3 |

Both historical QA records matched original test campaign evidence and the earlier production receipts. The migration stores their registration IDs privately so the labels survive expiry of those touches. It also recognises future QA campaign evidence, reserved test domains and dedicated addresses using a `+eppt-qa` or `+eppt-qa-…` suffix. Use a dedicated QA address for every future test. Internal contacts and accounts ineligible for reporting are excluded separately. An unmarked test may still look like a customer. A browser test flag suppresses measurement for that session and cannot reclassify an existing customer.

| Feature | Verified local behaviour |
| --- | --- |
| Registration and progress | The original signed registration cookie or entitled account identifies the learner. Repeat devices retain independent saved positions. |
| Lesson views | Opening or revisiting a guided lesson records a view. Prior views are never inferred from progress. |
| Video engagement | Play, autoplay, errors and 25/50/75/100% milestones use played media ranges. A seek or ending alone cannot establish completion. The summary shows the highest milestone for the primary video. The history distinguishes video slots. |
| Quiz attempts and results | Opens and retries, submissions, correct count, graded total and pass or retry are visible. Scores come from the existing browser grader. No selected answers, answer keys or question text are sent to the collector. |
| Completion | The existing ordered section IDs or member cursor remain authoritative. Completion is independent of playback. A browser event cannot unlock a lesson. All seven saved lessons set the existing completion timestamp. |
| Admin reporting | Customer totals use the same versioned report in Webinars and Marketing. Detail is requested per participant, with seven lesson summaries and 50 events per page, newest first. |

Engagement is optional, requires consent and is limited to the last 30 days. Missing observations can reflect opt-out, age, network loss or an older course session. These observations are self-reported from the browser and are unsuitable for certifying attendance. Saved course progress remains available when measurement is off. Earlier attempts, scores and watch time cannot be reconstructed.

## Verification evidence

| Check | Result |
| --- | --- |
| Production schema preflight | Read-only. Checked required column types, primary key, private schema usage, cron availability, new object names and the original registration migration. No conflicting activity tables, new RPCs or expiry job found. |
| PostgreSQL 17.11 | Passed in an isolated Unix-socket database. Rehearsed the original registration migration, shared website proposal and webinar migration with synthetic data. Registration, progress and member rows were identical across the migration. |
| Data security | Passed. RLS enabled, direct table grants denied to anonymous, authenticated and service roles. Only the service role and trusted owners can execute private reporting and writing functions. Browser calls use the existing admin role check or verified learner session. |
| Integrity | Passed. Replayed batches, changed learner in a visit, invalid key, member isolation, two devices, stale saves, QA filters, activity paging, withdrawal, 30-day visibility and cascading deletion were exercised. Replays produced no extra attempt. |
| Chrome and compiled Next.js routes | Passed. Seven lesson views and saves, real local video playback to 100%, a failed quiz, successful retry, five graded passes, two ungraded completions, resume on reload and a 390 px admin view. Verified opt-out, rejected malformed payloads, wrong origin, Global Privacy Control, anonymous and non-admin access. |
| Rollout controls | Passed. Webinar-only consent was issued and accepted. Homepage events were rejected under that grant even when the wider collector was switched on in the fixture. |
| Next.js 16.4.6 | Production Webpack build passed with cached fonts and fixture configuration. All 99 static pages generated. Standalone TypeScript and changed-file ESLint passed. |
| Focused regressions | 316 passed, 0 failed, 0 skipped. |
| Full top-level Node suite | 1,084 of 1,089 passed on both the release baseline and the candidate. The five failing test names matched exactly. |

The five existing failures concern guest checkout, webhook delivery and booking windows in `tests/manual-fulfilment.test.mjs` at lines 350, 434 and 471 and `tests/website-only.test.mjs` at lines 210 and 230. Their scope is outside this webinar change. The full website suite remains red.

The browser ran a local production build, fixture course media and a loopback Supabase interface backed by disposable PostgreSQL. The compiled collector handler received simulated same-origin requests to exercise its production origin checks. The deployed Vercel runtime, real participant sessions, real mail and the hosted cron scheduler were not exercised. The database fixture substitutes a no-op scheduler. Physical deletion runs hourly under the proposed job, with the 30-day and withdrawal cutoffs enforced directly in the report.

## Approval and cutover

1. Review the shared [website behaviour proposal](sql/website-behaviour.proposed.sql) and [webinar migration](../supabase/migrations/20270102034000_post_workout_activity.sql) together. The proposal includes the recovered marketing functions and expiry job. It lives outside the migrations folder. The webinar migration depends on it. Do not run a blanket migration push.
2. After approval, compare the registration, progress and completion counts again. Confirm a recoverable database backup and inspect deployed migration history. Apply the shared proposal once if absent, then the webinar migration on the main project. Preserve `20261228133310_post_workout_webinar`, which matches the existing local `20261228123500` file. Never replay that earlier migration.
3. Check the service-only RPC grants, cron job, production report cohorts, and unchanged original rows. Use the exact reviewed application revision. Keep `WEBSITE_BEHAVIOUR_ENABLED` off for a webinar-only rollout. Use `WEBINAR_ACTIVITY_ENABLED=true` with the existing `MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED=true`, acquisition controls and signing credentials. No other page needs the wider behaviour switch.
4. Verify a dedicated QA registration, consent, quiz retry, video milestones, seven saved lessons, admin filters, mobile history and withdrawal after approval. Confirm customer totals have not increased from QA. A new QA account or email delivery requires an approved test mailbox.
5. To stop collection, disable the webinar flag and keep the wider switch off. If application rollback is needed, restore the preceding Vercel release. Retain registrations, progress, the new tables and the expiry job. The previous admin interface includes QA in its unfiltered totals.

### Implementation and reproducibility

- [Learner events](../src/app/vip-webinars/%5Bslug%5D/page.tsx), [website observer](../src/lib/marketing/observeWebsite.ts), [event validation](../src/app/api/marketing/behaviour/route.ts) and [learner resolution](../src/lib/webinarActivity.ts).
- [Admin directory](../src/app/admin/webinars/_components/BlueprintRegistrations.tsx), [participant detail](../src/app/admin/webinars/_components/ParticipantActivity.tsx), [protected report](../src/app/api/admin/webinars/registrations/route.ts) and [marketing summary](../src/app/api/admin/marketing/business/route.ts).
- Existing tables `webinar_access.registrations`, `webinar_access.progress` and `public.vip_webinar_user_progress` stay intact. New tables are `marketing_attribution.website_activity`, `webinar_access.activity` and `webinar_access.qa_registrations`. New webinar entry points are `public.post_workout_activity_v1` and `public.post_workout_report_v2`. The v1 progress and registration routines are unchanged.
- [Database rehearsal](../tests/webinar-activity/verify.mjs) and [browser rehearsal](../tests/webinar-activity/browser.mjs) use [local setup](../tests/webinar-activity/database.mjs) and roll back all fixture rows. Use a fresh private PostgreSQL 17 socket named `/private/tmp/eppt-webinar-checks.<random>`, port 55913, via `WEBINAR_TEST_SOCKET`. Build the isolated checkout using `next build --webpack`, public Supabase URL `http://127.0.0.1:46231`, a fixture anon key, individual attribution and webinar activity enabled, and wider behaviour disabled. The browser test uses Playwright, headless Chrome and FFmpeg. Set `PLAYWRIGHT_MODULE` and `CHROME_EXECUTABLE` to the host tools. Run each script with Node. No production environment file is needed.

| Reviewed SQL | SHA-256 |
| --- | --- |
| Shared proposal | `02205375baa57791959f3ee9173756857b3b5b752593e3179b42cd83cb5639b7` |
| Webinar migration | `9e702de00405b29f095cb6acbc69277bf9b16a7888a7a487aab010f53f928224` |
