# Consultation function bundle correction — 28 November 2026

The deployment size blocker is corrected. Vercel's cloud analyzer reports **3.54 MB uncompressed** for `api/consultations/[action]`, compared with **438.67 MB** in the rejected deployment. This is a **99.19% reduction**, with **196.46 MB** below the requested 200 MB target and **246.46 MB** below the 250 MB platform limit, using Vercel's reported units. No production deployment, production database operation or real email was performed.

## Verified cause and correction

`src/lib/consultations/runtime.ts` loaded the PDF logo using:

```ts
readFile(path.join(process.cwd(), 'public', reportLogoPath))
```

`reportLogoPath` came from another module. In the Next 16.2.4 Turbopack production build, tracing this filesystem expression included **all 192 public files: 456,988,464 bytes**. The same runtime is imported by the action, worker and Resend webhook routes, making all three oversized. The font already used a literal filesystem path.

The correction removes that import and uses the complete literal path to the **same logo**:

```ts
readFile(path.join(process.cwd(), 'public/elite-pocket-pt-hero-overlay-cropped.png'))
```

The corrected functions retain just the required logo (570,621 bytes) and Geist font (125,956 bytes). The pre-existing two-file `outputFileTracingIncludes` configuration remains unchanged. No exclusion patterns, dependency changes, alternate renderer, split API, image compression, typography changes or large-function allowance were introduced. Website assets remain in `public` for static delivery.

This was established by inspecting generated `.next/server/app/api/consultations/*/route.js.nft.json` files, actual `.vercel/output/functions/*.func` contents, cloud build analysis and the deployed validation function's filesystem inventory. The failed deployment's source inventory matched the local runtime, Next config and package manifest; all 192 uploaded public assets matched local content hashes. Vercel did not retain downloadable function output for the rejected deployment, so exact per-file byte inventories below come from the isolated local reproduction, not a claim to have downloaded its rejected Lambda.

## Ranked size breakdown

Actual uncompressed local action function contents before the correction, grouped without double counting:

| Rank | Directory/category | Bytes | Decimal MB |
| --- | --- | ---: | ---: |
| 1 | `public/hero/` | 343,249,175 | 343.25 |
| 2 | Root-level `public` assets | 105,862,257 | 105.86 |
| 3 | `public/elite-8-week-transformation/` | 5,346,316 | 5.35 |
| 4 | `public/consultations/` | 2,400,376 | 2.40 |
| 5 | Compiled `.next` code/manifests | 1,939,256 | 1.94 |
| 6 | `node_modules/next/` | 1,579,901 | 1.58 |
| 7 | `public/fonts/` | 130,340 | 0.13 |
| 8 | React, styled-jsx, SWC helpers, launcher and configuration | 116,376 | 0.12 |
| | **Total** | **460,623,997** | **460.62** |

Largest individual files included unnecessarily:

| File | Bytes |
| --- | ---: |
| `public/hero/landing-hero-video.mp4` | 41,679,262 |
| `public/core-stability-workout-demo.mp4` | 14,610,116 |
| `public/hero/strength-assessmentV2.png` | 7,333,488 |
| `public/hero/workout-brief-elite-readiness.png` | 6,990,774 |
| `public/hero/community-pageV2.PNG` | 6,913,131 |
| `public/hero/live-nutrition-score.png` | 6,399,126 |
| `public/hero/mobility-flow-playerV2.png` | 6,216,752 |
| `public/hero/food-log-imageV2.png` | 5,966,331 |

The dependency inspection found Next 16.2.4, jsPDF 4.2.1, Supabase JS 2.104.1 and Resend 6.12.2. jsPDF's transitive dependencies include `@babel/runtime`, `canvg`, `dompurify`, `fast-png`, `fflate` and `html2canvas`. The installed shared Next/Babel entries were deduplicated. They were not the cause of the hundreds of megabytes: after the fix, the action function's compiled code is 1,976,053 bytes and external Next runtime files are 1,579,901 bytes. No generated assessment PDFs, test fixtures, documentation or development scripts were found in the consultation function inventories.

## Before/after measurements

| Function | Local before: bytes | Local after: bytes | Vercel cloud after, reported MB |
| --- | ---: | ---: | ---: |
| `api/consultations/[action]` | 460,623,997 | 4,368,907 | 3.54 |
| `api/consultations/worker` | 460,624,286 | 4,368,907 | 3.54 |
| `api/consultations/resend-webhook` | 460,625,003 | 4,960,176 | 3.54 |
| `api/consultations/register-account` | 4,977,065 | 4,960,176 | 2.46 |

The local action reduction is 99.05%, leaving 195,631,093 bytes below a conservative 200,000,000-byte target. Every local Vercel function entry, including framework aliases, is below 5,000,000 bytes; maximum 4,996,604 bytes. Every one of the **73 cloud production-code functions** is at or below **3.54 MB**. A second preview adds one protected, synthetic validation function; all **74** are at or below **3.56 MB**.

Measurement distinctions: the cloud failed and corrected builds both use Vercel CLI 66.6.0 and Next 16.2.4. Local packaging uses CLI 68.0.0 and includes local launcher/configuration bytes and different framework grouping. The local baseline also selected consultation routes for Next's build collection; the corrected build covered the complete application. Consequently, the local 460,623,997-byte result is a reproduction of the failure, not the byte-exact rejected production artifact. Vercel labels binary megabyte figures as MB; the directory table explicitly uses decimal MB. Complete byte inventories and cloud reports are preserved separately.

## Exact changes

