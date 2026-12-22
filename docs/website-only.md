# D06 website-only release

This branch starts at `250fb1a4919bbc6724a6899846bdf8b6d9dfcf77`, the recorded source baseline for the production CLI upload. The deployment itself has no Git SHA. The recovery branch `recovery/d06-integrated-20261222` retains the earlier integrated website. Do not apply the old integration package to this candidate.

## Release behaviour

| Surface | Behaviour |
|---|---|
| App Membership | Existing website signup and monthly $29 or annual $199 Stripe subscription flow. The general checkout endpoint rejects VIP and prevents membership configuration from using the VIP price. Existing webhook and account routes remain unchanged. |
| VIP Coaching | $199 monthly terms, adult application, separate waiting list, ten-place capacity display, versioned roster confirmation, manual decisions and revocable 48-hour reservations. Application and waiting list require an independent intake provider. Unavailable or stale counts do not open the form. VIP purchases, invitations, account claims and verification operations are closed. No customer messages are sent by intake. |
| Six-week transformation | The offer and information page display closed enrolment. Free registration of interest is available only when explicitly enabled in the independent store. It is off by default. The FIRST50 quote is $99.50 USD. No checkout session or entitlement is created. Registration, confirmation and access links return to details. Both transformation checkout endpoints return 410. The old eight-week offer is archived. |
| Webinar | The existing catalogue, lessons, videos, testimonials, calculator and quiz use the shared commercial comparison. The website reads prior account progress. Where an existing account row already supports section history, the original save is retained. Pointer-only or missing rows use per-account browser storage. Browser-only progress does not sync across devices and clears with browser data. |

## Independent commercial setup

Only server-side configuration may supply `WEBSITE_INTAKE_REF`, `WEBSITE_INTAKE_SECRET` and `WEBSITE_INTAKE_HASH_SECRET`. Use an independent project reference, a dedicated secret for that project and a separate random secret with at least 32 characters for request throttling. The website uses its existing `NEXT_PUBLIC_SITE_URL` to verify origin and its existing management authorisation. No fallback to the app service key is provided. Use no real accounts, credentials or payment configuration in regression tests.

The server issues a request to the separate provider's `website_vip_intake` RPC with the intended project reference, operation and validated parameters. The standalone contract is kept separately at revision `eb7497be4d8e55e533fba1d816360b7f2d1d819a`. Its SQL passed a rollback-only rehearsal on the existing isolated staging project. The service is not installed persistently. The website can build and run without it. Real intake remains unavailable until isolated provider validation and roster reconciliation. Keep the feature unconfigured until authorised.

The website includes no migration or programme installation step. Keep gated purchase paths disabled until independent fulfilment, provider controls and explicit release approval are available. Review any externally hosted historical payment links separately before release. A site change cannot close an external payment link.

## Paid fulfilment gates

The production subscription worker recognises the VIP price and server-provided paid tier. It does not maintain the separate coaching designation used by six coaching readers. The existing website management action can designate a user manually but cannot bind designation and revocation to verified billing or prevent concurrent purchases. Existing App Membership checkout can reuse an existing account without consulting the independent roster. VIP payment and verification endpoints stay closed. Approval reserves capacity only and never sends a payment invitation.

The existing transformation verifier returns `awaiting_technical_review` with access denied. No supported interface establishes a separate time-limited grant, makes it usable for the six-week programme, or revokes it on refund or expiry. The required access window is 1 January 2027 at midnight through 12 February 2027 at midnight, end exclusive, Dubai time. Do not charge for this offer. The independent pre-registration route rejects requests at and after the enrolment cutoff of 1 January 2027 at midnight Dubai time.

The operational roster freshness window in this candidate is 48 hours. This is separate from the approved 48-hour hold. When the roster becomes stale, public intake and new approvals fail closed pending a new operator confirmation.

## Offline verification

Run the following on this website branch with the pinned website dependencies. Use isolated settings and no production credentials. The build proof used cached Google font assets and placeholder public settings. The tests use mocked commercial requests. No provider test or deployment is implied.

```sh
node --test tests/commercial-offers.test.mjs tests/public-navigation.test.mjs tests/subscription-checkout.test.mjs tests/webinar-catalogue.test.mjs tests/post-workout-nutrition-calculator.test.mjs tests/website-only.test.mjs
npm run build -- --webpack
node tests/website-scope.mjs
```

The scope check verifies the changed path list, forbidden runtime references, unchanged protected paths and seven generated public pages. Existing application behaviour is protected by leaving application code and services untouched. No mobile application was built or exercised.
