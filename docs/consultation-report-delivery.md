# Consultation report delivery — owner review

This extends the assessment integration through all three report channels:
private website results, an authenticated professional PDF download, and a
personalised transactional email. No production services were called, no real
client records were used, and nothing was deployed.

## Operational workflow

1. Approve the saved, calculated assessment in its existing editor. The gateway
   freezes the report using `consultation_approve_report_v1`, then generates the
   private PDF from that exact approved snapshot. A PDF failure leaves approval
   intact and private; its report page offers a retry.
2. Open **View approved report**. Review the final PDF, then confirm the review.
   The release button is disabled until the stored file has been downloaded,
   checked against its SHA-256, and explicitly confirmed.
3. Choose **Release assessment & send results email**. The gateway rechecks the
   stored artifact; the installed release RPC checks the reviewed hash, current
   revision, consent and verified recipient, and atomically queues one initial
   delivery. It then processes the durable queue automatically.
4. The client sees the released report at `/account/consultations`, or follows an
   authenticated email link to `/account/consultations/reports/[id]`. The PDF link
   leads to the same protected page with `?view=pdf`, retaining the destination
   through sign-in. The client chooses **Download complete PDF** after sign-in.
5. The administrator monitors the report's delivery panel. Definite API failures
   can be retried. Explicit **Send another copy** creates an audited resend
   intent. It is never inferred from repeating a release request.

## Files and installed RPC reuse

- `src/lib/consultations/pdf.ts`: the existing jsPDF design, font, logo, charts,
  full-precision device record and scientific appendix are reused. Synthetic
  preview entry points retain their guard. The approved entry point removes
  preview wording and pins the PDF creation date/file ID for repeatable bytes.
- `src/lib/consultations/delivery.ts`: authorization, generation, immutable
  artifact storage, integrity checking, release, queue processing and provider
  reconciliation. Only stored approved snapshots enter PDF/email rendering.
- `src/lib/consultations/runtime.ts`: existing Supabase and Resend clients,
  server-only asset reads and bounded provider calls. The build trace includes
  the two local PDF assets; no browser/remote renderer is required.
- `src/lib/consultations/email.ts`: existing branded template, with a live
  links-only entry point. No measurement summary, attachment, promotional block,
  authentication token or marketing-tracking URL is added to results emails.
- `src/app/api/consultations/[action]/route.ts`: adds `prepare-pdf`,
  `pdf-download`, `release`, `delivery`, `delivery-status`, `process-deliveries`,
  `reconcile-delivery`, `withdraw` and `newsletter-status` to the closed gateway.
- `src/app/api/consultations/resend-webhook/route.ts`: raw-body Resend SDK
  signature verification before consultation lookup; ignores unrelated mail.
- `src/app/api/consultations/worker/route.ts`: optional secret-authenticated
  scheduled drain. The administrator can also process queued consultation mail
  from the report page.
- `src/app/admin/consultations/_components/ReportDeliveryReview.tsx` and
  `src/app/consultations/_components/PrivatePdf.tsx`: existing visual components
  and styles, with final-PDF review, release, withdrawal, download and delivery
  controls. Object URLs are revoked on unmount or authentication cleanup.

The existing foundation RPCs are reused unchanged: `record_artifact`,
`release_report`, `get_report`, `list_reports`, `claim_delivery`,
`delivery_event`, `request_delivery`, `worker_input`, `withdraw_report` and
`admin_overview` (each has the `consultation_` prefix and `_v1` suffix).

## Private storage and integrity

Owner execution SQL is in `docs/sql/consultation-private-storage.sql`. It creates
or configures only `consultation-reports` as private, permits PDF MIME type only,
and limits objects to 20 MB. Restrictive policies fence this bucket from anon and
authenticated direct access, including existing permissive policies; other
buckets' behavior is unchanged. No existing shared policy or RLS setting is
replaced. Service-role storage access remains server-only.

The installed artifact contract fixes the key to
`consultation/<report UUID>/approved.pdf`. Uploads never overwrite. Concurrent
generation must produce identical bytes. The uploaded bytes are read back and
hashed before recording the immutable artifact. A mismatch blocks recording,
release and download; it is never silently repaired by replacing a file.

Downloads call `consultation_get_report_v1` with the user's JWT before storage
access and again afterward. Clients require ownership, release and no
withdrawal. Administrators may review an approved PDF before release. The
response is authenticated, private/no-store and binary; no public or signed
storage URL is returned. Approved snapshots, assessment revisions and artifacts
remain immutable. A replacement uses a new approved report; withdrawal removes
current access without deleting history or recalling an already downloaded copy.

## Delivery safety and status

The database claims jobs atomically. The worker rechecks the release, withdrawal,
verified recipient and claim before sending. The delivery UUID is the Resend
idempotency key. Repeating release, even with another command UUID, cannot create
another initial delivery. A retry preserves the same delivery UUID.

