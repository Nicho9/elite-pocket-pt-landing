# Elite Pocket PT website behaviour and funnels

> Historical review evidence. The combined release supersedes the standalone rollout instructions below. Use only [the combined migration](../supabase/migrations/20270102050455_combined_marketing_analytics.sql). Both feature flags share one collector. To stop collection, disable both flags and redeploy, or restore the previous deployment. Retain the tables and expiry job.

Owner review · 2 January 2027 · Local only

**Decision requested** — Review the local website changes, the distinct Lesson 1 selection fix and the proposed database objects separately. No production release, migration, feature activation, payment, email, advertising or mobile app change took place. The dashboard opens under Admin → Marketing → Website behaviour & funnels. The screenshots and test counts in the accompanying folder are synthetic. The attribution audit below uses read-only aggregates and creative settings.

The working checkout was on `integration/eppt-website` at `be56b86` with unrelated workshop edits. That branch predates the current consent and commercial code. The local review branch `review/website-funnels-local` starts from verified remote main `fe8081dea42f80a9ca827aa77c27eaebc07924bc`. The patch targets that base. It excludes a separate concurrent branch that stores participant-level quiz results. The original checkout and workshop work remain intact.

## What happened to ad attribution

A read-only check of EPPT’s marketing records for the preceding 30 days found 261 website touchpoints from 199 browser sessions, including QA. Of these, 51 contained an advertising click identifier, five a UTM source, one an external campaign ID and **one an external ad ID**. These are raw acquisition records. They cannot supply an all-visitor denominator or an ad retention rate.

| Landing path | Touchpoints | Click identifier | Ad ID |
|---|---:|---:|---:|
| Homepage, including fragment landings | 153 | 24 | 0 |
| Six-Week Transformation | 6 | 5 | 0 |
| Masterclass registration | 12 | 7 | 1 |

The sample spans a tracking policy change. The older default-enabled records accounted for 251 touchpoints, 45 with click IDs and none with an ad ID. The explicit-consent group had ten touchpoints, six with click IDs and one with an ad ID. History is too sparse to estimate the new opt-in rate.

- EPPT needs the resolved ad ID in the landing parameters. An opaque click token or Facebook referrer cannot reconstruct it. An untagged referral can fall into the organic classification. Many visits have no paid evidence. Vercel only gets approved pageviews with the search string and fragment removed.
- All 50 creative configurations inspected read-only had a separate `ad_id={{ad.id}}` tag. Of these, 18 linked straight to `/#pricing`, 28 to Six-Week and four to masterclass registration. These settings do not reveal which ads delivered traffic or the final URL in an app browser.
- The previous parser read the query only. Fields after `#pricing` are part of the fragment, invisible to the server and missed by that parser. A correctly ordered query already worked. Internal campaign redirects carried simple ad IDs but lost UTM fields and rejected a pricing fragment destination. The Six-Week signup and access shortcuts dropped query strings. The protected masterclass redirect also discarded them. A subsequent ad-only navigation could be ignored in an open tab.
- The patch handles both pricing forms, preserves allowlisted tags on redirects, rejects duplicate or invalid identifiers, recognises a fresh ad-only navigation, and exposes the optional preferences where the visitor can see them when the feature is enabled. The link resolver still controls allowed destinations. Use `/?utm_source=meta&utm_medium=paid_social&campaign_id={{campaign.id}}&ad_id={{ad.id}}#pricing` for future links. No ad was edited.
- The aggregate data cannot establish which mechanism affected a particular historical visit. The next check after approval is a real delivered ad landing with a consenting test browser. Never backfill ad IDs by guessing from source or time.

## Smallest viable extension

