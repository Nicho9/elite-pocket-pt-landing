# Paid advertising review

Open the isolated website worktree in a terminal. The preview uses a local production build, the new SQL function in a disposable PostgreSQL 17 cluster, synthetic data, a loopback Auth and PostgREST substitute, and a disposable Chrome profile. It uses this Mac's Homebrew PostgreSQL 17, Chrome and Playwright installation. Closing Chrome stops the server and removes the cluster.

```sh
cd /private/tmp/eppt-paid-advertising-20261219
python3 ../eppt-paid-reporting-rpc-20261219/supabase/tests/meta_paid_reporting/report.py node tests/paid-advertising/preview.cjs
```

The worktree already has the local build. To rebuild from source without local environment files, use the locked dependencies and fixture settings.

```sh
npm ci --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=https://fixture.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture-anon npm run build -- --webpack
```

## Automated checks

```sh
node --test tests/paid-advertising/report.test.mjs tests/organic-social/navigation.test.mjs tests/marketing-director-dashboard.test.mjs
python3 ../eppt-paid-reporting-rpc-20261219/supabase/tests/meta_paid_reporting/report.py node tests/paid-advertising/preview.cjs --test
```

Chrome writes local captures to `build/paid/`. The test runner applies both backend migrations only in a new socket-only local cluster.

## Reporting boundaries

- Website access requires the existing administrator check. The only new database interface is `marketing_paid_report_v1` from backend migration `20261219072129_marketing_paid_report_v1.sql`. The website depends on its separately approved installation.
- Only Meta has a reporting adapter. Apple and Google display the status of their EPPT reporting connections. The platform selector does not check external account ownership.
- Last 7 and 30 days use completed days in the account timezone. Today and current month include the provisional current day. Custom dates are inclusive, up to 366 days. Reports over 6,000 daily records or 8 MB require a narrower date range. An inventory above 2,000 campaigns requires review.
- Each drill-down changes the reporting level. Spend is grouped by original currency, date range, timezone and level. Active campaigns use the current inventory even on historical dates. Daily reach and frequency stay with individual entities.
- Results share a total only when their measurement definition, source family, indicator, attribution setting and returned window match. Matching reported unit costs are weighted by their result counts. Missing cost evidence leaves the combined cost unavailable. A result count never demonstrates payment.
- The preview uses example campaigns. Hosted authentication, real provider data and production database installation are outside this check.
