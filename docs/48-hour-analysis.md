# EPPT 48-hour analysis · release handover

For the canonical website developer. Run one line at a time in the same shell. Stop on any error or unexpected baseline. No live action is authorised by this package.

## 1 · Isolate the reviewed commit

On this Mac the two worktrees share Git objects. Keep both working directories intact. Base `0b2b76d4d4bf0dbd9e6958377fe3075121a4a878` matched `origin/main` and `integration/eppt-website` at review. The canonical webinar media edit and Supabase CLI cache are unrelated. Allow space for a full worktree, dependencies and build before starting.

```sh
cd /Users/nicho/eppt-website-canonical
git fetch --no-tags origin main
git status --short --branch
BASE=$(git rev-parse refs/remotes/origin/main)
FEATURE=$(git rev-parse --verify 'refs/heads/feature/48-hour-analysis^{commit}')
git show -s --format='%H %P %s' "$FEATURE"
git log --oneline "$FEATURE^..$BASE"
git diff --stat "$FEATURE^" "$FEATURE"
```

Match the feature hash to `REVISION.txt`. If the parent still equals `$BASE`, use the exact commit below. If main advanced, inspect every new commit first. In that case substitute `git worktree add --detach "$RELEASE" "$BASE"` for the worktree line, then after `cd` run `git cherry-pick -x "$FEATURE"`. Resolve overlapping changes with their owner and repeat verification. Do not reset, stash or deploy the canonical developer's working tree.

```sh
RELEASE=$(mktemp -d /private/tmp/eppt-48-release.XXXXXXXX)
git worktree add --detach "$RELEASE" "$FEATURE"
cd "$RELEASE"
git diff --check "$BASE" HEAD
git diff --stat "$BASE" HEAD
git status --porcelain
npm ci
node --test tests/analysis/allowance.test.mjs tests/commercial-offers.test.mjs tests/newsletter-delivery.test.mjs
node_modules/.bin/eslint src/lib/analysis/analyze.ts src/lib/analysis/diaryEmail.ts src/lib/analysis/mail.ts tests/analysis/allowance.test.mjs tests/analysis/journey.mjs
NEXT_TELEMETRY_DISABLED=1 NEXT_FONT_GOOGLE_MOCKED_RESPONSES="$PWD/tests/analysis/fonts.cjs" NEXT_PUBLIC_SUPABASE_URL=https://synthetic.invalid NEXT_PUBLIC_SUPABASE_ANON_KEY=synthetic-anon npm run build -- --webpack
node_modules/.bin/tsc --noEmit --incremental false
```

After approval for a disposable local SQL rehearsal, run `node tests/analysis/journey.mjs` without flags. It uses PostgreSQL 17, Chrome, Playwright and simulated providers. This check never needs owner credentials. The local build uses fixture fonts and settings. The hosting build must use real Production settings.

## 2 · Production checklist

Use the existing `elite-pocket-pt-landing` project and main Supabase `bbxhhjyvzwkddazcioqr` only. Keep all secret values in the existing protected settings. No local environment file belongs in the release. Existing variable names were present at review. Values and provider quotas require operator verification.

| Vercel Production | Required setting |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://www.elitepocketpt.com` at build and runtime |
| `NEXT_PUBLIC_SUPABASE_URL`, `SB_URL` | `https://bbxhhjyvzwkddazcioqr.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SB_SERVICE_ROLE_KEY` | Existing matching public and server credentials respectively. Check `SB_ANON_KEY` if overridden. |
| `MARKETING_SESSION_SECRET`, `MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED` | Preserve existing consent and attribution settings. The signing secret must be at least 32 characters. |
| `RESEND_API_KEY`, `OPENAI_API_KEY` | Existing server credentials. Confirm Resend quota and OpenAI funding, rate limits and `gpt-6.3-astra` access. |
| `ANALYSIS48_SECRET`, `ANALYSIS48_WORKER_SECRET` | Two independent random server secrets, each 32 random bytes encoded as unpadded base64url (43 characters). Only the worker value is shared with Vault. |
| `ANALYSIS48_WEBHOOK_SECRET` | Signing secret of the assessment webhook only |
| `ANALYSIS48_AI_CAP` | Approved positive integer number of attempts across diaries created within 30 days |
| `ANALYSIS48_ENABLED`, `ANALYSIS48_MAIL_ENABLED` | Set both to `true` only for the approved activation build. Never use owner-test variables. |

