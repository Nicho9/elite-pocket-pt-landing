# Phase 3A implementation and local validation — 27 November 2026

> Commercial correction: nutrition prescriptions, macro targets and individual training recommendations have been removed from the consultation. The earlier validation counts below document the original Phase 3A run. Current correction evidence is recorded in `output/consultation-commercial/validation.json`.

> Final presentation refinement: the report remains ten pages and assessment-only. It uses the unchanged standalone website wordmark (`public/elite-pocket-pt-hero-overlay-cropped.png`), consistent one-decimal mass values, a common zero-based metabolic comparison chart, minute-based durations and an individually labelled RER scale. Method identifiers and development notes are in the technical appendix. Current presentation evidence and changed-file inventory are in `output/consultation-presentation/validation.json`.

To update the public report showcase, first run `node scripts/generate-consultation-sample.mjs`, then `python3 scripts/render-consultation-showcase.py`. The three public PNGs are complete renders of sample PDF pages 3, 5 and 6, with source/output SHA256 provenance. Never substitute an artificial dashboard or real client report. Run `python3 scripts/verify-consultation-pdf.py` and the presentation/browser regressions after regeneration; inspect all ten pages. The existing consultation hero and original branding assets are unchanged.

## Delivered within the approved isolated scope

- Premium `/consultations` public page using existing official photography/branding, AED 499, 40-minute appointment, planned 30-minute Calibre recording, seven-site skinfolds and all three results channels.
- Fifth portal area, independent existing administrator guards, shared navigation/sign-out and consultation overview, empty directory, search, planning, pricing, invitations, delivery and conversions interfaces. No existing subscribers or VIP tags populate consultation records.
- Registration/profile interface with real entry/account creation disabled. Seven separate consent controls; synthetic preview choices persist in memory and all start unselected. The real authenticated client results page is an honest empty state.
- Complete administrator-only synthetic assessment studio: raw skinfolds/additional readings, anthropometry/vitals, all device observations, independent timing/evidence, live body/metabolic calculations, professional interpretation, history, six-section results dashboard, PDF/email previews and disabled approval/release/send actions.
- Full-precision pure versioned engine with independent fixed expectations and malformed/missing/boundary tests. Skinfold sum is independent of body-fat equation eligibility and demographics. Device values are never normalised or reconstructed.
- Comprehensive downloadable sample with embedded Geist, official branding, vector charts, raw observations, scientific references and limitations. Every page is labelled synthetic. Branded complete responsive email template, including separately permissioned summary/attachment/marketing previews. No email is sent.
- Account-scoped memory stores preserve synthetic assessment, consent/email choices and management pricing/planning during section changes, browser-tab switching, auth refresh/revalidation and component remounts. Native reload warning; no plaintext assessment storage and no claim of reload recovery.
- Proposed typed backend contracts and detailed scientific/security/delivery handoff. No new runtime dependency or package-lock changes.

## Local preview locations

The pre-existing developer server on port 3000 was preserved; `/consultations` returned HTTP 200. Administrator previews require the existing administrator login; no bypass or live test account was created.

| Review | URL |
|---|---|
| Public service | http://localhost:3000/consultations |
| Registration interface | http://localhost:3000/consultations/register |
| Portal | http://localhost:3000/admin/portal |
| Consultation management | http://localhost:3000/admin/consultations |
| Assessment studio | http://localhost:3000/admin/consultations/preview |
| Synthetic client dashboard | http://localhost:3000/admin/consultations/preview?view=report |
| Results email preview | http://localhost:3000/admin/consultations/preview?view=email |
| Real client empty state | http://localhost:3000/account/consultations |

Downloadable artifacts: `output/pdf/elite-pocket-pt-synthetic-assessment.pdf`; `output/email/consultation-results-preview.html`. The standalone email embeds its logo and requires no network calls. It includes a synthetic sensitive-summary example; administrator preview defaults remain unselected. These artifacts are fictional and not approved client reports.

## Validation

