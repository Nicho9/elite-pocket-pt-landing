# Paid advertising review

Run from the website worktree. Set `BACKEND` to a local backend checkout containing the paid report contract tests (commit `df4441f`). The preview uses a local production build, the existing reporting function in a disposable PostgreSQL 17 cluster, synthetic data, a loopback Auth and PostgREST substitute, and a disposable Chrome profile. It uses this Mac's Homebrew PostgreSQL 17, Chrome and Playwright installation. Closing Chrome stops the server and removes the cluster.

```sh
python3 "$BACKEND"/supabase/tests/meta_paid_reporting/report.py node tests/paid-advertising/preview.cjs
```

To build from source without local environment files, use the locked dependencies and fixture settings.

```sh
npm ci --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=https://fixture.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture-anon npm run build -- --webpack
```

## Automated checks

```sh
node --test tests/paid-advertising/report.test.mjs tests/marketing-director-gateway/paid.test.mjs tests/organic-social/navigation.test.mjs tests/marketing-director-dashboard.test.mjs
python3 "$BACKEND"/supabase/tests/meta_paid_reporting/report.py node tests/paid-advertising/preview.cjs --test
```

Chrome writes local captures to `build/paid/`. The test runner applies both backend migrations only in a new socket-only local cluster.

## Reporting boundaries

- Website access requires the existing administrator check. The dashboard reads `marketing_paid_report_v1` from backend migration `20261219072129_marketing_paid_report_v1.sql`.
- Only Meta has a reporting adapter. Apple and Google display the status of their EPPT reporting connections. The platform selector does not check external account ownership.
- Last 7 and 30 days use completed days in the account timezone. Today and current month include the provisional current day. Custom dates are inclusive, up to 366 days. Reports over 6,000 daily records or 8 MB require a narrower date range. An inventory above 2,000 campaigns requires review.
- Each drill-down changes the reporting level. Spend is grouped by original currency, date range, timezone and level. Active campaigns use the current inventory even on historical dates. Daily reach and frequency stay with individual entities.
- The five January campaign IDs and their exact website indicators are mapped in paidReport.ts. Children inherit the selected campaign. A matching default result window takes precedence, then a single compatible result window, then the exact underlying action or conversion. Overlapping families and different attribution settings stay separate. New goals require an explicit mapping.
- A row with a measured zero shows 0. An absent count shows **Not reported**. Unit costs use summed spend divided by positive counts. Partial goal coverage shows the observed count with the number of days and leaves the unit cost blank. Days without delivery rows are listed separately. A missing day alone cannot establish a failed sync.
- Link clicks use inline_link_clicks. Net likes use onsite_conversion.post_net_like. Neither is eligible as a goal result. EPPT website confirmations are separate.
- The unit tests include the verified 1 January Dubai campaign figures. Chrome uses synthetic observations including positive purchases, zero purchases and an unrelated purchase event under VIP Coaching. No real provider access or deployed changes are required.
