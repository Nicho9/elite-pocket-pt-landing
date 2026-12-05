import type { AssessmentRevision } from "./contracts";
import { sampleClient } from "./fixtures";
import { bodyComposition, sumSkinfolds, predictions, deviceRmr, compareEnergy, versions, compatibleHistory, deviceMeasurementIssues } from "./science";

/** Assessment-only whitelist. Legacy prescriptions, coaching advice and private notes never enter reports. */
export function buildSyntheticReport(assessment: AssessmentRevision) {
  if (assessment.assessmentId !== "synthetic-assessment" || assessment.clientId !== sampleClient.id) throw new Error("Phase 3A accepts the isolated synthetic fixture only.");
  if (!compatibleHistory(assessment, { versions })) throw new Error("Unknown calculation version; historical outputs must not be recalculated with a new engine.");
  const body = bodyComposition(assessment.body), predicted = predictions(assessment.body, body.value?.fatFreeKg ?? null), rmr = deviceRmr(assessment.metabolic);
  return {
    synthetic: true as const, templateVersion: "consultation-assessment-only-v2",
    versions: { body: assessment.versions.body, repeatability: assessment.versions.repeatability, predictive: assessment.versions.predictive, metabolic: assessment.versions.metabolic },
    name: `${sampleClient.firstName} ${sampleClient.surname}`, assessedOn: assessment.assessedOn,
    profile: { occupation: sampleClient.occupation, activity: sampleClient.dailyActivity, training: sampleClient.trainingType, goals: sampleClient.goals },
    raw: structuredClone(assessment.body), skinfold: sumSkinfolds(assessment.body.skinfolds), body, predicted, rmr,
    device: { ...assessment.metabolic.device }, deviceIssues: deviceMeasurementIssues(assessment.metabolic.device),
    quality: { actualSeconds: assessment.metabolic.actualDurationSeconds, startSeconds: assessment.metabolic.analysisStartSeconds, endSeconds: assessment.metabolic.analysisEndSeconds, averageKcalMin: assessment.metabolic.analysisAverageKcalMin, evidenceSource: assessment.metabolic.evidence.source },
    comparisons: predicted.value ? Object.entries(predicted.value).map(([name, value]) => ({ name, value, difference: compareEnergy(rmr.value, value) })) : [],
    interpretation: {
      bodyComposition: assessment.interpretation?.bodyComposition ?? "",
      restingMetabolism: assessment.interpretation?.restingMetabolism ?? "",
      fuelUtilisation: assessment.interpretation?.fuelUtilisation ?? "",
      limitations: assessment.interpretation?.limitations ?? "",
      followUp: assessment.interpretation?.followUp ?? "",
    },
    publication: "Synthetic preview — not approved or released" as const,
  };
}
export type ReportSnapshot = Omit<ReturnType<typeof buildSyntheticReport>, 'synthetic'|'publication'> & {synthetic:boolean;publication:string};