| Check | Outcome |
|---|---|
| Production build (`npm run build`) | Passed; all existing and new routes compile. Intermittent sandbox compiler stalls were stopped; final build rerun with approved local permissions. No deploy. |
| TypeScript (`npx tsc --noEmit --incremental false`) | Passed |
| Scoped ESLint on consultation files and shared navigation/icon | Passed, zero warnings/errors |
| All unit regressions (`node --test tests/*.test.mjs`) | 454 passed, zero failed; includes 107 consultation/science tests and 347 pre-existing tests |
| Scientific fixtures | Male/female JP7/Siri/indices/MSJ/revised-HB/Cunningham; published HB example; RMR1440 conversion; 4/4/9 and g/kg arithmetic; missing/invalid/population boundaries; ambiguous repeatability; non-finite results; unknown version rejection; independent sum; no substrate normalisation |
| Consultation browser suite | Passed with every service mocked; pricing/duration/disabled actions, signed-out/member guards, genuine-client empty state, no data writes, no real registration, synthetic calculations, auth/tab/remount and temporary-offline preservation, reload prompt/reset, administrator isolation, PDF download and consent-aware email |
| Management portal browser suite | Passed; five cards in required order, administrator/non-administrator routing, safe continuation, access/error/retry/sign-out, existing profiles, coaching independence, newsletter navigation and webinar catalogue |
| Webinar editor browser suite | Passed; all five tabs, content/quizzes/reordering, preview, protected Blueprint, no learner writes/email, auth/tab/reload recovery, concurrent-tab drafts, quota failure and account isolation |
| Responsive checks | Public/admin at 1440/1100/768/390/320; editor/report at 1440/768/390/320; email at 1440/390/320; no page-width overflow. Wide data tables and tab navigation intentionally scroll horizontally. |
| PDF | Generated successfully, 11 pages; every page rendered and visually inspected; embedded Geist verified; raw precision and synthetic labels checked; no private notes or out-of-page text |
| Email | Full desktop/mobile template visually inspected, including footer; no external requests, send calls, attachments or tracking; preview secure links intentionally inactive |
| Preservation | SHA256 comparison of 310 pre-existing files: 306 unchanged; only 4 intentional portal navigation/icon/test changes. All 7 original tracked modifications remain untouched. |
| Whitespace | `git diff --check` passed |

Browser validation uses local production server port 4199, isolated Chromium and the existing service-interception fixture. No tests call real Supabase mutations, email or payment providers. The existing developer server is not stopped. PDF rendering checks use locally available PyMuPDF; no package installation was needed. Browser screenshots and render intermediates are under `tmp/` and are not application assets.

Two defects found during validation were fixed: the shared auth gate remounted the pricing workbench and lost its local values; account-scoped memory now retains them. The email preview's opaque sandbox did not paint reliably in Chromium captures; it now permits same-origin rendering while retaining the no-script sandbox, with escaped report text. A report projection test also protects private notes and calculation versions.

## Remaining limitations and release gates

This is the authorised **synthetic Phase 3A interface**, not a live consultation service. Do not enter the five clients' real health data here. Invitations/redemption, account creation, appointments, server drafts, client ownership/RLS, approval/release, private PDFs, email/outbox, retry/resend, newsletter capture and conversion attribution need backend integration. Current invitation/approval/send controls are disabled; no success is simulated.

Full reload/closure intentionally loses synthetic edits after warning. Secure authenticated encrypted draft persistence and crash/offline recovery remain mandatory before real data. Existing administrator authority must be independently proven non-user-editable before privileged writes. Hosting/processor/legal review, consent versions, retention/deletion and cross-client authorization tests remain outstanding. Modern encrypted attachments are only a contract, not implemented encryption.

Scientific operation still requires approval of the repeatability SOP/caliper limits, applicable populations, preparation/rest/calibration conditions, Calibre source/evidence availability and steady-state protocol. A 30-minute recording alone is not validity evidence. Unknown or insufficient evidence keeps RMR unverified. Historical real-data comparability needs equipment/operator/protocol review beyond version strings. Production PDFs must use immutable approved snapshots; actual long-content and email-client/provider rendering still require staging validation.

**Existing newsletter composer draft-preservation is a mandatory unresolved pre-deployment gate.** Its tab-switch/auth-refresh/reload behaviour was not redesigned or claimed fixed. Existing newsletter routing and unit regressions passed; that is not equivalent to resolving the owner-reported composer issue.

No deployment, backend repository access, Flutter change, SQL, database write, live account, real health-data collection, email or payment occurred. The five appointments have not been imported. Stop for owner visual inspection.

## Related specifications

