# Post-workout webinar: local website registration

This change reuses `POST /api/waitlist` and `landing_waitlist`. No new database,
newsletter platform, subscription logic, migrations or shared policies are needed.
It does not publish the webinar. All tests use isolated fixtures, without live
Supabase, Stripe or email clients.

## Registration

The existing newsletter request/response and welcome email remain unchanged.
The optional `webinarSlug: "post-workout-nutrition"` branch additionally requires
`newsletterConsent: true`, a valid bounded name/email, the existing referral
source `landing_newsletter_signup`, and a currently published, free webinar.

New contacts use the existing normalized waitlist insert. Existing waitlist
contacts receive the same success response without updating their name, source
or other fields. Unique conflicts from concurrent requests are confirmed by
email lookup before returning success. No existing-contact flag is returned.

The webinar branch sends no welcome/marketing email and never reads or writes
`email_list_signup` or `newsletter_audience_v1`. It does not reactivate anyone.
An existing newsletter contact who is not on the waitlist can receive a separate
waitlist entry; their newsletter record remains untouched.

This is waitlist registration, not completed marketing-audience integration.
The waitlist has no consent-history or suppression columns. The checkbox is
enforced on the request, but no durable consent ledger is introduced. Email
ownership is not verified; the cookie proves registration, not mailbox ownership.
The existing signup infrastructure also has no durable rate limiter. Those
limitations are not resolved by this change.

## Server access and configuration

`GET /api/post-workout-webinar` checks publication and `access_tier = free` on
every request, including in development. It then requires either:

- A valid `elite_post_workout_webinar_access` cookie, issued after registration.
- A verified Supabase Auth token whose own
  `v_user_has_active_subscription.has_access` is true. This existing view includes
  active/trialing subscriptions with a future period end. It is read-only here.
- A verified Auth UUID explicitly configured in `POST_WORKOUT_WEBINAR_ADMIN_IDS`.

Set a dedicated random `POST_WORKOUT_WEBINAR_SESSION_SECRET` of at least 32 bytes
in the website server environment before enabling registration. Do not reuse
app or introductory-webinar signing secrets. Keep the local value in the ignored
`.env.local` file and restart the development server after adding it. Production
needs its own secret configured in the hosting environment; local configuration
does not provision it. Never commit or print either value.
The cookie is signed, HttpOnly, SameSite=Lax, Secure in
production, has a 30-day lifetime, contains no contact details, and is checked
for exact slug, version, issue time, expiry and signature.

The exact HTTP 503 message `Webinar registration is temporarily unavailable.`
means the signing secret is missing or shorter than 32 bytes. This check occurs
after publication validation and before any waitlist lookup or insert. A
published webinar alone cannot resolve it. Database/publication lookup errors
instead return `Webinar service is temporarily unavailable.`, and waitlist
lookup/insert errors return `We could not register you. Please try again.`.
Do not resolve a missing key by disabling signing or reusing app secrets.

`POST_WORKOUT_WEBINAR_ADMIN_IDS` is an optional comma-separated list of independently
verified administrator Auth UUIDs. It defaults to no exemptions. Do not populate
it automatically from `User.role`. No administrator identities were guessed or
configured. Profile-only legacy subscribers and unconfigured administrators
cannot safely receive an automatic exception under the current shared schema;
they can use registration, but verification of exemptions remains a launch
blocker. No shared `User` fields or app entitlement RPCs are used for access.

The service-role client only reads published webinar data and waitlist IDs.
Registration inserts still use the existing anonymous waitlist insert policy.
The content API selects sections by the verified webinar ID, and content/quizzes
only by those section IDs. It never returns an arbitrary requested webinar.
Responses are private and non-cacheable. Access failures never fall back to
browser child-table reads. Subscriber lookup errors are retryable errors, not
assumed absence of membership.

## Compatibility and remaining security boundary

Only the exact post-workout slug uses the new content API. Introductory and
insulin-resistance access paths, the original registration API/cookie, and PDF
authorization are unchanged. Guest progress retains its existing slug-specific
local-storage key; authenticated progress retains the existing own-user read
and save flow. Quiz completion, the Section 6 calculator and Section 7 CTA are
unchanged. A registration cookie never marks a section complete.

The previously audited shared `User` privilege-field weakness, direct database
access paths, exposed audience view and public media URLs are not repaired or
weakened here. The website API enforces registration, but cannot secure every
existing shared copy against the previously identified privilege-escalation
path without prohibited database changes. Keep the webinar unpublished pending
launch review. There is no unpublished preview bypass.

## Local verification

Run `node --test tests/*.test.mjs`, `npm run lint`,
`npx tsc --noEmit --incremental false`, and `npm run build`.
Never use live registration or billing endpoints as test fixtures. Production
database data, publication status and deployment are outside this change.