Known rejection (400/401/403/404/422) becomes `failed`; rate rejection (429)
becomes `deferred`. A network timeout, ambiguous server failure or lost response
becomes `unknown`, which is not automatically retried. The installed lease
expiry behavior similarly marks abandoned processing as unknown. This avoids
assuming indefinite provider deduplication: Resend documents a **24-hour**
idempotency window, not a permanent guarantee.

Provider acceptance is distinct from delivery. The installed event RPC retains
`accepted` against a subsequent failed/deferred event, while storing the event
in its immutable ledger. The report panel therefore also retrieves and displays
the provider's final outcome for accepted mail, after checking the recipient
and consultation tag. After a post-acceptance failure, an administrator may
explicitly request another copy; blindly retrying the same intent is disallowed.

Webhook events are signature-verified using the raw body, scoped by the opaque
delivery tag, checked against the stored recipient/provider ID, and deduplicated
with the provider event ID through the installed RPC. Bounce/complaint events
activate the existing consultation suppression rules. They never change
newsletter records. An uncertain delivery can be reconciled by a verified
webhook or by an administrator entering its provider email ID; recipient/tag
substitution fails closed. Provider retrieval permission is required for manual
reconciliation and the additional provider-status display.

Reference contracts: [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys),
[signature verification](https://resend.com/docs/webhooks/verify-webhooks-requests),
[provider status retrieval](https://resend.com/docs/api-reference/emails/retrieve-email),
[Supabase private storage](https://supabase.com/docs/guides/storage/buckets/fundamentals).

## Configuration needed before launch

Owner confirmation on 28 November 2026 supersedes the initial installation
checklist: the database foundation, administrator, private PDF storage and
registration SQL are installed; the Auth redirect is configured; Resend SMTP
and a password-reset email/link have been tested; the consultation webhook and
production signing secret are configured; the bundle correction is accepted.
These are owner-verified production facts, not changes performed in this task.

- Existing Supabase URL/anon/service keys and `RESEND_API_KEY` are reused.
  No new newsletter provider key or configuration is needed. The sender remains
  `Elite Pocket PT <hello@elitepocketpt.com>`.
- The configured webhook is
  `https://www.elitepocketpt.com/api/consultations/resend-webhook`, using
  `CONSULTATION_RESEND_WEBHOOK_SECRET`. Its relevant events are sent, delivered,
  delivery-delayed, failed, bounced, complained and suppressed. Local tests use
  real SDK signature verification and synthetic payloads; live handler delivery
  still needs verification after the approved consultation deployment.
- Set `CONSULTATION_REGISTRATION_ENABLED=true` in Vercel **Production** when the
  owner activates registration, and include it in the subsequent production
  build. Both the page and registration endpoint check this explicit flag.
- Deploy the approved consultation code only with separate owner authorisation.
  Afterwards perform an owner-authorised synthetic end-to-end production check
  of account verification/redemption, consent, approval/release, private report
  access and email/webhook delivery. No production test, email or write is
  authorised by the current task.
- Optional background recovery: set a dedicated `CONSULTATION_WORKER_SECRET`
  (at least 32 characters) and schedule authenticated GET/POST requests to
  `/api/consultations/worker` with `Authorization: Bearer <secret>`. No schedule
  was installed. Without it, release/retry automatically drains the queue and
  the administrator can use **Process queued consultation emails** after an
  interruption. Unknown sends still require reconciliation.
- `CONSULTATION_SITE_ORIGIN` defaults to `https://www.elitepocketpt.com`.
  The test harness supplies a loopback origin and fictional provider credentials.

## Newsletter connection — owner-approved deferred enrolment

Explicit consultation consent is independently recorded, including a decline.
The new adapter reads only the authenticated client's verified email and current
marketing choice. Declining never reads or writes marketing infrastructure.
For an opt-in, it can safely read `newsletter_audience_v1.newsletter_active` and
show an existing active/inactive state without changing any record. Only the
boolean `true` is accepted as explicit consent. New enrolment is clearly shown
as **deferred**, including when the status lookup is unavailable. An inactive
record is never reactivated. The API retains the `pending_connection` status
identifier for compatibility; it does not mean an enrolment job has been queued.

The owner verified the production newsletter contract:

- `newsletter_audience_v1` groups `email_list_signup` by `lower(trim(email))`
  and uses `bool_or(COALESCE(is_active, true))` for `newsletter_active`.
- The existing source constraint permits `kick_start_consultation`; a future
  verified enrolment connection must use this source, not an invented source.
- The metadata lookup returned no canonical newsletter, unsubscribe or
  suppression RPC.

Repository verification found `/api/waitlist` inserting into `landing_waitlist`
and `/api/webinar-registration` inserting/updating `email_list_signup`; the
latter sets existing records active and is not safe to reuse for consultations.
Campaign queue/preview code reads the existing active audience view. None of
these sources establishes complete unsubscribe/suppression handling or an atomic
new-contact enrolment contract. Their code and existing subscriber records are
unchanged.

With `bool_or`, adding one active row can override an existing inactive row.
A separate lookup followed by an insert cannot establish protection against
concurrent requests or a concurrent unsubscribe. Consequently the consultation
adapter has **no subscriber insert, update, upsert, delete or activation toggle**.
Repeated/concurrent requests only read status and cannot create duplicates.
Only the verified email is used for that lookup; no name, assessment, screening,
physiological measurement, report or private note enters newsletter infrastructure.

The existing unsubscribe controls remain authoritative. Changing consultation
consent records the consultation choice; it does not rewrite an independently
existing newsletter subscription. Existing active subscribers remain untouched.
There is no automatic backfill of saved opt-ins. Before future enrolment can be
enabled, verify the actual unsubscribe/suppression writer and all suppression
stores plus atomic duplicate protection, then separately review the adapter.
Retain current consent checks at the time of any eventual enrolment.

This deferral was explicitly approved by the owner and does **not** block
consultation registration, appointments, private reports or transactional
delivery. No additional SQL or production newsletter configuration is required
for the deferred launch. The earlier Auth-trigger blocker is resolved by the
owner-confirmed registration SQL and SMTP setup described above.

Targeted newsletter/webhook regression command:

```sh
node --test tests/consultation-newsletter.test.mjs tests/consultation-delivery.test.mjs tests/consultation-integration.test.mjs tests/consultation-registration.test.mjs tests/newsletter-reliability.test.mjs tests/post-workout-webinar-registration.test.mjs
```

The tests cover explicit/missing/declined consent, saved-consent independence,
verified-identity isolation, exact-email lookup, no health-data transfer,
unchanged active/inactive records, concurrent status requests, explicit deferral,
and signed newsletter/verification/password-recovery webhook events. Unrelated
events return 204 without consultation lookups; invalid/expired signatures are
rejected and consultation-tagged events still require matching provider and
recipient identities. All test addresses, provider responses and credentials
are synthetic. No production emails, database writes or deployment are made.

Validation on 28 November 2026: **138/138 targeted tests passed**, including 15
newsletter/webhook isolation tests; `tsc --noEmit --incremental false` passed;
scoped ESLint passed for `newsletter.ts`, `RegistrationWorkflow.tsx` and the new
newsletter test file. These results validate the deferred adapter, not a future
subscriber-writing implementation or production webhook execution.

## Validation and preservation

Run `node --test tests/consultation-delivery.test.mjs tests/consultation-integration.test.mjs`
and `python3 scripts/test-consultation-isolated.py`. The latter creates disposable
PostgreSQL, applies the unchanged foundation plus the proposed storage SQL,
runs an isolated Next copy with fictional Auth identities, and uses a local
storage/Resend adapter. No production environment is inherited. Both a genuine
provider error shape and real SDK webhook signatures are exercised.

The browser covers registration, draft conflict/recovery, approval, private PDF
generation, final-file review, release, owning-client dashboard/download,
cross-client denial, actual email links through sign-in, safe failure retry,
duplicate concurrent release, webhook replay, uncertain-send reconciliation,
withdrawal and unchanged historical revisions. It verifies one initial outbox
intent and zero unexpected endpoints. The PDF verifier checks all ten pages,
embedded font/logo, full-precision device values, exclusions and text bounds.
Rendered pages are visually reviewed in addition to extraction checks.

Final local validation on 28 November 2026:

| Check | Result |
| --- | --- |
| Consultation integration and delivery tests | 48 passed (26 assessment + 22 delivery) |
| Browser-to-HTTP-to-PostgreSQL workflow | 12 passed |
| Exact owner storage SQL | Passed private access fences and preservation of unrelated bucket/orphan access |
| Downloaded PDF | 10 pages; hash matches stored artifact; automated checks and visual review passed |
| TypeScript | Passed |
| Scoped ESLint | Passed, no warnings |
| Full repository regression | 588 passed, 2 pre-existing failures (590 total) |

The full-suite log is `/private/tmp/consultation-delivery-regression.log`.
The separate founder baseline reproduction is
`/private/tmp/consultation-founder-baseline-check.log`.

The two founder-video regression failures are verified pre-existing. All 24
related video/webinar source, supporting module, fixture and test files match
the saved pre-consultation-integration SHA-256 manifest. Running those two tests
alone reproduces them: one expects a caption/transcript notice absent from the
existing player; the other expects a `figcaption` node that is also absent.
No video functionality or tests were modified.

The complete pre-delivery workspace snapshot is retained at
`/private/tmp/consultation-delivery-before-220seg1u`. No existing development was
reset or committed. The scientific engine and installed foundation migration
remain unchanged. Synthetic PDFs, email HTML and screenshots are retained at
`/private/tmp/consultation-delivery-validation` for review.
