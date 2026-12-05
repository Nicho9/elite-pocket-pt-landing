# VIP staged portal incident — 2 December 2026

## Root cause and real deployment evidence

The VIP browser requests explicitly used `credentials: "omit"`. This removed the same-origin Vercel Deployment Protection cookie, although the application still supplied its Supabase bearer token. Vercel intercepted the request before application authorization.

Observed in the actual signed-in Chrome tab, without mocked requests:

| Deployment / request | Result |
| --- | --- |
| Original staged `kkrsy2lzf`: `GET /api/admin/vip-clients/access` | `302 Found` to `https://vercel.com/sso-api` |
| Redirected SSO request | Browser CORS failure, `MissingAllowOriginHeader`; console also reports `net::ERR_FAILED`, SSO `307 Temporary Redirect` |
| Public `www.elitepocketpt.com`: same access request | `200 OK`; VIP directory loads |
| Original staged access request with same-origin cookie but **no bearer token** | `401 Unauthorized`, no redirect |

The browser's “Failed to fetch” (and the reported Safari “Load failed”) is a consequence of the SSO redirect. This is a VIP request-credentials defect exposed by protected deployment URLs, not an OpenAI failure or evidence that application CORS should be relaxed. Public production domains do not encounter the same Vercel protection gate. The original failing request never reached the application's origin checks.

Vercel documents this cookie requirement and the different protection scope of production domains: [Deployment Protection](https://vercel.com/docs/deployment-protection), [Vercel Authentication](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication).

## Minimal correction

- `src/lib/vipCoaching/access.tsx`: use `credentials: "same-origin"` for administrator access verification.
- `src/lib/vipCoaching/client.ts`: use `credentials: "same-origin"` for all VIP API requests, including editor and AI preview requests.

Bearer authentication, server-side Supabase token validation, administrator allowlist and role checks, client designation checks, origin validation and no-store behavior remain unchanged. No CORS, environment, deployment-protection or database configuration was changed. No credentials were extracted. No protection bypass token was created.

## Deployment and live verification

The user explicitly approved a protected staged replacement and live verification. Deployed with `--prod --skip-domain`, using the existing production environment without assigning public domains:

- Original staged deployment: `dpl_5htUcFTGSCmRmFFV3XEKpRgbuggf` (`kkrsy2lzf`). It remains immutable and still contains the original defect.
- Corrected staged deployment: `dpl_D8Z6rFrsYBemajMFwa7aitV8fUsy`.
- Corrected portal: <https://elite-pocket-pt-landing-dfjc4l0ax-nicho9s-projects.vercel.app/admin/vip-clients>.
- Deployment result: `READY`, `productionUrl: null`, `deploymentProtection: ["vercel_authentication"]`.
- Public deployment before and after: `dpl_C6tJBu9rUCJLhkT7x6snTcncod4s` (`8dkh9etqw`). Public aliases were not promoted or reassigned.

The clean upload was checked against the original staged source manifest: exactly the two VIP helper files differed; no files were removed. No dotenv files, local reports or credentials were uploaded.

On the corrected deployment, actual Chrome Network inspection confirmed:

| Request | Status |
| --- | --- |
| `GET /api/admin/vip-clients/access` | `200 OK` |
| `GET /api/admin/vip-clients?page=1` | `200 OK` |
| `GET /api/admin/vip-clients/{existing-client}` | `200 OK` |
| `GET /api/admin/vip-clients/{existing-client}/training` | `200 OK` |

The management portal and directory loaded. An existing client's training editor displayed its saved programme and prescriptions. Recorded sessions remained locked, Save programme remained disabled without changes, and the AI panel expanded with the correct week/day and unsupported-style protection for the existing Functional Longevity programme. No local fetch override or response mock was used on the corrected deployment.

No client designation, programme or production database record was changed. No programme was published. No OpenAI generation was requested during this incident investigation. The genuine AI workout smoke test remains outstanding. Safari was not independently retested in this verification.

## Local validation and evidence

- `node --test tests/*.test.mjs`: **743 passed, 0 failed**.
- `npm run build -- --webpack`: **passed**. The initial sandboxed attempt could not download Google Fonts; the network-enabled rerun passed.
- Vercel dry run: passed; 406 upload entries (405 source files plus the existing empty route directory), no environment files.
- Evidence: `tmp/vip-ai-live-smoke/deployment-auth-unit-tests.log`, `deployment-auth-build.log`, `auth-fix-dry-run.log`, `auth-fix-deployment.log`, `public-after-auth-fix.log`.

To repeat the live read-only check, open the corrected portal URL, complete normal Vercel and application sign-in if prompted, then open an existing client's Training Programme. Inspect the four GET requests above. Do not press New programme, apply an AI preview, or Save programme for this access verification.
