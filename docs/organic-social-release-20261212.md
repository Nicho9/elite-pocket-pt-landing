# Organic Social dashboard — frozen release candidate

12 December 2026. The owner accepted both dashboard pages and the two usability corrections. This release preparation makes no further application or design changes. Earlier completion/usability documents are retained as historical evidence; their pending-commit and staging qualifications are superseded here.

## Release source

- Website branch: `release/organic-social-dashboard-20261212`, based on the verified latest remote main `9ac70b5e7999d23d22a8ce7cc8f85621e7a7f625` (fast-forwarded during release preparation; its two newsletter assets do not overlap or alter the approved dashboard). Deliverable 3 commit `34889479152309892e21825c4824db4092a04d68` remains an ancestor.
- Worker companion commit: `6ab04cd22e66c39bac854df811618348ef89ebe8` on `release/organic-social-backend-20261212`.
- Only six application files differ: `BusinessOverview.tsx`, `OrganicSocial.tsx`, `page.tsx`, `api/admin/marketing/social/route.ts`, `lib/marketing/organic.ts`, and `lib/marketing/navigation.ts`, all under `src/`. Approved source checksums are unchanged. Remaining files are focused tests, reviewed public-social screenshots and verification documentation.
- No SQL, database migration, deployment configuration, environment file, dependency directory, customer data, credentials or unrelated development is included. Existing reporting RPCs and accepted marketing functionality are reused.
- The exact file inventory and SHA-256 values are in `tests/organic-social/evidence/release-20261212/release-inventory.json`. Historical inventories describe their original snapshots; `approved-file-checksums.json` records the final frozen candidate.

## Final verification

- 27 focused presentation/navigation tests passed; nine companion worker tests passed. Existing accepted SQL/lease tests were reused rather than rerunning migration installation.
- Raw build logs retain original terminal carriage returns and blank lines; source/test/document whitespace checks pass.
- Six-file targeted ESLint: zero errors/warnings. TypeScript passed in the final production build.
- `npm run build -- --webpack`: passed in 7.463 seconds against the latest main candidate. Webpack uses the existing shared dependency layout; no application build configuration was changed.
- Exact built candidate: authenticated dashboard and all observed social reporting requests HTTP 200; unauthenticated reporting HTTP 401; seven accounts and independent Facebook Pages; required composite post, genuine thumbnail click-through, watch units and 41-point retention curve.
- Refresh, back, forward and plain return restored selections. No uncaught browser errors; administrator session retained. Final focused widths 1440, 390 and 320 passed; previously accepted 1024/768 checks are reused because application checksums are identical.
- Three genuine scheduled local staging intervals passed at 08:45, 09:00 and 09:15 UTC. Both Facebook Pages passed exact atomic batch replay in every interval, with zero duplicate publication/metric keys. See companion backend evidence for request counts and complete reconciliation.
- The built preview uses genuine production administrator authentication and publication reporting. A loopback-only read bridge includes genuine captured prior/daily account windows pending worker rollout; it is verification tooling, not a shipped dependency. Source/import freshness remains unchanged. No synthetic business figures or production writes.

Preview: http://localhost:43173/admin/marketing in the existing signed-in Chrome preview. The build runs from `/private/tmp/elite-pocket-pt-organic-website-release-20261212`. Screenshots and results are under `tests/organic-social/evidence/release-20261212/`.

## Proposed production procedure — not executed

After separate production approval:

1. Confirm remote main and the active production deployment still match the recorded baselines. If they changed, stop and reconcile before publishing this frozen candidate.
2. Deploy only companion worker commit `6ab04cd22e66c39bac854df811618348ef89ebe8` from a clean backend checkout using the function-specific command in `ops/organic_analytics/release-20261212.md`. No migrations, secrets, scheduler SQL or production configuration changes.
3. Allow the existing hourly worker to collect previous/daily windows and verify production checkpoints and the mandatory post. Request-budget deferral may require later existing invocations. Do not manufacture unavailable comparisons while waiting.
4. Create a clean detached website worktree at `origin/main`, fast-forward it to this reviewed release commit, then push `HEAD:main` only after release approval. Do not force-push or change the original dirty working directory. Confirm the checkout is clean and its HEAD matches the approved commit.
5. Deploy from that clean committed checkout to the existing project, using the already configured production environment:

```sh
vercel deploy --prod --project prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA --scope nicho9s-projects
```

6. Confirm READY, source commit and `www.elitepocketpt.com` association; perform immediate authenticated and unauthorised checks of Organic Social and retained marketing sections. No production acquisition corrections or artificial records. Stop and report any failure; do not make speculative changes or automatically roll back.

This preparation created local commits only. No push, production deployment, schema installation or production configuration change was performed. Original development worktrees and unrelated work remain preserved.

## Confirmed rollback

The live `www.elitepocketpt.com` alias resolved to READY deployment `dpl_5yBYNcnuS8gQWmARSb3t3oPJztvd`, URL `elite-pocket-pt-landing-d7agg1p9z-nicho9s-projects.vercel.app`, source commit `9ac70b5e7999d23d22a8ce7cc8f85621e7a7f625`. Both alias/deployment API requests returned HTTP 200. Evidence: `website-rollback.json`.

Only if separately authorised:

```sh
vercel rollback dpl_5yBYNcnuS8gQWmARSb3t3oPJztvd --scope nicho9s-projects
```

Backend rollback is the verified active worker version 4 source at commit `5dbdd2e8d0075df12b5e9980e6bec26372d5023e`; all three downloaded function files matched. Restore only that function, preserving its dedicated bearer authentication and existing JWT setting. Never delete retained data or migration history.

## Remaining qualifications

Production deployment and post-release acceptance remain outstanding. Live provider responses were single-page; multi-page pagination, cursor limits, interrupted continuation and concurrency are fixture-tested. Staging used the actual worker, real provider and existing local PostgreSQL RPC adapter at genuine separate 15-minute intervals; it was not a cloud Edge-runtime deployment. Historical metadata and dates remain limited by provider retention/cache availability. Captions or thumbnails may be unavailable/expired; sparse measurements do not establish missing trends. Public YouTube views and engaged views remain separate; no unsupported organic revenue attribution is introduced.

No Deliverables 3.4/3.5 or Tasks 4/5 work.
