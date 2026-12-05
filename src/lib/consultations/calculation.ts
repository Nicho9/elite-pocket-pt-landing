import { ageOn, bodyComposition, sumSkinfolds, predictions, deviceRmr, deviceMeasurementIssues, compareEnergy, representative, versions, calibreProtocolVersion } from './science';
import type { Document, Profile, Calculation } from './database';

/** Called on the server with immutable inputs obtained from the database. */
export function calculateAssessment(document: Document, profile: Profile, assessedOn: string): Calculation['results'] {
  const age=ageOn(profile.dateOfBirth,assessedOn);
  if(age.value===null || age.value!==document.body.age) throw new Error('CONSULTATION_AGE_MISMATCH');
  const p=document.provenance;
  if(!p.equipmentId.trim() || !p.calibrationRecordId.trim() || !p.measuredAt || p.unitSystem!=='kg_cm_mm_kcal' || !(p.instrumentMaximumMm && p.instrumentMaximumMm>0) || p.repeatabilityProtocolVersion!==versions.repeatability) throw new Error('CONSULTATION_PROVENANCE_REQUIRED');
  return calculatePreview(document);
}

/** Immediate editor feedback only; approval always uses the server attestation. */
export function calculatePreview(document:Document):Calculation['results'] {
  const p=document.provenance;
  const body=bodyComposition(document.body),skinfold=sumSkinfolds(document.body.skinfolds);
  // Reuse the engine's instrument-range validation, without changing raw inputs.
  const rangeErrors=p.instrumentMaximumMm && p.instrumentMaximumMm>0?Object.values(document.body.skinfolds).flatMap(readings=>representative(readings,p.instrumentMaximumMm!).errors):[];
  if(rangeErrors.length){body.value=null;body.errors=Array.from(new Set([...body.errors,...rangeErrors]));skinfold.value=null;skinfold.errors=Array.from(new Set([...skinfold.errors,...rangeErrors]));}
  const predicted=predictions(document.body,body.value?.fatFreeKg??null),rmr=deviceRmr(document.metabolic);
  return {body,skinfold,predicted,rmr,deviceIssues:deviceMeasurementIssues(document.metabolic.device),comparisons:predicted.value?Object.entries(predicted.value).map(([name,value])=>({name,value,difference:compareEnergy(rmr.value,value)})):[]};
}
export const assessmentVersions={body:versions.body,repeatability:versions.repeatability,predictive:versions.predictive,metabolic:versions.metabolic};


/** Preserve the methodology associated with each assessment. */
export function assessmentVersionsFor(document:Document){
  return {
    ...assessmentVersions,
    metabolic:document.metabolic.protocolVersion===calibreProtocolVersion
      ? calibreProtocolVersion
      : assessmentVersions.metabolic
  };
}
