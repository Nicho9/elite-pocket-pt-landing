# Marketing Director paid reporting release

This is one website revision for two existing deployments. The website alone calls the existing service-role RPC `marketing_paid_report_v1` after the gateway checks the live read grant. Snapshot commit rechecks authorization. The isolated MCP service has no database or provider access. There is no SQL, credential, scope, scheduler or plugin change.

## Local review

Use the isolated website worktree. The final command uses Homebrew PostgreSQL 17 and the local backend checkout containing the installed RPC migration. It creates a temporary socket-only cluster, loads synthetic data and removes the cluster on exit.

```sh
cd /private/tmp/eppt-director-paid-20261219
git diff --stat b38dc7b8ce3e367ff5406a504549e6da6c547f0c HEAD
npm ci --no-audit --no-fund
npm ci --prefix services/marketing-director-mcp --no-audit --no-fund
npm run build --prefix services/marketing-director-mcp
node --test tests/marketing-director-gateway/{organic,paid,runtime}.test.mjs tests/marketing-director-dashboard.test.mjs tests/paid-advertising/report.test.mjs
python3 tests/marketing-director-gateway/paid-postgres.py /private/tmp/eppt-paid-reporting-rpc-20261219
NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_SUPABASE_URL=https://fixture.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=fixture-anon npm run build -- --webpack
node_modules/.bin/tsc --noEmit --incremental false
```

## Release after owner approval

Record the currently serving deployment URLs for both domains for rollback. Use the existing projects and their existing production environment settings. Keep automatic promotion on hold if it would put the isolated service live first. Do not release an older website over a later main.

```sh
cd /private/tmp/eppt-director-paid-20261219
git fetch origin main
git merge-base --is-ancestor origin/main HEAD &&
  git diff --check origin/main HEAD &&
  git push origin HEAD:refs/heads/task4/director-paid-20261219
```

If the ancestry check fails, integrate the newer main on the review branch and repeat the checks above before release. Review the branch against main in GitHub. Use the approved revision for both production builds through the existing project release workflow. Do not force-push.

1. Release the website project `elite-pocket-pt-landing` first, root `.`, with its usual Next.js production settings. Verify `https://www.elitepocketpt.com` is serving that deployment. The earlier transport can still request the original seven sections. Check a commercial and organic report through the existing connection.
2. Release the existing isolated project serving `https://mcp.elitepocketpt.com/mcp` from the same revision. The source root is `services/marketing-director-mcp`, Node 24, install `npm ci`, build `npm run build`. Only the service subtree belongs in this build. Retain the project's existing domain, callbacks and gateway configuration.
3. Refresh tool discovery on the existing Marketing Director Production connection. Verify exactly `get_marketing_report` with `marketing:read` and `submit_marketing_recommendation` with `marketing:submit`. Both section enums must include `paid_advertising`.
4. Use the checks below. Reporting calls create ordinary authenticated snapshots and audit records. A recommendation creates a real draft, so use the separate draft check only with Mike's approval.

## Production acceptance after release approval

Call `get_marketing_report` with the following arguments. Reconcile the first current source against the Paid Advertising dashboard for the same provider-local dates and coverage. Confirm the reported synchronization timestamp and backfill state before drawing conclusions.

```json
{
  "sections": ["paid_advertising"],
  "paid_platform": "all",
  "paid_from": "2026-03-08",
  "paid_to": "2026-03-14",
  "paid_compare_from": "2026-03-01",
  "paid_compare_to": "2026-03-07"
}
```

- Omit dates for the last 30 completed local days. Each date pair is inclusive and at most 366 days. Shorten the range if the RPC or gateway size guard rejects it.
- Confirm Meta is the only reporting platform. Repeat with `paid_platform` set to `apple` and then `google`. Each must return disconnected with null data. Repeat with `meta`, check original currency and compare the account summary with the consolidated source.
- Keep the same dates. Use a returned campaign's `campaign_ref` as `paid_campaign`. Then retain that argument and pass the returned ad set's `adset_ref` as `paid_adset`. Each step selects just one reporting level. The first source or pair summarizes the entire selection. Four detail entities follow per page. Use `next_page` as `paid_page` until null. Never sum pages of summaries or add detail to summaries.
- Compare only corresponding periods, attribution settings, windows and result families. Signed changes require fresh, complete, disjoint periods of equal length with observations every day. CTR changes are percentage points. Reach and frequency require one daily observation. Active campaigns reflect today's inventory. Unobserved days and unsupported measures are unknown. Results are provider estimates and cannot establish customer acquisition.
- Recognized result categories use a controlled label list. Up to 16 compatible groups are shown per source, prioritizing provider results. Unknown types and incomplete or capped results flag incomplete coverage. Check observation counts and family availability. Exclude unverifiable claims from recommendations.
- With approval, submit a genuine review-only proposal using one new UUID idempotency key and the existing recommendation fields. Cite the returned report ID, section `paid_advertising` and `/sources/0/data/metrics/0/value` only after checking the metric name and availability. Replace the zero-based indices for other values. Cite both observed values for a comparison. Reuse the identical arguments on retry. Verify the retry returns the same recommendation ID. Check one New entry and readable evidence at `/admin/marketing?section=recommendations`. Leave the decision to Mike.

## Rollback

Restore the previous serving deployment of the isolated MCP project first and refresh tool discovery. Restore the previous website deployment if needed. Verify the original sections and review queue. Retain all snapshots, drafts, reviews and audit history. No database rollback is required.