1. Keep the existing private route filtering, consent API, signed 30-day browser session, rate limiter, acquisition touchpoints and marketing controls. Behaviour needs an additional unchecked choice. The measurement feature defaults off and requires `WEBSITE_BEHAVIOUR_ENABLED=true` plus the existing individual attribution flag. The Meta choice remains separate. Refusal, withdrawal, unavailable status or Global Privacy Control stop behavioural collection. Renewals do not silently add the new permission.
2. Attach one observer to the allowlisted website routes after permission. Group visits by fixed page, section, control and position. Batch small events for a first-party endpoint. Only enumerated fields, random identifiers, timing offsets, scroll buckets and coarse control positions pass validation. The server derives a two-letter country from the platform or uses ZZ for unknown. No form value, answer, score, private link, full referrer, recording or biometric data is placed in an event. Diary interaction is restricted to named journey controls and a registration start. No map positions for forms, quizzes or diaries. No behaviour events enter Meta, Vercel Analytics or the app.
3. Store eligible batches in the existing private marketing schema. Use the existing reporting eligibility check for identified staff, linked accounts and excluded accounts. Suppress flagged preview and test sessions, including their earlier events. The report rejects revoked sessions. Dashboard access uses the existing admin authorisation, report hook and section navigation. Only aggregate results reach the admin browser.
4. Reuse acquisition event keys to join source, campaign and ad. Where an internal page has no acquisition key, use recent same-session touchpoints within 30 minutes. The first different matched touch ends the funnel window. The selected page anchors the journey. The pricing cohort requires an observed pricing section. Outcomes and steps must occur in the selected Dubai interval. Date bounds include both selected days.
5. Use the existing quiz and save callbacks to observe milestones. A lesson completion follows a successful existing save. Repeat attempts are submissions after the first for a visitor and lesson in the filtered window. Lessons 6 and 7 currently have no displayed quiz. A watched lesson requires its main video to complete. Unique media ranges from the player determine 25%, 50%, 75% and completion once per player. A seek or ended signal alone earns no credit.
6. Distinguish repeated interactions from distinct signed browser sessions at each step. Forms that begin before the first CTA have a separate ordered path. The verified totals include linked outcomes that lack an intermediate event. These totals can exceed the final fully observed path. Click maps use a 20 × 20 grid relative to each named section and separate mobile and desktop layouts.

### Verified outcomes

| Outcome | Authoritative evidence |
|---|---|
| Membership | Exact live checkout, matching member and product, subscription binding and eligible, verified, positive, unrefunded Stripe commercial transaction |
| VIP application | Newly created application confirmed by the existing intake service. Waitlist and duplicate responses excluded |
| Six-Week and VIP purchase | Existing intake order read by reference, matching offer, live checkout, paid state, payment or live subscription, amount and timestamp. Removed orders excluded |
| Analysis registration and completed diary | Existing verified diary record linked by the attribution session, registered and submitted timestamps respectively |
| Post-Workout registration | Dedicated registration linked to the existing matching marketing registration, resource and timestamp |

The browser cannot submit an outcome. The business handlers only attach opaque references after the source confirms creation. Live verification is read-only. The synthetic order, checkout and database adapters exercised the contracts without a live charge, live checkout, real member session or production webhook. No receipt is inferred from a success page, Apple, Google or Stripe click. App purchases remain outside this website funnel.

### Proposed database change

`docs/sql/website-behaviour.proposed.sql` is review SQL outside the migration directory. Existing touchpoints lack section, click, player and quiz milestones. Existing progress stores completion, which cannot reconstruct failed attempts or watched seconds. Reusing Meta delivery for internal analytics would couple two different permissions.

One private table, `marketing_attribution.website_activity`, holds deduplicated session/visit/batch records and server-only evidence references. It has a session foreign key, time and evidence indexes, RLS, no direct client grants, three restricted functions with service-only wrappers for appending, reporting and membership verification, and one hourly expiry job using existing pg_cron. Reporting stops immediately on recorded revocation and excludes data older than 30 days. The hourly job physically removes expired and revoked activity. No changes to progress, attribution records, payment tables, app permissions, auth policies or ad delivery. No new service.

