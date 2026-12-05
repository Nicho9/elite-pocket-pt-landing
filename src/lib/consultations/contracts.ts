/** Proposed contracts only. No database, auth, billing or delivery implementation. */
export const consultationService = Object.freeze({
  version: "consultation-service-2026-11-assessment-only-v2", currency: "AED", standardPriceFils: 49900,
  appointmentMinutes: 40, recordingMinutes: 30,
  protocol: "Jackson–Pollock seven-site skinfold assessment",
  credentials: "M.Sc, PGCE, BA (Hons), SENr",
  journey: "Assess → Understand → Take action with Elite Pocket PT",
  scope: "Scientific assessment and professional interpretation of findings",
  paidNextStep: "Personalised nutrition strategies, calorie prescriptions, macronutrient targets and individual training programmes are separate paid app or VIP coaching services, not included in the consultation.",
  deliverables: ["Professional downloadable PDF report", "Personalised assessment results email", "Private online results dashboard"],
});
export type EquationSex = "male" | "female";
export type ConsentPurpose = "privacy" | "assessment_processing" | "physical_assessment" | "metabolic_assessment" | "marketing" | "sensitive_email_summary" | "encrypted_attachment";
export type ConsentRecord = { id: string; clientId: string; purpose: ConsentPurpose; granted: boolean; version: string; recordedAt: string; withdrawnAt: string | null; source: string };
export type ClientProfile = {
  id: string; authUserId: string | null; firstName: string; surname: string; email: string; phone: string;
  dateOfBirth: string; equationSex: EquationSex | null; occupation: string; dailyActivity: string;
  trainingFrequency: number | null; trainingExperience: string; trainingType: string; dietaryHabits: string;
  goals: string[]; healthScreening: string; medications: string; recentIllness: string; preparation: string;
};
export type PricingAdjustment = { kind: "standard" | "complimentary" | "percentage" | "fixed" | "custom"; value: number };
export type Quote = { currency: "AED"; standardPriceFils: number; discountFils: number; finalPriceFils: number; adjustment: PricingAdjustment; paymentStatus: "not_required" | "unpaid" | "pending" | "paid" | "refunded"; authorisedBy: string | null; priceVersion: string };
export type Invitation = { id: string; recipientEmail: string; tokenHash: string; expiresAt: string; redemptionLimit: number; redemptionCount: number; revokedAt: string | null; quoteId: string; createdBy: string };
export type Redemption = { invitationId: string; authUserId: string; redeemedAt: string; idempotencyKey: string };
export type Appointment = { id: string; clientId: string; startsAt: string; timezone: string; appointmentMinutes: number; plannedRecordingMinutes: number; quoteId: string; status: "scheduled" | "in_progress" | "completed" | "cancelled" | "no_show" };
export const skinfoldSites = ["chest", "midaxillary", "triceps", "subscapular", "abdominal", "suprailiac", "thigh"] as const;
export type SkinfoldSite = typeof skinfoldSites[number];
export type Anthropometry = { sex: EquationSex | null; age: number | null; weightKg: number | null; heightCm: number | null; waistCm: number | null; hipCm: number | null; restingHeartRate: number | null; systolic: number | null; diastolic: number | null; skinfolds: Record<SkinfoldSite, (number | null)[]> };
export const deviceFields = [
  ["averageKcalMin", "Average calorie burn rate", "kcal/min"], ["peakKcalMin", "Peak calorie burn rate", "kcal/min"], ["totalKcal", "Total calories", "kcal"],
  ["rer", "Average RER", "ratio"], ["fatPercent", "Average fat utilisation", "%"], ["carbPercent", "Average carbohydrate utilisation", "%"],
  ["peakFatPercent", "Peak fat utilisation", "%"], ["peakCarbPercent", "Peak carbohydrate utilisation", "%"], ["fatKcal", "Total fat utilisation", "kcal"], ["carbKcal", "Total carbohydrate utilisation", "kcal"],
  ["averageVo2", "Average VO₂", "L/min"],
  ["peakVo2", "Peak VO₂", "L/min"],
  ["averageRelativeVo2", "Average relative VO₂", "mL/kg/min"],
  ["peakRelativeVo2", "Peak relative VO₂", "mL/kg/min"],
  ["averageVco2", "Average VCO₂", "L/min"], ["averageRespiratoryRate", "Average respiratory rate", "breaths/min"], ["peakRespiratoryRate", "Peak respiratory rate", "breaths/min"],
  ["averageMinuteVolume", "Average minute volume", "L/min"], ["peakMinuteVolume", "Peak minute volume", "L/min"],
  ["averageTidalVolume", "Average tidal volume", "L"], ["peakTidalVolume", "Peak tidal volume", "L"],
  ["exhaledCo2Percent", "Average exhaled CO₂", "%"], ["exhaledO2Percent", "Average exhaled O₂", "%"],
  ["respiratoryUniformity", "Respiratory rate uniformity", "%"], ["tidalUniformity", "Tidal volume uniformity", "%"], ["inhaleExhaleRatio", "Average inhale/exhale ratio", "ratio"], ["breathCount", "Breath count", "breaths"],
] as const;
type AdditionalGasField = "averageVo2" | "averageRelativeVo2" | "peakRelativeVo2" | "averageVco2";
export type DeviceMeasurements =
  Record<Exclude<typeof deviceFields[number][0], AdditionalGasField>, number | null>
  & Partial<Record<AdditionalGasField, number | null>>;
