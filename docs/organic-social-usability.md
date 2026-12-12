# Organic Social — approved usability corrections

Completed locally on 12 December 2026. Only the two requested website usability corrections were developed. Backend files and all unrelated existing work remain checksum-identical to this pass's baseline. No commits, migrations, production configuration changes or deployments.

## Changes

- The chart is labelled **Top 6 posts by views**. Each bar uses its publication's stored thumbnail, with the existing unavailable-image fallback. Hover and keyboard focus show the actual publication date (Dubai), exact lifetime views and caption. Date/views remain visible above the scrollable caption. Clicking a bar or thumbnail opens the corresponding existing individual analytics; keyboard Enter works too.
- Marketing section, Organic Overview/Content tab, account, period, custom dates, search, format, sort, undated inclusion and pagination are represented in the URL. Detail identity is also in the URL so Back returns to the content chart. Browser Back/Forward restores the URL's selections rather than replacing them with newer preferences.
- A dedicated tab-local `sessionStorage` preference record restores selections when returning through a plain `/admin/marketing` link. Explicit URL selections take precedence. No administrator/session credentials are read, saved or changed by this navigation code. If preference storage is blocked, URL navigation/refresh/Back/Forward still work; plain-link preference restoration cannot persist without storage.
- Search keystrokes within one edit replace that edit's history entry, allowing one Back step to restore the prior filter. Other selection changes create history entries. The navigation hook reads the actual URL synchronously alongside router updates and does not alter the existing marketing tracking/history observer.

## Exact application files changed

- `src/app/admin/marketing/OrganicSocial.tsx`
- `src/app/admin/marketing/page.tsx`
- `src/lib/marketing/navigation.ts` (new)

Focused verification files:

- `tests/organic-social/navigation.test.mjs` (new)
- `tests/organic-social/usability.browser.cjs` (new)
- `tests/organic-social/usability-preview.cjs` (new)
- `tests/organic-social/evidence/usability/` (new evidence, individually enumerated in `file-inventory.json`)
- `docs/organic-social-usability.md` (this report)

## Results

- **6/6 focused navigation tests passed**: URL round-tripping, validation, explicit default selection, preservation across sections, history/search coalescing and unavailable browser storage.
- **11/11 authenticated browser checks passed**. All six real thumbnails loaded; each bar opened the matching native post; hover caption/date/count reconciled against the actual reporting response. Thumbnail and keyboard activation, refresh, Back/Forward, leaving/returning via Portal/Marketing, custom dates, filters, pagination and mobile usability passed. Administrator session retained; no uncaught browser errors.
- The six verified smaller-Page posts displayed 6,376; 5,351; 1,273; 558; 471; and 449 views. These are actual read responses, not application constants. The mandatory composite post `116163783456917_1615798480347756` opened correctly.
- **TypeScript and targeted ESLint passed.**
- **Production build passed**: `npm run build -- --webpack`, 15.145 seconds. Existing shared dependency layout requires Webpack; only this worktree's generated caches were cleared before building. No dependency/config changes.
- An additional authenticated smoke on the exact production build confirmed HTTP 200, hover details visible, thumbnail-to-detail navigation, selection restoration on refresh/plain return, and Back/Forward. Final screenshots are from this build at 1440 and 390 pixels.

Preview remains running: **http://localhost:43173/admin/marketing**. The current tab-local selection restores Organic Content and the smaller Facebook Page. Existing genuine-data preview/reporting setup is unchanged, including its previously documented captured historical windows; no provider connectivity tests were repeated.

Evidence: `browser-results.json`, `production-preview.json`, `build-result.json`, `build.log`, `preservation.json`, `verification.json`, `desktop-chart-hover.png`, `desktop-content.png`, `mobile-content.png` in the usability evidence directory.

No new Git commit. Website HEAD remains `5eaa950dce0862d96237be28363eaf4078db9dc3`; backend HEAD remains `5dbdd2e8d0075df12b5e9980e6bec26372d5023e`. This is a local preview, not a production release.
