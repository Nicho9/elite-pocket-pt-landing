# Consultation backend handoff — proposed, not operational

Phase 3A has no consultation API implementation or database migration. `src/lib/consultations/contracts.ts` contains proposed TypeScript interfaces; it does not claim an existing schema. The landing repo is the only repository inspected or modified. No backend work is implied by these names.

## Assessment-only report contract

The current service version is `consultation-service-2026-11-assessment-only-v2`; report template `consultation-assessment-only-v2`. `AssessmentRevision` contains raw body/metabolic inputs and `AssessmentInterpretation` (body composition, resting metabolism, fuel utilisation, limitations, assessment follow-up). It does not contain a nutrition prescription. The whitelist projector excludes legacy prescription/advice fields and the unused nutrition engine version from all report channels. Future backend integration must enforce the same boundary, with a new immutable revision if report content changes. Do not migrate, overwrite or release earlier records automatically.

The pure nutrition/TDEE engine and its input type are retained for future separately authorised paid services. They are not an included consultation feature or approval requirement. App/VIP marketing remains separate from report delivery consent, and no entitlement is granted by an assessment.

## State and ownership boundaries

Keep identity, consultation membership, appointment, assessment revision, publication, payment and delivery separate:

| Aggregate | Proposed lifecycle / invariant |
|---|---|
| Registration | invited → registered; verified `authUserId`; no entitlement changes |
| Appointment | scheduled → in_progress → completed; cancelled/no_show alternatives |
| Assessment revision | in_progress → draft → ready_for_review → approved; subsequent edit creates a new revision |
| Report | private → generating → ready → released; withdrawal is audited |
| Payment | not_required / unpaid / pending / paid / refunded; zero-price is never a paid transaction |
| Email | queued → processing → accepted → delivered; deferred/failed/bounced tracked separately |

One consultation client is associated with one verified existing/new Auth identity. Never resolve privileged identity from a user-editable email or profile field alone. Do not infer consultation or personal coaching membership from subscription tier, app VIP tags or newsletter audience. Client URLs, report IDs, artifact IDs and history IDs must all be checked against the authenticated owner's released records server-side. Existing frontend guards are navigation controls, not a substitute for authority/RLS. Before any privileged write, independently verify that the current `User.role` source cannot be promoted by the user. Phase 3A does not change that existing rule or establish database policy correctness.

## Required contracts

1. **Profiles and consent:** minimum contact/lifestyle/screening fields; encrypted sensitive columns/storage where required; independent versioned, timestamped granted/declined/withdrawn consent ledger. No preselected marketing. A verified free website account must have no subscription/coaching/admin grant. Record identity-link provenance and prevent duplicate identities.
2. **Pricing:** integer fils, original standard price/version, explicit adjustment and its authority, discount, final agreed price and payment status independently frozen. Support future effective prices, percentage/fixed/custom/complimentary offers. Link a quote snapshot to appointment/invitation rather than recalculating historical prices. No consultation paths into existing app billing.
3. **Invitations:** server-generated high-entropy unique tokens, store only token hashes; verified recipient binding; expiry/timezone, redemption count/cap, revocation and quote association. Atomic redemption and rate limits; idempotency and replay/concurrent redemption tests. No anonymous list/search of recipients. Invitation access must not create app entitlements.
4. **Appointments:** startsAt plus timezone, independently configurable appointment and planned recording minutes. Scheduling values do not overwrite actual recording or scientific evidence.
5. **Measurements:** every raw reading, units, timestamps, operator, equipment/calibration, approved caliper limits, landmarks and protocol versions; complete device-reported values with original source fidelity. Evidence files private and attributable. Never derive missing average VO₂/VCO₂ from peak or percentages.
6. **Revisions and calculations:** optimistic `expectedRevision`; reject stale saves with conflict details, never last-write-wins over unsaved work. Keep raw inputs, outputs, errors, warnings, calculation versions, reviewer, provenance and hashes. New follow-up creates a separately dated assessment; history is not overwritten or recalculated with current coefficients.
7. **Report approval:** authoritative server validation of identity/consent/required values/scientific quality, assessment-only commercial scope and current revision. Approve immutable whitelist snapshot, excluding private notes and detailed screening. All three channels use its identifier and hash. Missing measured RMR may be shown as unverified only with clearly labelled predictive comparisons and professional approval; it cannot be represented as measured.
8. **Private artifacts:** generate PDF on approved server/worker, private bucket with ownership checks. Downloads authenticated, short-lived and revocable; never public object URLs. `Cache-Control: private, no-store`, no sensitive filenames/query strings, private temporary files, artifact/template version, SHA256, expiry/deletion and audit. Current jsPDF template uses embedded licensed Geist, official images and vector graphics; production requires content/long-text rendering tests on actual approved content.
9. **Delivery:** transactional outbox tied to immutable release. Unique `(report revision, recipient, delivery intent)` and explicit resend intent; provider idempotency plus local uniqueness. Handle worker crash after provider acceptance, bounded retries/backoff, permanent bounce, signed/replay-deduplicated provider webhooks and durable attempt history. Accepted is not delivered. Resend sends the same approved revision and rechecks current destination/consent; edited content requires new approval. Delivery failure does not rewrite report data or revert release silently.
10. **Newsletter:** explicit consent adapter only; necessary name/email and consent version/time/source. Existing queue reads `newsletter_audience_v1`, `newsletter_active=true`, excluding admin, with canonical segments (`src/app/api/admin/newsletter/queue/route.ts`). Existing waitlist/webinar paths have webinar-specific consent/provenance and may send email; they are not a generic consultation signup API (`src/app/api/waitlist/route.ts`, `src/app/api/webinar-registration/route.ts`). Confirm canonical unsubscribe/suppression semantics with backend owner. Do not re-enable an unsubscribe or map consultation access to mandatory newsletter consent. No measurements, screening, medications, report URLs or private notes enter marketing tables/providers.
11. **Conversion events:** issue/redeem/register/complete/release/opt-in/app-interest/coaching-enquiry and independently verified subscription/coaching conversion. Attribution must reference a verifiable event and its permissible source. Avoid sensitive properties and URLs in analytics. Missing data displays unavailable, not zero success.
12. **Audit, retention and deletion:** access/revision/approval/release/download/delivery/consent events with redacted logs, least privilege, retention schedule, deletion/export workflow, backup restoration and incident procedure. No browser service-role credentials.