## Lesson 1 discrepancy

The live schema read showed three published questions for Lesson 1. The website at `fe8081d` filtered two immutable question IDs and its regression tests expected a single graded answer. The separate local commit `74fa2e1` restores selection of all three existing questions. The original all-correct evaluator, answer keys, educational content, saved IDs and progression API remain intact. No existing learner is relocked. This selection change warrants explicit review because it differs from the current main branch.

## Controlled acceptance

The browser test used the real website components, consent and collector endpoints, admin access check, SQL functions and reporting code over localhost. The fixture supplies synthetic guest, member and admin identities, a local Supabase-compatible adapter, registration records and an in-memory progress endpoint. The existing course fixture receives a generated five-second video with byte-range support for this test only. PostgreSQL 17 ran in a disposable local socket-only cluster. The test loaded fixture tables and the review SQL inside a transaction, stubbed cron scheduling and rolled everything back. No migration ran against an EPPT database.

| Check | Expected | Observed |
|---|---|---|
| Three tagged homepage pricing links | 3 visits, 3 distinct sessions, 3 pricing entries | 3 / 3 / 3 |
| Chrome desktop query before fragment | Ad 101 retained | 1 visit for 101 |
| Pixel 7 profile, tags after pricing fragment | Ad 102 retained | 1 visit for 102 |
| iPhone 13 profile, campaign redirect to pricing | Ad 103 retained | 1 visit for 103 |
| Six-Week signup and access shortcuts | Both preserve ad 201 and omit an unrelated parameter | 2 of 2 |
| Protected masterclass to registration | Ad 205 retained, unrelated parameter discarded | 1 registration-page visit for 205, parameter absent |
| Same pricing link in two sections | 6 hero clicks and 3 footer clicks from 3 visitors each | 6 / 3, 3 visitors each |
| Hero, pricing and footer seen, including fast taps | 3 visitors each | 3 / 3 / 3 |
| Footer reached on each profile, exit after each visit | 3 visits reached 100%, 3 exits | 3 reached 100%, 2 exits at membership options and 1 at hero |
| Control clicks and privacy-safe locations | 19 clicks, 8 mobile and 9 desktop positions, 2 form clicks unmapped | 19 / 8 / 9 / 2 |
| App Store, Google Play and Stripe CTA | 1 each, 0 purchases | 1 / 1 / 1, 0 purchases |
| Homepage membership funnel | 3 visits → 3 CTA visitors → 1 checkout start → 0 verified | 3 → 3 → 1 → 0 |
| Step conversion, drop-off | 100%, 33.3%, 0% advanced, losses 0 / 2 / 1 | 100%, 33.3%, 0%, losses 0 / 2 / 1 |
| Filter checks | Mobile 2, unknown country 3, campaign 7001 3, source meta 2, missing ad 0 | 2 / 3 / 3 / 2 / 0 |
| Historic dates and missing ad in measured period | Unavailable then true zero | History state then 0 |
| Desktop hero video | Manual 1, autoplay 1, each milestone 1, errors 0 | 1 / 1 / 1 / 1 / 1 / 1 / 0 |
| Lesson 1 seek to 4.75 s of 5 s | 0 milestones even at end | 0 / 0 / 0 / 0 |
| Lesson 1 full replay | Two manual starts including seek test, each milestone once | 2 manual, 1 / 1 / 1 / 1 |
| Lesson 2 invalid media | 1 playback error | 1 |
| Lesson 1, 2/3 then 3/3 | Saves 0 then 1. Reload resumes Lesson 2 | 0 then 1, Lesson 2, no extra save |
| Lesson 1 events | Open 1, watched 1, quiz opened 1, submitted 2, passed 1, completed 1, repeat 1 | 1 / 1 / 1 / 2 / 1 / 1 / 1 |
| Decline, attribution-only, withdrawal | No behaviour traffic after each choice, withdrawn visit excluded | 0 / 0 / 0, withdrawn 0 |
| Staff and QA marker | Neither visit reported | 0 |
| Unauthorised report, non-admin, invalid filter | 401 / 403 / 400 | 401 / 403 / 400 |
| Unexpected field and fabricated purchase | Both rejected | 400 / 400 |
| Duplicate SQL batch and duplicate VIP creation reference | 1 batch, 1 application | 1 / 1 |
| Verified analysis, submitted diary, masterclass registration | 1 each, unverified diary excluded | 1 / 1 / 1 |
| Stripe transaction absent, verified, then refunded | 0 → 1 → 0 | 0 → 1 → 0 |
| Controlled membership, Six-Week, VIP purchase paths | 0 verified when unpaid, 1 each when paid | 0 / 0 / 0 then 1 / 1 / 1 |

