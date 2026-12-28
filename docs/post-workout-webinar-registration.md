# Post-workout webinar registration

WP1 covers the published free `post-workout-nutrition` webinar only. Do not infer registrations from historical shared waitlist rows.

## Release requirements

Use the main website database only. Review and apply just `supabase/migrations/20261228123500_post_workout_webinar.sql` after approval. Confirm the private schema and four public RPC names are unused. This is a single transaction and deliberately fails on a collision. Verify RLS on both private tables and effective execute access only for the service role and trusted database owners. The web routes check their own narrower inputs and permissions. Never expose the service key in the browser.

Before accepting real contacts, establish that unauthorised roles cannot read newsletter contact data through existing views, especially `public.newsletter_audience_v1`. No grant to an existing object is changed by WP1. Confirm any changes to existing permissions separately with the owners of legitimate consumers.

Set a dedicated sensitive `POST_WORKOUT_WEBINAR_SESSION_SECRET` with at least 32 random bytes in the server environment. Do not use an app, marketing, introductory webinar or Stripe secret. Rotation invalidates cookies and emailed links. The production environment also needs the existing main Supabase server URL and key, browser URL and anon key, marketing session signing and acquisition settings, newsletter delivery flag and worker secret, Resend key and newsletter webhook signing secret. Confirm normal worker and provider configuration without logging values. No new scheduler or campaign is required.

## Request and access

The existing registration form submits a bounded name and email, explicit consent, webinar slug and the established referral source to `POST /api/waitlist`. Other waitlist and introductory webinar paths retain their own behaviour. Publication, free tier and signing configuration are checked before registration. The service-only transaction serialises the normalised address, preserves the original waitlist record, records the consent version and registration time, and inserts into `email_list_signup` only for eligible new contacts. Inactive, internal and suppressed contacts stay protected. No one is reactivated. No unrelated welcome message is sent. Marketing uses only the existing signed session and consent rules. Unavailable association is visible in the lead report.

A successful response issues a scoped 30-day HttpOnly browser cookie immediately. The registration proves consent was submitted, not ownership of a mailbox. Re-registration gives access without exposing a previous learner's history. A valid same-browser cookie retains its cursor. A new device may start again or use the email to resume the original cursor. Only the canonical HTTPS access page receives the signed token in the fragment, removes it from history and exchanges it with a private no-store POST. The token contains no contact data, has a separate signature purpose, and is reusable for 30 days. Do not log or forward the link. Existing paid-member entitlement and optional configured administrator access checks remain in place.

## Delivery

A single transactional access message uses the existing branded renderer, provider SDK, shared rate gate, error classification, worker and signature-checked Resend webhook. The message has no campaign tracking or promotional calls to action. The registration holds its own delivery state so there is no fake campaign or app account. The worker attempts one due message after existing campaign work when its request budget permits. Immediate dispatch uses Next after(). Preview deployments do not send. Do not point a local environment at live provider keys or a production database.

Claims recheck suppression and publication, reserve a two-minute lease and use a stable provider key and link. Retries stop on the first applicable limit of the configured maximum, eight attempts, 23 hours after the first attempt or 24 hours after queueing. A fresh registration after expiry may replace an expired accepted, delivered or failed link. Held or uncertain attempts require provider reconciliation before any manual resend. Never clear a lease, start another campaign, or treat acceptance as delivery. Webhook delivery, bounce, suppression and complaint events are correlated by tag, provider ID and recipient. Hard delivery problems enter the existing suppression list.

## Reporting

The protected learner page posts an initial start and ordered completed section IDs. Only a complete published prefix advances the server cursor. Repeated saves cannot roll back progress. Members use their verified identity and the existing member progress table. Registration progress is stored privately. This is self-reported lesson progress, not independently verified watch time. The editor and catalogue do not write participation.

Use Lead Magnets → Webinars → Post-Workout Nutrition Blueprint for the restricted searchable directory. Marketing → Webinar activity displays separate registered-learner and eligible account counts. They can overlap. Exclusions are labelled in the directory and omitted from the eligible totals. The report does not reconstruct historical anonymous activity.

## Verification

Run the Node tests in the repository root, TypeScript, ESLint and a Webpack build from an isolated export. Use only local PostgreSQL and intercepted Supabase and email services for mutation tests. For production go-live require a reviewed migration, approved deployment, verified privacy boundary and one approved mailbox. Do not activate a campaign for a smoke test. Website rollback leaves the register and historical progress intact.
