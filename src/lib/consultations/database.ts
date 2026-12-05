import type { Anthropometry, AssessmentInterpretation, ClientProfile, MetabolicSession, MeasurementProvenance } from './contracts';
import type { ReportSnapshot } from './reportTypes';
import { ageOn, versions } from './science';

export type Profile = Omit<ClientProfile, 'id' | 'authUserId' | 'email'>;
export type Document = {
  body: Anthropometry; metabolic: MetabolicSession; interpretation: AssessmentInterpretation; privateNotes: string;
  provenance: Omit<MeasurementProvenance, 'operatorId' | 'enteredAt' | 'instrumentMaximumMm'> & { instrumentMaximumMm: number | null };
};
export type Calculation = { calculation_hash: string; results: Pick<ReportSnapshot, 'skinfold'|'body'|'predicted'|'rmr'|'deviceIssues'|'comparisons'>; versions: ReportSnapshot['versions']; engine_sha256: string };
export type Revision = { id: string; revision: number; input_hash: string; document: Document; profile_snapshot: Profile; saved_at: string; calculation: Calculation | null };
export type Assessment = { id: string; client_id: string; appointment_id: string; editor_id: string; assessed_on: string; head_revision: number; revisions: Revision[]; client?:Client; appointment?:Appointment; reports?:Report[] };
export type Client = { id: string; auth_user_id: string|null; verified_email: string; profile: Partial<Profile>; profile_revision: number; consents?: Consent[] };
export type Consent = { purpose: string; granted: boolean; wording_version: string; recorded_at: string };
export type Invitation = { id: string; recipient_email: string; final_fils: number; standard_fils: number; adjustment: string; expires_at: string; revoked_at: string|null; redeemed_by: string|null; appointment_minutes: number; recording_minutes: number };
export type Appointment = { id: string; client_id: string; invitation_id: string; starts_at: string; timezone: string; appointment_minutes: number; recording_minutes: number; status: string; payment_status: string; revision: number };
export type Report = { id: string; client_id: string; revision_id: string; released_at: string|null; withdrawn_at: string|null; snapshot_hash: string; replaces_report_id: string|null };
export type Delivery = {id:string; report_id:string; status:string; attempt:number; provider_id:string|null; recipient_email:string; recipient_user_id:string|null; content_mode:string; intent:string; created_at:string; providerStatus?:string};
export type Overview = { clients: Client[]; invitations: Invitation[]; appointments: Appointment[]; assessments: Omit<Assessment,'revisions'>[]; reports: Report[]; deliveries: Delivery[] };
export type DraftAck = { revisionId: string; revision: number; inputHash: string; acknowledgedAt: string };
export type Artifact = {id:string;sha256:string;byteLength:number;templateVersion:string};
export type ReportResponse = { reportId: string; snapshot: ReportSnapshot; snapshotHash: string; releasedAt: string|null; withdrawnAt: string|null; replacesReportId: string|null; artifact:Artifact|null };

export const emptyProfile = (): Profile => ({firstName:'',surname:'',phone:'',dateOfBirth:'',equationSex:null,occupation:'',dailyActivity:'',trainingFrequency:null,trainingExperience:'',trainingType:'',dietaryHabits:'',goals:[],healthScreening:'',medications:'',recentIllness:'',preparation:''});
export function newDocument(profile: Partial<Profile>, assessedOn: string): Document {
  return {
    body:{sex:profile.equationSex??null,age:ageOn(profile.dateOfBirth??'',assessedOn).value,weightKg:null,heightCm:null,waistCm:null,hipCm:null,restingHeartRate:null,systolic:null,diastolic:null,skinfolds:{chest:[null,null],midaxillary:[null,null],triceps:[null,null],subscapular:[null,null],abdominal:[null,null],suprailiac:[null,null],thigh:[null,null]}},
    metabolic:{measuredAt:'',type:'resting',actualDurationSeconds:null,analysisStartSeconds:null,analysisEndSeconds:null,analysisAverageKcalMin:null,preparation:'',conditions:'',calibration:'',coachNotes:'',preparationConfirmed:false,calibrationConfirmed:false,qualityReviewed:false,evidence:{source:'unavailable',reference:'',vo2CvPercent:null,vco2CvPercent:null},protocolVersion:versions.metabolic,device:{averageKcalMin:null,peakKcalMin:null,totalKcal:null,rer:null,fatPercent:null,carbPercent:null,peakFatPercent:null,peakCarbPercent:null,fatKcal:null,carbKcal:null,averageVo2:null,peakVo2:null,averageRelativeVo2:null,peakRelativeVo2:null,averageVco2:null,averageRespiratoryRate:null,peakRespiratoryRate:null,averageMinuteVolume:null,peakMinuteVolume:null,averageTidalVolume:null,peakTidalVolume:null,exhaledCo2Percent:null,exhaledO2Percent:null,respiratoryUniformity:null,tidalUniformity:null,inhaleExhaleRatio:null,breathCount:null}},
    interpretation:{bodyComposition:'',restingMetabolism:'',fuelUtilisation:'',limitations:'',followUp:''},privateNotes:'',
    provenance:{equipmentId:'',calibrationRecordId:'',landmarkProtocolVersion:'jp7-seven-site',repeatabilityProtocolVersion:versions.repeatability,instrumentMaximumMm:null,measuredAt:'',unitSystem:'kg_cm_mm_kcal'},
  };
}

export const consentVersion = 'consultation-consent-2026-11-v1';
export const consentChoices = [
  {purpose:'privacy',label:'I have read the privacy notice and understand how my consultation information is handled.'},
  {purpose:'assessment_processing',label:'I consent to storing and processing my profile and assessment information to provide this consultation and its private results.'},
  {purpose:'physical_assessment',label:'I consent to skinfold and anthropometric measurements for this assessment.'},
  {purpose:'metabolic_assessment',label:'I consent to the Calibre metabolic assessment and professional interpretation of its results.'},
  {purpose:'marketing',label:'I would like to receive the newsletter and marketing updates (optional; I can withdraw this choice).'},
  {purpose:'sensitive_email_summary',label:'I consent to a sensitive assessment summary by email (optional; not enabled in this phase).'},
  {purpose:'encrypted_attachment',label:'I consent to an encrypted PDF attachment (optional; not enabled in this phase).'},
] as const;

export function reviewSnapshot(revision: Revision, assessedOn: string): ReportSnapshot {
  if (!revision.calculation) throw new Error('Server calculations are required.');
  const p=revision.profile_snapshot,d=revision.document;
  return {synthetic:false,templateVersion:'consultation-assessment-only-v2',versions:revision.calculation.versions,name:`${p.firstName} ${p.surname}`,assessedOn,
    profile:{occupation:p.occupation??'',activity:p.dailyActivity??'',training:p.trainingType??'',goals:p.goals??[]},raw:d.body,...revision.calculation.results,
    device:d.metabolic.device,quality:{actualSeconds:d.metabolic.actualDurationSeconds,startSeconds:d.metabolic.analysisStartSeconds,endSeconds:d.metabolic.analysisEndSeconds,averageKcalMin:d.metabolic.analysisAverageKcalMin,evidenceSource:d.metabolic.evidence.source},
    interpretation:d.interpretation,publication:'Administrator review — not approved or released'};
}