export type MetabolicSession = {
  measuredAt: string; type: "resting" | "practice" | "exercise"; actualDurationSeconds: number | null;
  analysisStartSeconds: number | null; analysisEndSeconds: number | null; analysisAverageKcalMin: number | null;
  preparation: string; conditions: string; calibration: string; coachNotes: string;
  preparationConfirmed: boolean; calibrationConfirmed: boolean; qualityReviewed: boolean;
  evidence: { source: "unavailable" | "validated_export" | "device_window_report"; reference: string; vo2CvPercent: number | null; vco2CvPercent: number | null };
  protocolVersion: string; device: DeviceMeasurements;
};
/** Retained calculation input for future, separately authorised paid services. Not consultation data. */
export type NutritionPrescription = {
  basis: "measured" | "mifflin" | "harris" | "cunningham"; activityFactor: number | null;
  calorieAdjustment: number | null; prescribedKcal: number | null;
  mode: "grams" | "grams_per_kg"; protein: number | null; carbohydrate: number | null; fat: number | null;
  nutritionNotes: string; trainingNotes: string; lifestyleNotes: string; followUp: string;
};
export type CalculationVersions = { body: string; repeatability: string; predictive: string; metabolic: string; nutrition: string };
export type AssessmentInterpretation = {
  bodyComposition: string; restingMetabolism: string; fuelUtilisation: string;
  limitations: string; followUp: string;
};
export type AssessmentRevision = {
  id: string; assessmentId: string; clientId: string; revision: number; assessedOn: string; createdBy: string;
  versions: CalculationVersions; body: Anthropometry; metabolic: MetabolicSession; interpretation: AssessmentInterpretation;
  privateNotes: string; state: "in_progress" | "draft" | "ready_for_review" | "approved" | "superseded";
};
export type ReleasedReport = { id: string; clientId: string; revisionId: string; approvedBy: string; approvedAt: string; releasedAt: string | null; state: "private" | "generating" | "ready" | "released" | "withdrawn"; snapshotHash: string; artifactId: string | null };
export type PdfArtifact = { id: string; reportId: string; privateStorageKey: string; sha256: string; templateVersion: string; generatedAt: string; encryption: "none" | "approved_aes256" };
export type EmailDelivery = { id: string; reportId: string; recipientUserId: string; verifiedEmail: string; consentIds: string[]; idempotencyKey: string; providerId: string | null; status: "queued" | "processing" | "accepted" | "delivered" | "deferred" | "failed" | "bounced"; attempts: { at: string; outcome: string; retryable: boolean }[]; resendOf: string | null };
export type SecureDraft = { assessmentId: string; ownerId: string; expectedRevision: number; revision: AssessmentRevision; idempotencyKey: string };
export type NewsletterOptIn = { email: string; name: string; consentId: string; consentVersion: string; grantedAt: string; source: "consultation" };
export type AuditEvent = { actorId: string; action: string; resourceId: string; at: string; correlationId: string };
export type ConversionEvent = { clientId: string; kind: "invitation_issued" | "invitation_redeemed" | "registered" | "completed" | "report_released" | "newsletter_opt_in" | "app_interest" | "verified_subscription" | "coaching_enquiry" | "verified_coaching"; occurredAt: string; verificationReference: string | null };
export type ConsultationRegistration = { clientId: string; authUserId: string; invitationId: string | null; status: "invited" | "registered"; registeredAt: string | null; consentIds: string[] };
export type QuoteRecord = Quote & { id: string; clientId: string | null; createdAt: string; acceptedAt: string | null; appointmentId: string | null };
export type MeasurementProvenance = { operatorId: string; equipmentId: string; calibrationRecordId: string; landmarkProtocolVersion: string; repeatabilityProtocolVersion: string; instrumentMaximumMm: number; measuredAt: string; enteredAt: string; unitSystem: "kg_cm_mm_kcal" };
export type AssessmentCalculationSnapshot = { revisionId: string; versions: CalculationVersions; rawInputHash: string; calculatedAt: string; outputs: Record<string,number|null>; errors: string[]; warnings: string[]; reviewerId: string | null };
export type HistoricalAssessment = { assessmentId: string; clientId: string; assessedOn: string; immutableRevisionId: string; calculationSnapshot: AssessmentCalculationSnapshot; provenance: MeasurementProvenance; reportId: string | null };
export type DraftSaveResult = { status: "saved"; revision: number; acknowledgedAt: string } | { status: "conflict"; serverRevision: number; recoverableRevisionId: string };
export type ReportReleaseCommand = { revisionId: string; expectedRevision: number; approvedCalculationHash: string; consentIds: string[]; idempotencyKey: string };
export interface ConsultationBackend {
  /** Must enforce immutable role authority, ownership, RLS and idempotency server-side. */
  saveDraft(input: SecureDraft): Promise<{ revision: number; acknowledgedAt: string }>;
  releaseReport(input: { revisionId: string; expectedRevision: number; idempotencyKey: string }): Promise<ReleasedReport>;
  getOwnReleasedReports(): Promise<ReleasedReport[]>;
  redeemInvitation(input: { token: string; idempotencyKey: string }): Promise<Redemption>;
  requestDelivery(input: { reportId: string; mode: "retry" | "resend"; idempotencyKey: string }): Promise<EmailDelivery>;
}