1. `src/lib/consultations/runtime.ts`: literal PDF-logo filesystem path, removal of the cross-module path import, explanatory comment. The exact patch is in the evidence directory.
2. `tests/consultation-bundle.test.mjs`: exercises the real asset loader; checks exactly two reads, byte-identical original assets, shared cache and unchanged snapshot/hash forwarding. Providers are forbidden.
3. `scripts/check-consultation-bundles.mjs`: measures Next traces and actual Vercel function contents; enforces the conservative consultation/platform byte budgets, the exact PDF asset set and absence of development files. It does not exclude anything.
4. This handoff document and `output/consultation-bundle-2026-11-28/` validation evidence.

No other repository source/configuration files were changed by this task. Existing dirty files and concurrent edits by the other developer were preserved. In particular, calculation, PDF, delivery, registration, authentication, newsletter, VIP, billing and webinar code were not edited.

## Validation

- **248/248** consultation and management portal Node regression tests passed, including registration, science, commercial boundaries, assessment persistence, report presentation, delivery and the new asset test.
- TypeScript passed: `npx tsc --noEmit --incremental false`.
- Scoped lint passed for the runtime, new test and bundle-check script.
- The full Next production build and local Vercel Build Output API packaging passed. The actual Vercel cloud production build also passed.
- The isolated PostgreSQL/browser workflow passed all **12 end-to-end checks**. It used the installed consultation migration with fictional identities, mocked Auth/storage/Resend and no app User table. Coverage includes consent decline, pricing, independent authority, drafts/reload/offline/conflicts, immutable approval, PDF-review-gated release, cross-client denial, email retry/idempotency/webhook replay, withdrawal and unchanged historical revisions.
- The management portal browser suite passed routing, authorization, continuations, sign-out, error/retry, keyboard focus and 1440/1024/768/390/320px layouts. A temporary harness adapted the synthetic Supabase hostname, waited for image readiness and made the already-updated coaching access mock honor its simulated failure flag. The unadapted harness initially failed those conditions. Repository portal tests and product code were left unchanged; the temporary harness is included for reproducibility.
- All ten pages of both the local database-workflow PDF and deployed-runtime PDF were rendered and visually inspected. Branding, Geist typography, charts, skinfolds, Calibre measurements, full-precision device percentages, professional interpretation and assessment-only scope are intact. Automated inspection verifies embedded Geist, the original 954×308 logo, ten pages, text bounds and exclusion of private notes/prescriptions.
- The deployed PDF is **471,969 bytes**, and is byte-for-byte identical to the local reference for the same approved snapshot. SHA-256: `433198f112dcda568dbf8ee99d8e242763a1fa3cbc9e08912a409d13659e6b78`.

## Preview runtime verification

Owner-review preview: https://elite-pocket-pt-landing-lx752fa5e-nicho9s-projects.vercel.app

Clean production-code build: https://elite-pocket-pt-landing-30ikkz1ox-nicho9s-projects.vercel.app

Both are **Preview**, protected by Vercel authentication, with synthetic credentials. All configured Preview integration credentials were explicitly overridden for these deployments. Production credentials and stored environment settings were not changed. A new empty project was initially tried, but Vercel requires its first deployment to be production; no deployment was made to it, and that empty project was deleted.

The owner-review preview contains an additional test-only route copied from outside the product source. It requires a separate random secret and `VERCEL_ENV=preview`, checks the synthetic provider hostnames, and intercepts every provider request. It invokes the unchanged consultation HTTP handler, actual SDKs, scientific engine and renderer on **Linux x64 / Node 24.22.3**. It verified calculation, stale approval rejection, approval and rendering, private upload/download, owner-only access, release, identical client PDF, duplicate initial-email prevention, failure/retry with stable provider key, delivery reconciliation, consent decline, withdrawal and historical preservation. There were **75 intercepted provider calls and zero external provider requests**.

The deployed validation function contains 3,722,225 bytes of files, including only the exact original font and logo under `public/`. Its additional test code is not in `src/app` in the product repository. Do not copy that test endpoint into a production deployment.

Direct HTTP checks also verified: validation route without its secret → 404; consultation download/release without application authentication → 401 with private/no-store headers; both authenticated email-link destination pages and consultation registration route → 200. The mocked email uses this preview's dashboard and `?view=pdf` destinations. Local browser tests additionally verified those links survive sign-in.

The cloud tests validate packaged runtime behavior with mocked services; actual SQL/RLS and browser persistence were exercised in the separate isolated local database. They do not claim a production provider or real-client acceptance test.

## Review status and evidence

No bundle-size deployment blocker remains, and no SQL or infrastructure change is required for this correction. The successful newsletter deployment remains the latest ready production deployment: `elite-pocket-pt-landing-dh3ppi03a-nicho9s-projects.vercel.app`. Production deployment remains subject to owner review; this preview must not be promoted with its dummy credentials or test-only route.

Evidence: `output/consultation-bundle-2026-11-28/` contains the original failure log, before/after byte inventories, complete cloud function-size lists, build/test logs, exact runtime patch, protected synthetic fixture, portal harness, deployed synthetic PDF, ten rendered pages and production-preservation metadata. None contains live client data or provider credentials.

For subsequent isolated build verification:

```sh
node scripts/check-consultation-bundles.mjs /path/to/isolated-build /path/to/bundle-report.json
```

The script checks actual artifacts after a Next/Vercel build; it does not initiate a deployment. Relevant platform references: [Next output file tracing](https://nextjs.org/docs/app/api-reference/config/next-config-js/output), [Vercel function limits](https://vercel.com/docs/functions/limitations).
