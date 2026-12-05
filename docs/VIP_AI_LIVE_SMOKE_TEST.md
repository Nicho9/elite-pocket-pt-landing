# VIP AI live smoke test

Prepared 2 December 2026. **Status: prepared, not executed against OpenAI.** No application code was changed. No deployment, secret retrieval, programme publication or production-data modification was performed.

## Verified prerequisite and current blocker

Read-only Vercel metadata lists `OPENAI_API_KEY` as **Hidden / Secret / Production**. Its value was not retrieved. The latest production deployment is `dpl_Bv7FxvuGPRE1An1mWXwvDNtsnLiA`, created 1 December 2026 at 15:19:12 Gulf Standard Time, before the secret was added. An unauthenticated empty POST to the live assistant route returned **404**. The current code would return 401 before any database/provider access for that request.

Vercel environment changes apply to new deployments, not existing ones ([Vercel documentation](https://vercel.com/docs/environment-variables/managing-environment-variables)). A normal Preview deployment does not inherit this Production-only secret.

The simplest route is one **approval-gated staged production deployment** of the reviewed website implementation: `--prod --skip-domain`. Vercel supplies the existing Production environment inside its hosted runtime, without downloading the secret. `--skip-domain` prevents automatic promotion/domain assignment ([Vercel CLI documentation](https://vercel.com/docs/cli/deploy)). This is still a deployment and requires approval. It uses the genuine production catalogue and existing administrator/client authorization; it is not an isolated staging database.

Do not retrieve environment values, run `env pull`, use local secret injection, create another key, change secret scopes, run a plain `--prod` deployment, or promote/alias the candidate for this test. No new API, bypass token or test-only application mode is needed. Use ordinary Vercel sign-in if the candidate has deployment protection.

## Exact preparation commands — no deployment

The installed/cached CLI was checked at version 68.2.0. Pinning that version avoids command drift. Run from the existing linked website project:

```sh
cd ~/elite-pocket-pt-landing
npx --yes vercel@68.2.0 env ls --environment production
npx --yes vercel@68.2.0 ls elite-pocket-pt-landing --environment production --limit 3
mkdir -p tmp/vip-ai-live-smoke
VIP_SMOKE_DIR="$(node scripts/prepare-vip-ai-smoke.mjs)"
printf '%s\n' "$VIP_SMOKE_DIR" > tmp/vip-ai-live-smoke/candidate-path.txt
npx --yes vercel@68.2.0 deploy "$VIP_SMOKE_DIR" --dry --prod --skip-domain > tmp/vip-ai-live-smoke/candidate-deployment-files.json
cat tests/fixtures/vip-ai-live-smoke.txt
```

Use the human-readable `env ls`; do not add `--json`, which this CLI says can include readable environment values. `deploy --dry` only inspects framework/source inputs and does not upload or create a deployment.

The original folder dry run included `tmp`, `output` and `.env.locax`. Its contents were not inspected. **Do not deploy directly from that working folder.** The preparation script copies only application `src`, `public`, build/package files and Vercel project-link metadata into a temporary directory, excluding dotenv files, local dependencies/builds, tests, reports and secret-bearing Vercel environment caches. It does not load environment variables or make network calls. Its adjacent `<candidate-directory>.manifest.json` records every application file's SHA-256 hash. Review that frozen snapshot before approval: it contains the existing website implementation, including pre-existing uncommitted work; it is not a new feature redesign or a historical production checkout.

## Exact deployment command — only after explicit approval

```sh
cd ~/elite-pocket-pt-landing
VIP_SMOKE_DIR="$(cat tmp/vip-ai-live-smoke/candidate-path.txt)"
npx --yes vercel@68.2.0 deploy "$VIP_SMOKE_DIR" --prod --skip-domain
```

Copy the resulting unique deployment URL. Do not use the public domain for the test and do not run a promotion command. Confirm the public domain still points to the previous deployment:

```sh
npx --yes vercel@68.2.0 inspect https://www.elitepocketpt.com
```

An optional unauthenticated route check on the candidate (replace the URL with the returned value) is:

```sh
VIP_SMOKE_URL='https://REPLACE-WITH-RETURNED-DEPLOYMENT.vercel.app'
curl --silent --show-error --max-time 20 \
  --write-out '\nHTTP %{http_code}\n' \
  --request POST \
  --header 'Content-Type: application/json' \
  --data '{}' \
  "$VIP_SMOKE_URL/api/admin/vip-clients/00000000-0000-4000-8000-000000000000/training/assistant"
```

For an unprotected candidate, expect HTTP 401 with `{"error":"Sign in to continue."}`. This proves route presence only, not provider access. If Vercel protection intercepts the request, sign in normally in the browser; do not create a bypass secret or treat the protection response as application authorization evidence.

## Execute one genuine response through the existing UI

1. Open the unique candidate URL in a private browser window. Sign in as an existing allowlisted VIP coaching administrator. Use an **already-designated** VIP client; do not add a client or change designation records. Do not alter an existing working draft in a normal browser tab.
2. Open Training Programme. Create a **new local draft** using the existing Create/new programme action. If the client already has a programme, confirm only the local replacement-draft prompt. Set Strength & Conditioning, one week, one session and Monday; name the draft `AI smoke test — DO NOT SAVE`. This avoids sending an existing client's exercise notes to the model. Verify the selected session is empty, Week 1 / Monday. Do not unlock or edit a completed workout.
3. Open browser developer tools → Network. Keep recording on and browser overrides/mock interceptors off. Note the existing training GET response's `programme.version` as the baseline. Do not export a HAR, request headers, tokens or client details.
4. Expand AI Programming Assistant and paste the fixture **unchanged**. Click **Generate preview once**. Observe the genuine `POST /api/admin/vip-clients/<id>/training/assistant` request and its actual response. No provider credential belongs in the browser; the existing Vercel route calls OpenAI with server-side `fetch`. The browser sees the validated `{preview:{plan,matches}}` response, not the raw provider response.
5. Review all proposed changes against the table below. Record the sanitized preview response body only if evidence is needed; this empty-session request contains the supplied workout rather than personal session history. Record request time, deployment URL and HTTP status. Correlate with the existing OpenAI project's request/usage metadata if available to confirm one real provider request; no key creation or value inspection is needed. Do not enable body/credential logging or modify the endpoint for observability.
6. Resolve every ambiguous/unmatched name through the existing library picker. Inspect candidate **UUID, actual name, load prescription type and unilateral/bilateral metadata** in the response. Independently cross-check the chosen candidate through the existing `GET /api/admin/vip-clients/<id>/exercises?q=...&program_type=strength_conditioning` library search. Record the returned UUIDs; do not type or manufacture IDs. Back squat/deadlift/lunge equipment variants require a deliberate coach choice if the catalogue is ambiguous. Both BikeErg uses must identify the intended genuine machine.
7. Missing fields must stay absent. Acknowledge missing-value warnings only to retain blanks in the local draft. The conversion of 5 minutes to 300 seconds may appear in interpreted values; approving that exact conversion is acceptable. Do not approve an invented load, warm-up RPE/rest/sets, conditioning RPE, numeric heart-rate zone or extra movement as part of this fixture. If the model adds those, record a failed interpretation rather than silently accepting or repairing it.
8. If the complete proposal is accurate and the existing logging contracts are compatible, click **Apply to programme** once. This exercises the existing builder and fresh activity read. Check every resulting row in the builder against the same table. Confirm there has been **no PUT/PATCH/DELETE**, designation POST, save RPC or other programme mutation request; only the assistant POST and authorized reads belong to this test.
9. **Do not click Save programme.** Use **Reload saved** and confirm discarding this local test draft. Verify the fresh training GET has the original `programme.version` and saved content. Close the private window. If the version changed independently, report concurrent activity and do not restore/overwrite anything. No client programme is published as part of this smoke test.

## Exact acceptance matrix

| Item | Required retained prescription | Identity/logging acceptance |
| --- | --- | --- |
| Session | Monday, Week 1, Lower Body Strength; warm-up → strength work → conditioning | Current selected client/draft only; no other session altered |
| Warm-up BikeErg | **5 minutes = 300 seconds**; no invented sets, reps, RPE, rest, distance or load | Genuine BikeErg ID. A normal exercise row requires a time-compatible catalogue logging contract. If represented using an existing timed conditioning structure instead, it must clearly remain the five-minute warm-up, separate from the final ten-minute piece, with all timing visible. Never convert time into generic reps/distance/calories. |
| Back squat | **4 sets × 6 reps; RPE 8; rest 120 seconds** | Genuine coach-resolved catalogue variant; no fabricated weight |
| Romanian deadlift | **3 sets × 8 reps; RPE 7; rest 90 seconds** | Genuine coach-resolved catalogue variant; no fabricated weight |
| Walking lunges | **3 sets × 12 repetitions per side; RPE 7; rest 60 seconds** | Catalogue/logger must support the each-side contract. Do not silently convert to 12 total or 24 per side. A bilateral/alternating-total mismatch is a blocked result, not a pass. |
| Conditioning BikeErg | **10 minutes; Zone 2** retained verbatim in coach instructions/mobile summary | Genuine BikeErg movement in an appropriate steady structure. `duration_minutes:10`; no invented numerical RPE, bpm, watts, distance or calories. Zone 2 is not RPE 2. |

The total prescribed BikeErg time is **15 minutes in two separate parts**, not one fifteen-minute conditioning piece. Strength work is three movements, not repeated warm-up/conditioning copies.

Expected output is not a fabricated fixed JSON response: exercise names/UUIDs and logging types must come from the live catalogue. If BikeErg's real contract cannot represent timed warm-up work, or a lunge contract cannot express per-side reps, record **blocked — catalogue/logging incompatibility**. Do not substitute a different machine, invent a UUID, edit catalogue records or redesign the assistant to force a pass.

The existing assistant supports genuine unresolved names and missing fields as review states. Those states can be part of a successful smoke test after appropriate identity resolution/blank-value acknowledgement. A full pass still requires every prescribed value and the approved final draft to agree with this matrix.

## Result to record

| Evidence | Current status |
| --- | --- |
| Production secret configured, value not retrieved | Confirmed by masked metadata |
| Existing public assistant route | 404; not deployed |
| Clean local candidate | Prepared; 405 application files verified against source/SHA-256 manifest; Vercel dry run verified excluded files are absent |
| Staged candidate deployment | Awaiting explicit approval |
| Genuine provider response | Not run |
| Genuine catalogue IDs/contracts for this workout | Not yet verified |
| Applied output matches all prescriptions in existing builder | Not yet verified |
| No programme mutation; saved version unchanged | To verify during the live run |

Stop after this test. No automatic retries, production-domain promotion, programme publication or production database/catalogue edits are authorized by this procedure.
