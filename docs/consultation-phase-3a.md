# Consultation Phase 3A — approved scope and implementation boundary

Owner authority: the complete Phase 3A instruction supplied in this conversation on 27 November 2026 supersedes earlier partial instructions. Work remains local, in the landing repository. No deployment is authorised.

## Owner commercial correction — supersedes earlier prescription scope

The AED 499 consultation is a scientific assessment and interpretation service. Personalised nutrition strategies, calorie prescriptions, macronutrient targets and individual training programmes are **not included**. These are separate paid Elite Pocket PT app or VIP personal coaching services. Journey: **ASSESS → UNDERSTAND → TAKE ACTION WITH ELITE POCKET PT**. All three report channels, the public page and synthetic editor use this boundary. Scientific calculation functions remain available for future use without being exposed as included deliverables.

## Commercial definition

- AED 499 standard consultation; 40-minute appointment; 30-minute Calibre recording.
- Jackson–Pollock seven-site assessment. PDF, personalised transactional results email and private results dashboard are all Priority 1.
- Selected complimentary clients; percentage/fixed discounts/custom prices/future prices; recipient-bound invitations with expiry, caps and revocation.
- Appointment and planned recording durations are independently adjustable, including complimentary appointments. Actual recording, selected analysis window and quality evidence never derive from scheduling defaults.
- Equipment hygiene, cleaning and practical delivery are the owner’s responsibility. This does not override software validity checks.

## Authorised local implementation

1. `/consultations`: premium charcoal/blue/cyan service page, official Coach Mike imagery and M.Sc, PGCE, BA (Hons), SENr credentials; concise education, request/invitation/existing-client controls; premium service, never publicly free.
2. Consultations fifth in management, after Admin, VIP Clients, Newsletter, Webinars; shared scoped navigation/guards preserved.
3. Isolated administration: overview, client search/directory, upcoming appointments, profile, assessment editor, history, invitations, pricing, report preview/approval/release, email status/retry/resend/history, conversion reporting. Empty states for unavailable records, no invented commercial statistics.
4. Registration/profile interface: identity/contact, DOB/equation sex, anthropometrics, occupation/activity/training/diet/goals, minimal screening and preparation. Seven independent consent purposes: privacy, processing, physical assessment, metabolic assessment, optional marketing, optional sensitive email summary, optional encrypted attachment. No real signup or data collection.
5. Pure versioned science: JP7, Siri, sum of sites, fat/FFM, BMI/FMI/FFMI, waist ratios, Mifflin, revised Harris–Benedict, Cunningham, quality-gated RMR, comparisons; TDEE and macro functions retained only for future separately authorised services. Full precision; no silent clamps; numerical/boundary/missing tests.
6. Skinfolds: chest/midaxillary/triceps/subscapular/abdominal/suprailiac/thigh; site/orientation guidance; retain all readings; initial two, additional readings when >2 mm; closest acceptable pair; ambiguous/no-pair means repeat. Operational SOP/caliper-specific limits still need owner approval.
7. Calibre: every device field from the architecture audit; separate actual seconds/window seconds/window-average; preparation/conditions/calibration/evidence/notes/quality; never infer average VO2/VCO2 or normalise substrate percentages. 66-second practice session fails. Valid window average ×1440 only under an explicitly versioned proposed evidence gate.
8. Interpretation: body composition, resting metabolism, fuel utilisation, limitations and assessment follow-up. No nutrition prescription or training programme editor.
9. Six-section results UI: profile/body composition/metabolism/fuel/professional interpretation/separate paid next steps; honest charts, compatible history, app/coaching opportunities. Actual client page has no fabricated results. Synthetic results only in administrator-isolated previews.
10. Premium approximately 8–12-page sample PDF with embedded typography, official assets, vector charts, deliberate pagination, full results, interpretation, references, limitations and next steps. Clearly synthetic on every page. Inspect every rendered page.
11. Branded personalised email template/preview: approval-dependent delivery, summary only with separate consent, secure future links, optional marketing only when permitted. Encrypted attachment contract uses a future approved modern processor, not jsPDF legacy encryption. No email calls.
12. Typed contracts: clients/consents/invitations/redemption/quotes/payments/appointments/raw records/revisions/versions/secure drafts/approval/release/private artifacts/delivery/newsletter/audit/history/conversions.
13. Synthetic editor state survives section/tab switching, auth revalidation and component remounts. No plaintext browser storage of health data. Persistence and reload recovery require secure backend integration; limitations and unsaved warnings must be explicit.

## Non-negotiable isolation

Preserve all existing uncommitted work, portal, webinar editor, Post-Workout Nutrition Blueprint, newsletter, auth and subscriptions/VIP entitlements. No backend/Flutter access, SQL, database writes, real health data, real accounts, emails, payments or deployment. No simulated successful saves/releases/redemptions. No production claims for unavailable functions.

## Backend handoff requirements

Trusted immutable administrator authority; verified identity with safe free-account defaults; per-client ownership/RLS; separate consent ledger; atomic token redemption and quote snapshots; optimistic draft revisions/conflicts; encrypted recovery/key management; immutable approved report snapshot and private PDF artifacts; durable release/delivery outbox, provider idempotency plus database uniqueness, signed deduplicated webhooks, retry/resend audit; canonical consent/suppression-aware newsletter adapter with no health data; verified conversion attribution. All read/write operations must enforce authority independently of frontend guards. Provider/hosting/legal approval and retention/deletion policies remain release gates.

## Required validation and handoff

Production build; TypeScript; scoped lint; scientific regression and independent audit vectors; management/consultation browser tests; responsive desktop/mobile; PDF generation and every-page visual inspection; email inspection; preservation hashes. Newsletter draft-preservation remains a mandatory separate pre-deployment gate from `webinar-editor-validation.md` and must not be claimed fixed.

Return implementation summary, all changed files, test outcomes, local public/admin/client preview URLs, PDF and email locations, backend contracts, remaining scientific/security/release blockers, preservation confirmation. Stop for owner visual inspection. Do not deploy.