**Scope of the samples.** The linked screenshots show the homepage and lesson runs only. The server evidence, payment, registration and refund cases ran separately. Placeholder activity never enters the genuine report.

**Device evidence.** Local desktop Chrome at 1440 × 1024, Android Pixel 7 emulation in Chromium and iPhone 13 emulation in WebKit. The mobile dashboard sample uses a 390 × 844 Chrome viewport. No connected physical phones were available. Mobile profiles exercised the homepage, links and consent. The full quiz and seek sequence ran in desktop Chrome. A local clip cannot test live CDN or native full-screen behaviour. Device labels follow the website's 767 px layout breakpoint. Country resolution from Vercel remains untested locally.

**Regression checks.** The local Next.js webpack build with synthetic configuration and the offline font mock passed. TypeScript and targeted ESLint passed. The selected Node suites passed 407 of 412 checks, including all eight new reporting tests and all 224 calculator and course tests. The five failures reproduced on clean `fe8081d`. Three are in `tests/manual-fulfilment.test.mjs` and two in `tests/website-only.test.mjs`, covering the preceding checkout schedule and fulfilment expectations. They remain open. No payment or fulfilment logic was modified to make those tests pass.

## Limits for the owner

- A signed, consented browser session is a proxy for a visitor. Expiry, cleared cookies, explicit preference changes and different browsers can split one person. A shared browser can combine people. People who decline and activity before consent stay outside the count. Tracking coverage shows retained dates, matched visits and known ad IDs. The total share of all site visitors who consented cannot be inferred.
- Staff must be recognisable by an account, exclusion or a test marker. Unmarked signed-out staff and external test visits can look like customers. Use `eppt_test=1` on a fresh test session. Use the main marketing dashboard's existing exclusion process for internal accounts.
- A section view means visibility. Scroll depth includes jumps. Exit is the last observed section on a navigation or page hide. Failed network sends and a killed browser can lose events. Playback ranges cannot measure attention. A video partly played before consent can undercount on replay. Video and control tables show only observed events. New tracking cannot reconstruct prior clicks or failed quizzes from a completion.
- Only matched outcomes in the same reporting window count. Aborted receipt writes, cross-browser registration, payment after the range or a missing acquisition link can leave outcomes unlinked. The protected intake service was checked against repository contracts and controlled replies. No live intake or Stripe receipt validation was performed. The report limits a query to 20,000 batches and 16 live receipt lookups. Verification failures or excessive receipt volume show unavailable instead of zero. Each visit has a 1,200-event cap.
- Review the first real consented landing, receipt links, country field, performance and retention job after approval. No pre-consent reconstruction, replay service or new paid product is required.

## Reproducing the local checks

Use an isolated checkout with installed website dependencies, PostgreSQL 17, FFmpeg, Chrome and Playwright with WebKit. The QA runner expects the local socket in `/private/tmp/eppt-behaviour-pg17`, port 54679 and a fresh empty cluster. Use a clean temporary directory if that path is already occupied and update the fixture socket accordingly. Keep all test environment settings separate from real site credentials. The existing Next font mock keeps the run offline. In the test checkout, supply only these synthetic values in an ignored `.env.local`.

