# D06 website-only release

This branch starts at `250fb1a4919bbc6724a6899846bdf8b6d9dfcf77`, the recorded source baseline for the production CLI upload. The deployment itself has no Git SHA. The recovery branch `recovery/d06-integrated-20261222` retains the earlier integrated website. Do not apply the old integration package to this candidate.

## Release behaviour

| Surface | Behaviour |
|---|---|
| App Membership | Existing website signup and monthly $29 or annual $199 Stripe subscription flow. The general checkout endpoint rejects VIP and prevents membership configuration from using the VIP price. Existing webhook and account routes remain unchanged. |
| VIP Coaching | $199 monthly terms, adult application, separate waiting list, ten-place capacity display and manager review. Application and waiting list require an independent intake provider. Unavailable or stale counts do not open the form. VIP purchases, invitations, account claims and verification operations are closed. No customer messages are sent by intake. |
| Six-week transformation | The offer and information page display closed enrolment. No checkout session or entitlement is created. Registration, confirmation and access links return to details. Both transformation checkout endpoints return 410. The old eight-week offer is archived. |
| Webinar | The existing catalogue, lessons, videos, testimonials, calculator and quiz use the shared commercial comparison. The website reads prior account progress. Where an existing account row already supports section history, the original save is retained. Pointer-only or missing rows use per-account browser storage. Browser-only progress does not sync across devices and clears with browser data. |

## Independent commercial setup

Only server-side configuration may supply `WEBSITE_INTAKE_REF`, `WEBSITE_INTAKE_SECRET` and `WEBSITE_INTAKE_HASH_SECRET`. Use an independent project reference, a dedicated secret for that project and a separate random secret with at least 32 characters for request throttling. The website uses its existing `NEXT_PUBLIC_SITE_URL` to verify origin and its existing management authorisation. No fallback to the app service key is provided. Use no real accounts, credentials or payment configuration in regression tests.

The server issues a request to the separate provider's `website_vip_intake` RPC with the intended project reference, operation and validated parameters. The standalone contract is kept separately at revision `3063948f2f330e89f5a8b0147720230ee56ca42c`. It is unprovisioned. The website can build and run without it. Real intake remains unavailable until isolated provider validation and roster reconciliation. Keep the feature unconfigured until authorised.

The website includes no migration or programme installation step. Keep gated purchase paths disabled until independent fulfilment, provider controls and explicit release approval are available. Review any externally hosted historical payment links separately before release. A site change cannot close an external payment link.

## Offline verification

Run the following on this website branch with the pinned website dependencies. Use isolated settings and no production credentials. The build proof used cached Google font assets and placeholder public settings. The tests use mocked commercial requests. No provider test or deployment is implied.

```sh
node --test tests/commercial-offers.test.mjs tests/public-navigation.test.mjs tests/subscription-checkout.test.mjs tests/webinar-catalogue.test.mjs tests/post-workout-nutrition-calculator.test.mjs tests/website-only.test.mjs
npm run build -- --webpack
node tests/website-scope.mjs
```

The scope check verifies the changed path list, forbidden runtime references, unchanged protected paths and seven generated public pages. Existing application behaviour is protected by leaving application code and services untouched. No mobile application was built or exercised.