### Campaign sizing

Use `17 × peak diaries started in any 30 days` including incomplete diaries, organic traffic and headroom. For 10,000 diaries this is 170,000 attempts. This example grants no spending authority. The website accepts explicitly approved values through 2,147,483,647. Missing, zero or invalid settings disable AI. Each registered diary gets up to 16 recognition attempts including failed attempts and one coaching attempt on submission. The shared pool can be exhausted before submission, in which case the saved calculated report remains available. This count does not enforce a dollar budget. Check provider usage and available capacity before scaling.

Access mail remains limited to 120 per rolling hour overall, 10 per IP per hour, one per address per minute and six per address per day. Resumes also count. Above those limits the access request can appear successful without sending. Stagger larger bursts or separately review throughput before launching them. Allow for two more emails per submission.

## 3 · Activation after explicit approval

1. Record the active site deployment and confirm its source with the developer. The observed CLI deployment was `dpl_3kvCThqF1qSc5GPrbdSoPCdBpWMy` with no Git SHA in its metadata. Resolve any unmerged live changes. Check whether a main push automatically publishes. Use a single deployment path.

```sh
npx --offline --yes vercel@69.10.0 inspect www.elitepocketpt.com --scope nicho9s-projects
git fetch --no-tags origin main
test "$BASE" = "$(git rev-parse origin/main)"
git status --porcelain
git rev-parse HEAD
```

2. Confirm a clean status and approved SHA. In the main Supabase SQL Editor check the following. Expect four `true` values. If any is false, reconcile the existing installation first. Verify the existing food catalogue, marketing, suppression, Vault, Cron and pg_net dependencies. Never run the test fixture on Supabase.

```sql
select to_regnamespace('analysis48') is null as schema_free,
       to_regprocedure('public.website_analysis_v1(text,jsonb)') is null as rpc_free,
       not exists (select from cron.job where jobname='website-analysis48-v1') as job_free,
       not exists (select from marketing_attribution.allowed_destinations where path='/48-hour-analysis') as path_free;
```

3. Copy the entire reviewed transaction below. Paste into the main project's SQL Editor, confirm the project reference and execute once. Check for successful commit. This installs two private tables, the service-only RPC and the campaign destination.

```sh
pbcopy < docs/sql/48-hour-analysis.proposed.sql
```

