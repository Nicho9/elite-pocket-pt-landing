# Newsletter audience controls — Lead Developer review

Candidate: `/Users/nicho/elite-pocket-pt-newsletter-audience` (detached worktree).
Base: remote `main`, `46b3b0697b1f102a71f16656acfbf0c43b869701`, verified with `git ls-remote` before editing on 11 December 2026.
No commit, push, deployment, or shared/production database update has been made.
The original landing checkout's unrelated tracked and untracked marketing work was left in place.

## Behaviour

- Default: Date added — newest first, All time.
- Four sorting choices; six registration date choices. All existing filters combine with the date range using AND.
- Filtering, counts and sorting happen over the full directory in PostgreSQL before the existing 50-row pagination. Sorting adds no extra database reads.
- Registration authority remains `newsletter_delivery.contact_rows()` → minimum original `email_list_signup.created_date` per normalized email. No fallback to `updated_date`, an app-account date, or the newest duplicate signup.
- Dubai boundaries: inclusive start midnight, exclusive midnight after the end date. Both custom dates are included, including fractional seconds at the end of the final day. Last 7/30 days include today.
- Relative presets resolve to explicit dates when chosen. The displayed date bounds, saved audience and reopened campaign retain that range; presets do not silently advance while a campaign is being prepared.
- Name ordering uses trimmed, lowercased names; identical sort values use normalized email ascending as the deterministic final key. Missing/blank names sort last in name order; missing registration dates sort last in date order.
- Unknown registration dates appear in All time only. The UI displays “Name not recorded” / “Date not recorded” without inventing data.
- Changing sorting, filters or custom dates resets pagination. Clearing already-default controls keeps the loaded directory visible. Incomplete/reversed custom ranges hide stale counts and disable campaign creation until valid.
- Sorting affects presentation only. Saved audience definitions retain all selected filters and absolute date bounds; the existing eligibility and campaign review paths remain authoritative.
- Existing responsive grid, controls, colours and horizontally scrollable table are reused.

## Required database dependency — proposal only

`docs/sql/newsletter-audience-controls.proposed.sql` is **not a deployed migration**. It must be reviewed and integrated into the backend release process before releasing the website changes. The current database contract rejects date keys and always paginates by email; website-only filtering cannot preserve full-directory ordering and saved campaign targeting.

The proposal replaces exactly these three existing functions:

1. `newsletter_delivery.validate_filters(jsonb)` — accept and validate paired calendar dates.
2. `newsletter_delivery.matches_filters(jsonb,jsonb)` — append the registration-date predicate to the existing filter conjunction.
3. `public.newsletter_directory_v1(jsonb)` — order the complete filtered set, retain full counts, then paginate; return a capability indicator and applied sort.

It does not change `eligible`, `internal_contact`, `contact_rows`, audience saving/resolution, audience summaries, campaign processing, scheduling, workers, delivery infrastructure, commercial/marketing reporting, or organic social analytics. Existing function ownership, security-definer behaviour and ACLs are retained. Existing saved filter definitions remain valid.

The website checks the database capability response so an older database cannot silently return email order under a different sort label. If the website is released without the SQL dependency, the directory reports that the database update is required. Apply/release ordering remains for the Lead Developer to review.

## Exact implementation, proposal and test files

Modified:

- `src/app/admin/newsletter/_components/AudienceManagement.tsx`
- `src/app/admin/newsletter/_components/SavedAudienceDetails.tsx`
- `src/app/api/admin/newsletter/audience/route.ts`
- `src/lib/newsletterAudience.ts`
- `tests/newsletter-audience.test.mjs`

Added:

- `docs/sql/newsletter-audience-controls.proposed.sql`
- `tests/newsletter-audience-controls.py`
- `tests/newsletter-audience-controls.browser.cjs`
- `docs/newsletter-audience-controls-review.md` (this handoff)

Generated evidence is under `output/newsletter-audience-review/`; `manifest.json` lists every evidence file and SHA-256. `candidate.patch` contains the nine review files above (no generated evidence). Ignored local build files and a dependency symlink stay inside the isolated worktree. No dependency manifests or backend source files are edited.

## Verification

- 72 Node tests: audience API validation, all presets, Dubai midnight, date display, invalid/missing values, authentication, saved selection persistence, campaign draft/recovery behaviour, and existing consultation/newsletter consent boundaries.
- 25 focused disposable PostgreSQL checks: all sorts across 138 contacts/three pages; date presets/custom range across pages; microsecond precision; UTC and Los Angeles database sessions; earliest signup versus duplicates/modification; combined filters, counts, exclusions, saved campaign preview, permissions and invalid inputs.
- Production build (Next.js 16.4.6, webpack), TypeScript and scoped ESLint pass.
- 24 unchanged backend audience acceptance checks and 40 unchanged delivery compatibility checks pass with the proposal installed in disposable fixtures. This includes existing exclusions, saved selections, exact preview/approval membership, drift rejection, larger audiences and unchanged delivery/reporting implementations.
- Real Next + PostgreSQL browser acceptance covers all four sorts across three pages, all six date choices, inclusive custom ranges, invalid/partial ranges, all existing filters together, matching/eligible counts, pagination resets, empty and unavailable states, missing data, keyboard access, saved date selection → composer → autosave → reopen, and zero delivery requests.
- Responsive captures: 1440/768/390/320 px. Mobile table horizontal scrolling is exercised; focused mobile captures accompany full-page images.
- `git diff --check` passes. Remote main still matches the starting SHA, and the original checkout has the same tracked/untracked status entries as before the task.

Reproduce from the worktree:

```sh
node --test tests/newsletter-audience.test.mjs tests/newsletter-reliability.test.mjs tests/consultation-newsletter.test.mjs
python3 tests/newsletter-audience-controls.py --browser --regressions
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/lib/newsletterAudience.ts src/app/admin/newsletter/_components/AudienceManagement.tsx src/app/admin/newsletter/_components/SavedAudienceDetails.tsx src/app/api/admin/newsletter/audience/route.ts tests/newsletter-audience.test.mjs
```

The optional `--reuse-build` flag reuses a successful build only when its recorded production-source fingerprint still matches. The final browser pass used this checked build after a transient Chrome startup timeout.

The Python runner requires local PostgreSQL 17, the sibling backend's existing fixture/migration files (override with `NEWSLETTER_BACKEND`), Chrome, and the host Playwright installation. It starts its own temporary database and localhost Next server, and stops both on completion. Browser audience reads and saves use the real Next handler and PostgreSQL functions. Browser authentication and draft persistence are synthetic fixtures; real draft/recovery logic is additionally covered by Node tests. No real email provider is configured, and unexpected delivery requests fail the browser run.

## Limitations

- The database proposal remains unapplied outside disposable tests; this candidate is review-ready, not independently deployable website-only work.
- Browser presentation is checked in desktop Chromium at 1440/768 px and mobile-sized Chromium at 390/320 px. Native iOS Safari/Android devices are not exercised.
- Tests use synthetic contacts and existing backend fixtures, not production audience records. No production connection or email send occurs.
- Name sorting uses the database lowercase operation and explicit `C` ordering; it does not implement language-specific surname/diacritic collation.