- `docs/consultation-phase-3a.md`: recoverable owner-approved scope.
- `docs/consultation-science.md`: equations, units, populations, numerical fixtures, protocol distinction and primary references.
- `docs/consultation-backend-handoff.md`: typed aggregate boundaries, secure recovery, release/outbox/delivery, newsletter and UAE review gates.

## Changed and added files

The exact implementation and generated-artifact inventory follows. All paths are relative to `/Users/nicho/elite-pocket-pt-landing`.

```text
docs/consultation-backend-handoff.md
docs/consultation-phase-3a.md
docs/consultation-science.md
docs/consultation-validation.md
output/email/consultation-results-preview.html
output/pdf/elite-pocket-pt-synthetic-assessment.pdf
public/fonts/Geist-OFL.txt
public/fonts/Geist-Regular.ttf
scripts/generate-consultation-sample.mjs
scripts/load-consultation-module.mjs
scripts/verify-consultation-pdf.py
src/app/account/consultations/page.tsx
src/app/admin/_components/ManagementIcon.tsx
src/app/admin/consultations/Consultation.module.css
src/app/admin/consultations/_components/AssessmentStudio.tsx
src/app/admin/consultations/_components/useConsultationWorkbench.ts
src/app/admin/consultations/_components/useSyntheticDraft.ts
src/app/admin/consultations/page.tsx
src/app/admin/consultations/preview/page.tsx
src/app/consultations/Consultations.module.css
src/app/consultations/_components/Fields.tsx
src/app/consultations/_components/ProfileForm.tsx
src/app/consultations/_components/ReportView.tsx
src/app/consultations/page.tsx
src/app/consultations/register/page.tsx
src/lib/consultations/contracts.ts
src/lib/consultations/email.ts
src/lib/consultations/fixtures.ts
src/lib/consultations/pdf.ts
src/lib/consultations/report.ts
src/lib/consultations/science.ts
src/lib/managementNavigation.ts
tests/consultation-science.test.mjs
tests/consultation.browser.cjs
tests/management-portal.browser.cjs
tests/management-portal.test.mjs
tmp/consultation-browser/administration-1100.png
tmp/consultation-browser/administration-1440.png
tmp/consultation-browser/administration-320.png
tmp/consultation-browser/administration-390.png
tmp/consultation-browser/administration-768.png
tmp/consultation-browser/body-editor-1440.png
tmp/consultation-browser/body-editor-320.png
tmp/consultation-browser/body-editor-390.png
tmp/consultation-browser/body-editor-768.png
tmp/consultation-browser/browser-synthetic.pdf
tmp/consultation-browser/calibre-390.png
tmp/consultation-browser/client-empty-390.png
tmp/consultation-browser/email-1440.png
tmp/consultation-browser/email-390.png
tmp/consultation-browser/email-complete-1440.png
tmp/consultation-browser/email-complete-320.png
tmp/consultation-browser/email-complete-390.png
tmp/consultation-browser/email-template.png
tmp/consultation-browser/history-390.png
tmp/consultation-browser/public-1100.png
tmp/consultation-browser/public-1440.png
tmp/consultation-browser/public-320.png
tmp/consultation-browser/public-390.png
tmp/consultation-browser/public-768.png
tmp/consultation-browser/registration-390.png
tmp/consultation-browser/report-1440.png
tmp/consultation-browser/report-320.png
tmp/consultation-browser/report-390.png
tmp/consultation-browser/report-768.png
tmp/consultation-build.log
tmp/consultation-unit-tests.log
tmp/pdfs/consultation-01.png
tmp/pdfs/consultation-02.png
tmp/pdfs/consultation-03.png
tmp/pdfs/consultation-04.png
tmp/pdfs/consultation-05.png
tmp/pdfs/consultation-06.png
tmp/pdfs/consultation-07.png
tmp/pdfs/consultation-08.png
tmp/pdfs/consultation-09.png
tmp/pdfs/consultation-10.png
tmp/pdfs/consultation-11.png
tmp/pdfs/consultation-12.png
tmp/pdfs/final/page-01.png
tmp/pdfs/final/page-02.png
tmp/pdfs/final/page-03.png
tmp/pdfs/final/page-04.png
tmp/pdfs/final/page-05.png
tmp/pdfs/final/page-06.png
tmp/pdfs/final/page-07.png
tmp/pdfs/final/page-08.png
tmp/pdfs/final/page-09.png
tmp/pdfs/final/page-10.png
tmp/pdfs/final/page-11.png
```