4. In [Vault](https://supabase.com/docs/guides/database/vault) save the exact worker value as `analysis48_worker_secret` using the dashboard. Keep this out of SQL history. Configure the assessment [Resend events](https://resend.com/docs/webhooks/event-types) at `https://www.elitepocketpt.com/api/analysis/resend-webhook`. Select `email.sent`, `email.delivered`, `email.failed`, `email.bounced`, `email.suppressed` and `email.complained`. Copy its signing secret to the protected setting above. Preserve existing webhooks, the verified sender `hello@elitepocketpt.com` and disabled click tracking. Finish the Production table before building.

5. Recheck source and push the approved fast-forward from the release worktree only. Never force. If branch protection requires review, use the existing review process for this exact delta. If pushing triggers deployment, verify that release and skip all manual deploy and promote commands.

```sh
git fetch --no-tags origin main
test "$BASE" = "$(git rev-parse origin/main)"
git push origin HEAD:refs/heads/main
```

6. For the existing CLI workflow only, [stage without changing the live domain](https://vercel.com/docs/cli/deploy#skip-domain). Confirm READY, project and candidate in Vercel. Recheck the live alias and main before [promotion](https://vercel.com/docs/cli/promote). Use the linked canonical directory for promotion only.

```sh
npx --offline --yes vercel@69.10.0 deploy --prod --skip-domain --project prj_Y9UdFtSmJKFiN6VuMYdbqQjZdQiA --scope nicho9s-projects
read -r CANDIDATE_URL
npx --offline --yes vercel@69.10.0 inspect "$CANDIDATE_URL" --scope nicho9s-projects
git fetch --no-tags origin main
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)"
cd /Users/nicho/eppt-website-canonical
npx --offline --yes vercel@69.10.0 inspect www.elitepocketpt.com --scope nicho9s-projects
npx --offline --yes vercel@69.10.0 promote "$CANDIDATE_URL" --scope nicho9s-projects
cd "$RELEASE"
```

At `read` paste the deployment URL. Stop before promotion if the prior alias changed. Verify 200, 200, 401 and 401 respectively. The last request has no worker credential.

```sh
curl -sS -o /dev/null -w '%{http_code}\n' https://www.elitepocketpt.com/48-hour-analysis
curl -sS -o /dev/null -w '%{http_code}\n' https://www.elitepocketpt.com/48-hour-analysis/diary
curl -sS -o /dev/null -w '%{http_code}\n' https://www.elitepocketpt.com/api/analysis
curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://www.elitepocketpt.com/api/analysis/worker
```

7. Copy, review and execute the worker transaction last in the same SQL Editor. Confirm exactly one active [Cron job](https://supabase.com/docs/guides/cron/quickstart) named `website-analysis48-v1` on `*/5 * * * *`. It posts to `https://www.elitepocketpt.com/api/analysis/worker` with the Vault bearer only when mail or expiry is due. Immediate sends normally bypass the retry queue. A run processes at most ten successful sends.

```sh
pbcopy < docs/sql/48-hour-analysis-worker.proposed.sql
```

8. Before promotion to customers, use an approved owner inbox test. Check the canonical link opens once within 30 minutes, a fresh replacement on a second device restores the same diary and logout is independent. Open links from the inbox or a fresh tab. Pasting into an already open diary tab may require reloading. Verify confirmation, complete report, separate signed delivery events and Marketing → Lead generation. Inspect worker results and investigate pending reports before 24 hours. Paid tests require separate approval.

## 4 · Rollback after approval

1. Stop promotion and reconcile pending mail, accepted provider IDs and signed events. Avoid replaying accepted sends. In an incident pause the named Cron job immediately. Withdrawing the release stops further requests through the main domain. Also restrict the failed deployment and pause only its assessment webhook. Disabling `ANALYSIS48_MAIL_ENABLED` stops sends and retries once deployed. Disabling `ANALYSIS48_ENABLED` also blocks event persistence. Flags leave the static page visible.

2. If the feature release still serves production, enter the previous known-good deployment ID at `read`. Restore it from the linked canonical project. If a later release is serving, revert only this feature through a reviewed corrective release.

```sh
cd /Users/nicho/eppt-website-canonical
read -r PREVIOUS_DEPLOYMENT_ID
npx --offline --yes vercel@69.10.0 rollback "$PREVIOUS_DEPLOYMENT_ID" --scope nicho9s-projects
npx --offline --yes vercel@69.10.0 inspect www.elitepocketpt.com --scope nicho9s-projects
cd "$RELEASE"
pbcopy < docs/sql/48-hour-analysis-rollback.proposed.sql
```

3. Execute that rollback in the main SQL Editor. It unschedules only this job, revokes assessment RPC access and deactivates the destination. Retain records, secrets and job IDs. Arrange cleanup during suspension for unregistered diaries after one day and all diaries and associated mail after 30 days. Reconcile missed events and outstanding reports. Revert the integrated feature SHA on a clean branch from current main via `git revert <integrated-feature-SHA>` and review before publishing.

4. For a separately approved empty installation only, `pbcopy < docs/sql/48-hour-analysis-uninstall.proposed.sql` copies the guarded uninstall. Confirm no campaigns depend on the path before execution. Remove only the dedicated webhook, dedicated Vault entry and `ANALYSIS48_*` settings after permanent removal. Never rerun schema creation against retained records.