```dotenv
SB_URL=http://127.0.0.1:43129
SB_SERVICE_ROLE_KEY=synthetic-service
SB_ANON_KEY=synthetic-anon
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:43129
NEXT_PUBLIC_SUPABASE_ANON_KEY=synthetic-anon
NEXT_PUBLIC_SITE_URL=http://localhost:3000
MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED=true
MARKETING_SESSION_SECRET=synthetic-marketing-only-website-fixture-1234567890
WEBSITE_BEHAVIOUR_ENABLED=true
```

```sh
node --test tests/website-behaviour/report.test.mjs
initdb -D /private/tmp/eppt-behaviour-pg17
pg_ctl -D /private/tmp/eppt-behaviour-pg17 -o "-h '' -k /private/tmp/eppt-behaviour-pg17 -p 54679" start
NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$PWD/tests/analysis/fonts.cjs" NEXT_TELEMETRY_DISABLED=1 node_modules/.bin/next dev --webpack -H 127.0.0.1 -p 3000
```

Run `node tests/website-behaviour/browser.mjs` in another terminal. Set `PLAYWRIGHT_MODULE` to the local Playwright package and `PLAYWRIGHT_BROWSERS_PATH` to its engines if needed. The console identifies the iPhone engine. Set `REVIEW_OUTPUT` to an empty screenshot directory. After the run, stop the isolated website server and run `pg_ctl -D /private/tmp/eppt-behaviour-pg17 stop`.

## Exact files changed from fe8081d

The two commits touch 46 files including this report, the proposed SQL and test fixtures.

```text
docs/sql/website-behaviour.proposed.sql
docs/website-behaviour-review.md
src/app/48-hour-analysis/Access.tsx
src/app/48-hour-analysis/diary/Diary.tsx
src/app/48-hour-analysis/diary/Profile.tsx
src/app/48-hour-analysis/page.tsx
src/app/6-week-transformation/Registration.tsx
src/app/6-week-transformation/access/page.tsx
src/app/6-week-transformation/page.tsx
src/app/6-week-transformation/signup/page.tsx
src/app/Home.tsx
src/app/_components/ManualCheckout.tsx
src/app/_components/MarketingCapture.tsx
src/app/_components/MarketingConsent.tsx
src/app/admin/marketing/WebsiteBehaviour.module.css
src/app/admin/marketing/WebsiteBehaviour.tsx
src/app/admin/marketing/page.tsx
src/app/api/admin/marketing/behaviour/route.ts
src/app/api/marketing/behaviour/route.ts
src/app/api/marketing/consent/route.ts
src/app/api/marketing/status/route.ts
src/app/api/stripe/create-checkout-session/route.ts
src/app/go/[code]/route.ts
src/app/privacy/page.tsx
src/app/vip-coaching/IntakeForm.tsx
src/app/vip-webinars/[slug]/page.tsx
src/app/vip-webinars/[slug]/register/page.tsx
src/app/vip-webinars/_components/blueprintCourse.ts
src/lib/commercial/checkout.ts
src/lib/marketing/behaviour.ts
src/lib/marketing/behaviourReport.ts
src/lib/marketing/behaviourServer.ts
src/lib/marketing/browserCapture.ts
src/lib/marketing/consent.ts
src/lib/marketing/landing.ts
src/lib/marketing/navigation.ts
src/lib/marketing/observeWebsite.ts
src/lib/marketing/websiteOutcomes.ts
src/lib/vipCoaching/intakeServer.ts
tests/marketing-presentation.test.mjs
tests/marketing-reporting-states.test.mjs
tests/post-workout-nutrition-calculator.test.mjs
tests/website-behaviour/browser.mjs
tests/website-behaviour/fixture.mjs
tests/website-behaviour/fixture.sql
tests/website-behaviour/report.test.mjs
```
