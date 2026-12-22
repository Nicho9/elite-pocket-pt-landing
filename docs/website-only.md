# D06 website-only release

This branch starts at `250fb1a4919bbc6724a6899846bdf8b6d9dfcf77`, the recorded source baseline for the production CLI upload. The deployment itself has no Git SHA. The recovery branch `recovery/d06-integrated-20261222` retains the earlier integrated website. Do not apply the old integration package to this candidate.

## Manual commercial fulfilment

Live VIP and challenge sales remain closed. The manual flows use only the existing acceptance sandbox. App Membership keeps its normal $29 monthly and $199 annual checkout. In sandbox, both subscription paths take a commercial hold to avoid simultaneous App Membership and VIP checkouts. Legacy VIP and transformation checkout paths stay closed.

| Surface | Behaviour |
|---|---|
| VIP Coaching | Free adult application, existing management review, ten slots, 48-hour signed reservation and $199 USD monthly subscription. Member conflicts require individual review. |
| Six-week transformation | Free registration, verified account match and a single $199 USD payment discounted to $99.50 by the genuine INTENT50 promotion. No automatic renewal. |
| Webinar | The existing catalogue, lessons, videos, testimonials, calculator and quiz use the shared commercial comparison. The website reads prior account progress. Where an existing account row already supports section history, the original save is retained. Pointer-only or missing rows use per-account browser storage. Browser-only progress does not sync across devices and clears with browser data. |

The January sale requires the independent service to advertise INTENT50, the registration flag and the matching payment configuration. Onboarding is 31 December 2026. Training runs 1 January through 11 February 2027 inclusive. Registration closes at 23:59 on 31 December Dubai time. A new hosted session requires 31 minutes of remaining time. Complete payment before midnight. The local review uses no payment provider.

## Operator procedure

1. Open /admin/vip-clients/applications. Confirm the current total paid roster, including existing paid website purchases. Exclude unpaid applicants, administrators and reservations. Confirm again within 48 hours to keep intake available.
2. Review the questionnaire and check for existing paid membership. Approve only eligible applicants. Copy the private invitation through the management page. It carries no email or payment authority on its own. A verified account with the matching email is required. No email is sent.
3. Review each order in Payments and manual access. Check Stripe before acting. Only a verified payment can start a grant. A checkout return URL is insufficient. Pending Stripe checkouts keep their places until expiry is confirmed. If a session creation is ambiguous, reconcile it before taking further action. Never issue a replacement checkout for a potentially paid order.
4. Compare name, verified email, account ID and Stripe references. Check other paid services on the account. Use approved existing controls to grant the correct service. Confirm effective access before recording the grant in the commercial page. Recording does not change app access.
5. Check cancellations, failed payments, refunds, disputes and end dates. Confirm removal of the purchased service before recording it. Preserve any separate app membership. A VIP seat remains protected while prior fulfilment requires removal. Escalate payment exceptions for individual reconciliation.
6. Challenge payment must complete before 1 January 2027 at 00:00 Dubai time. Access starts then and ends at 00:00 Dubai on 12 February 2027. The UI requires at least 31 minutes remaining to initiate a new hosted Checkout. Already open sessions are capped at the deadline. No early access.

## Independent staging configuration

- The isolated store candidate is `f09f7d17e0ace1abbdacad53a5ae7b7361cbdfcf` on `release/d06-intent50-20261222`. Its guarded `intent50-staging.sql` is prepared for separate staging approval. The local rehearsal preserved an earlier registration and rolled back. No hosted upgrade was performed.
- Prior store source at revision 4f2baf5a525b5961c12b8a46e182279a5b2afe0b in the separate independent-vip-intake-20261222 repository. Its own namespace and service-only interface are installed on the independent Free staging project. Both intake flags are closed. Synthetic order preparation uses transaction-local fixtures. Public access to the management queue was denied by the hosted service.
- Server settings WEBSITE_INTAKE_REF (xihextvkmyznsunuyquy), WEBSITE_INTAKE_SECRET and WEBSITE_INTAKE_HASH_SECRET (independent secret of at least 32 characters). Use NEXT_PUBLIC_SITE_URL for same-origin requests. Keep the commercial credential separate from the identity service. Sandbox also accepts the independent staging project's existing service-role credential only after checking its project reference, role, issuer and expiry. The hosted service verifies its signature. Never use the application service key. Only the authenticated operator ID validated through VIP_COACHING_ADMIN_IDS and is_admin can manage purchases.
- COMMERCIAL_MODE=sandbox, COMMERCIAL_STRIPE_KEY (test only, account acct_1Up0vaLnxHPzqcwq), COMMERCIAL_WEBHOOK_SECRET, COMMERCIAL_VIP_PRICE, COMMERCIAL_VIP_PRODUCT, COMMERCIAL_CHALLENGE_PRICE, COMMERCIAL_CHALLENGE_PRODUCT, COMMERCIAL_CHALLENGE_PROMO and COMMERCIAL_CHALLENGE_COUPON. The shared sandbox subscription checkout also needs its existing STRIPE_SECRET_KEY to match the commercial test key. The adapter rejects live keys and production environments. Sandbox Checkout is card-only with Link display set to never.
- Signed POST /api/commercial/webhook handles checkout.session.completed, checkout.session.expired, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.deleted, charge.refunded and charge.dispute.created. Preserve the existing membership endpoint. No endpoint or key was created by this work.

## Owner-approved manual access

The owner confirmed prior successful general app access grants through the existing public."User" subscription_status and subscription_tier fields. Use the established complimentary-access procedure only for accounts with no conflicting coverage. Verify identity and the current access source first. Compare with the verified paid period. Preserve active, renewing, protected and externally billed access. Never replace a paid subscription record or Stripe identifiers. A paid VIP subscription may already be recognised by the existing billing service. Check that access before granting anything and use the VIP designation separately.

On removal, inspect the current access source again. Remove only the benefit tied to the ended order. Preserve any intervening payment, membership or other grant. If ownership is ambiguous, leave the fields untouched for review. Confirm actual access before recording the operator action.

## Release gates

The dedicated January programme remains unavailable. A production read-only catalogue check found that public.transformation_six_v1 checks t6.eligible before reading membership. That function requires both t6.grant_ready() and t6.granted(user,signup). Both currently return false regardless of the user. An ordinary app grant or a direct membership row cannot pass these checks. Coach Mike will handle onboarding and access manually. Confirm the manual route for the dedicated challenge before selling it. Keep live sales closed until approved. The sandbox-only payment adapter still needs an approved live configuration and matching INTENT50 Stripe resources. Deploying the website alone cannot enable sales.

Hosted Stripe Checkout and the independent store can be tested through the local website handler and a signed loopback CLI listener. That does not establish public webhook reachability or authenticate a new buyer. Confirm the existing verified-account journey, hosted receiver, live configuration and legacy payment-link retirement separately before release. The current implementation rejects production payments for the two new offers. The existing App Membership journey is separate.

## Targeted checks

Use synthetic account fixtures only. Keep public registration and applications closed. Do not run the staging fixture on another project. Reconcile outstanding orders before attempting a new Checkout.

```sh
node --test tests/manual-fulfilment.test.mjs tests/subscription-checkout.test.mjs tests/website-only.test.mjs
npm run build -- --webpack
node tests/website-scope.mjs
```