## Secure editing and recovery

Current previews hold only synthetic state in memory scoped to the signed-in administrator. They survive section switches, browser tab switching, auth revalidation and React remounts. They deliberately **do not recover after full reload**, and show an explicit warning and native unsaved-change prompt. No health values are stored in localStorage/sessionStorage/IndexedDB. They must remain restricted to fictional data until a secure recovery service exists.

Production: authenticated encrypted server drafts with acknowledged revision numbers; debounced autosave only after trusted authority and client association; visible saving/saved/offline/error/conflict state; hold unsent edits in memory and retry after connectivity recovery. Auth refresh must not replace a dirty document. On reauthentication, restore by owner/document/revision and show conflict reconciliation before applying newer remote state. Use a stable store independent of auth-render gates. If crash/offline recovery is required, design a separately reviewed encrypted local envelope with session-bound keys, expiry, identity isolation and sign-out purge; never put key beside ciphertext in browser storage. Plaintext browser health-data recovery is not an acceptable fallback.

## PDF and email privacy

Release workflow: validate revision → approve snapshot → durable artifact job → generate/check PDF → mark artifact ready → atomic release/outbox → transactional email. An email delivery outage should be visible and retryable without duplicate release. Never email an unapproved draft. Content changes invalidate prior approval.

The current email template is an unsent synthetic preview with disabled secure-access links. Production must use verified recipient, purpose-specific current consent, approved snapshot, real authenticated dashboard/download endpoints and a vetted sender. Reuse the existing server-only Resend infrastructure only after provider/hosting and sensitive-data processing approval; do not reuse marketing queue/sending/tracking. No pixels, newsletter redirect URLs or health details in subjects. Default email is a neutral completion notice with authenticated links. Summary requires separate sensitive-email consent. Marketing opportunities require their own permission and remain removable independently. Essential results delivery is not conditional on newsletter consent.

Attachments require separate explicit permission **and** applicable privacy approval, a reviewed AES-256 PDF processor, strong random passphrase, approved separate password channel, recipient verification and expiry/handling policies. jsPDF legacy encryption is not used. Phase 3A generates only an unencrypted, clearly fictional sample; no live attachment or sensitive email exists. Cross-client authorization and PDF tampering tests are release requirements.

## Owner and professional approvals before real data

- Final skinfold technique, repeatability and caliper limits; predictive population applicability; Calibre preparation/calibration/steady-state operational SOP and verifiable source evidence. See `consultation-science.md`.
- Service licensing/professional scope, controller/processor responsibilities, consent text/version, retention, hosting regions, backups and cross-border email/PDF processing require UAE-qualified review. The UAE government's [data-protection overview](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) and [health ICT overview](https://u.ae/en/about-the-uae/digital-uae/whole-of-government-approach/digital-health/ict-in-the-health-sector) identify potentially relevant frameworks. [Federal Law 2/2019](https://uaelegislation.gov.ae/en/legislations/1209/download), [implementing regulation 32/2020](https://uaelegislation.gov.ae/en/legislations/1444/download) and [PDPL 45/2021](https://www.uaelegislation.gov.ae/en/legislations/1972/download) need applicability assessment, including health-data location restrictions and relevant exceptions. This implementation makes no compliance determination and does not assume the existing Supabase/Resend regions are approved.
- Secure client association and non-editable administrator authority, per-client authorization/RLS, secure draft recovery and all release/delivery contracts must pass staging tests before real-data entry is enabled.
- The five booked appointments are not imported or fabricated. Their complimentary quote/payment states must be entered only through the approved secure workflow.

## Shortest safe next sequence

1. Owner visual/scientific review of this isolated phase.
2. Backend developer implements identity/consent, ownership, secure revisions/drafts, invitations/quotes and required audit controls in the separately authorised backend workstream.
3. Integrate actual profile/appointment/measurement flows with conflict recovery and independently validated calculations. Keep live payments, auto-booking and Calibre import deferred.
4. Connect immutable approval, private PDF generation/storage/download and transactional outbox/delivery with staged test recipients only when authorised.
5. Validate two-client isolation, administrator tampering, draft reload/offline recovery, revocation, consent withdrawal, idempotent release/resend and all three delivery channels end to end.
6. Complete the **existing newsletter composer tab-switch/auth-refresh/reload draft-preservation gate** before any deployment. Phase 3A neither redesigns the composer nor claims that issue fixed.
7. Owner approves the fully connected operational workflow and a separate deployment. If these gates are unfinished next week, this synthetic interface must not be used to hold the five clients' real health data.
