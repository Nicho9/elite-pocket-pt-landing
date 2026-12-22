# D06 website-only release

This branch starts at `250fb1a4919bbc6724a6899846bdf8b6d9dfcf77`, the recorded source baseline for the production CLI upload. The deployment itself has no Git SHA. The recovery branch `recovery/d06-integrated-20261222` retains the earlier integrated website. Do not apply the old integration package to this candidate.

## Manual commercial fulfilment

Live VIP and challenge sales remain closed. The manual flows use only the existing acceptance sandbox. App Membership keeps its normal $29 monthly and $199 annual checkout. In sandbox, both subscription paths take a commercial hold to avoid simultaneous App Membership and VIP checkouts. Legacy VIP and transformation checkout paths stay closed.

| Surface | Behaviour |
|---|---|
| VIP Coaching | Free adult application, existing management review, ten slots, 48-hour signed reservation and $199 USD monthly subscription. Member conflicts require individual review. |
| Six-week transformation | Free registration, verified account match and a single $199 USD payment discounted to $99.50 by the genuine FIRST50 promotion. No automatic renewal. |
| Webinar | The existing catalogue, lessons, videos, testimonials, calculator and quiz use the shared commercial comparison. The website reads prior account progress. Where an existing account row already supports section history, the original save is retained. Pointer-only or missing rows use per-account browser storage. Browser-only progress does not sync across devices and clears with browser data. |

## Operator procedure

1. Open /admin/vip-clients/applications. Confirm the current total paid roster, including existing paid website purchases. Exclude unpaid applicants, administrators and reservations. Confirm again within 48 hours to keep intake available.
2. Review the questionnaire and check for existing paid membership. Approve only eligible applicants. Copy the private invitation through the management page. It carries no email or payment authority on its own. A verified account with the matching email is required. No email is sent.
3. Review each order in Payments and manual access. Check Stripe before acting. Only a verified payment can start a grant. A checkout return URL is insufficient. Pending Stripe checkouts keep their places until expiry is confirmed. If a session creation is ambiguous, reconcile it before taking further action. Never issue a replacement checkout for a potentially paid order.
4. Compare name, verified email, account ID and Stripe references. Check other paid services on the account. Use approved existing controls to grant the correct service. Confirm effective access before recording the grant in the commercial page. Recording does not change app access.
5. Check cancellations, failed payments, refunds, disputes and end dates. Confirm removal of the purchased service before recording it. Preserve any separate app membership. A VIP seat remains protected while prior fulfilment requires removal. Escalate payment exceptions for individual reconciliation.
6. Challenge payment must complete before 1 January 2027 at 00:00 Dubai time. Access starts then and ends at 00:00 Dubai on 12 February 2027. The UI requires at least 31 minutes remaining to initiate a new hosted Checkout. Already open sessions are capped at the deadline. No early access.

## Independent staging configuration

- Store source at revision 4f2baf5a525b5961c12b8a46e182279a5b2afe0b in the separate independent-vip-intake-20261222 repository. Its new schema and service-only interface were tested in a rollback-only transaction. There is no persistent installation or app migration.
- Server settings WEBSITE_INTAKE_REF (xihextvkmyznsunuyquy), WEBSITE_INTAKE_SECRET and WEBSITE_INTAKE_HASH_SECRET (independent secret of at least 32 characters). Use NEXT_PUBLIC_SITE_URL for same-origin requests. Isolate commercial storage from the existing identity service. Only the authenticated operator ID validated through VIP_COACHING_ADMIN_IDS and is_admin can manage purchases.
- COMMERCIAL_MODE=sandbox, COMMERCIAL_STRIPE_KEY (test only, account acct_1Up0vaLnxHPzqcwq), COMMERCIAL_WEBHOOK_SECRET, COMMERCIAL_VIP_PRICE, COMMERCIAL_VIP_PRODUCT, COMMERCIAL_CHALLENGE_PRICE, COMMERCIAL_CHALLENGE_PRODUCT, COMMERCIAL_CHALLENGE_PROMO and COMMERCIAL_CHALLENGE_COUPON. The shared sandbox subscription checkout also needs its existing STRIPE_SECRET_KEY to match the commercial test key. The adapter rejects live keys and production environments.
- Signed POST /api/commercial/webhook handles checkout.session.completed, checkout.session.expired, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted, charge.refunded and charge.dispute.created. Preserve the existing membership endpoint. No endpoint or key was created by this work.

## Release gates

The existing VIP add and remove actions manage the coaching designation. They do not independently grant paid app membership. The existing billing receiver recognises paid VIP subscriptions. Confirm the resulting full app access and safe removal with an approved identity before launch. The transformation administration screen shows registrations and billing. No verified control grants and removes standalone dated challenge access. A manual record cannot substitute for those actions.

Require confirmed manual fulfilment procedures, a supported verified-account path for new buyers, independent service connectivity, a signed hosted delivery check and coordinated retirement of unrestricted legacy payment links before enabling any live flow. Registration and checkout are separate. No newsletter enrolment, automatic entitlement write, password reset, verification or email is initiated by these handlers. No production activation switch is included.

## Targeted checks

Use only the isolated website dependencies and dummy build settings. The fixture suite replaces auth, the provider and the database with local doubles. Separate evidence covers genuine unpaid Stripe sessions and the rollback-only database rehearsal.

```sh
node --test tests/manual-fulfilment.test.mjs tests/subscription-checkout.test.mjs
npm run build -- --webpack
node tests/website-scope.mjs
```
