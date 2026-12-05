import { deviceFields, skinfoldSites, type AssessmentRevision, type ClientProfile, type DeviceMeasurements } from "./contracts";
import { versions } from "./science";

/** Deliberately synthetic; never a genuine consultation client or released record. */
export const sampleClient: ClientProfile = { id: "synthetic-client", authUserId: null, firstName: "Alex", surname: "Sample", email: "alex@example.test", phone: "Not provided — synthetic", dateOfBirth: "1996-06-15", equationSex: "male", occupation: "Example desk-based role", dailyActivity: "Mixed daily activity", trainingFrequency: 3, trainingExperience: "Intermediate", trainingType: "Resistance training", dietaryHabits: "Example balanced meal pattern", goals: ["Body recomposition", "Training consistency"], healthScreening: "Synthetic screening only; no real health information.", medications: "Not assessed — synthetic", recentIllness: "Not assessed — synthetic", preparation: "Preparation to be reviewed individually." };
export function newSyntheticAssessment(): AssessmentRevision {
  const values = [12, 14, 10, 16, 18, 14, 16];
  return {
    id: "synthetic-revision", assessmentId: "synthetic-assessment", clientId: sampleClient.id, revision: 1, assessedOn: "2026-11-27", createdBy: "synthetic-coach", versions: { ...versions }, state: "draft", privateNotes: "PRIVATE ADMINISTRATOR NOTE — must never appear in client reports.",
    body: { sex: "male", age: 30, weightKg: 80, heightCm: 180, waistCm: 82, hipCm: 98, restingHeartRate: null, systolic: null, diastolic: null, skinfolds: Object.fromEntries(skinfoldSites.map((site, i) => [site, [values[i]-.5, values[i]+.5]])) as AssessmentRevision["body"]["skinfolds"] },
    metabolic: { measuredAt: "2026-11-27T08:00", type: "resting", actualDurationSeconds: 1800, analysisStartSeconds: 600, analysisEndSeconds: 900, analysisAverageKcalMin: 1.25, preparation: "Synthetic: overnight preparation reviewed with coach.", conditions: "Synthetic: quiet, comfortable indoor setting; reclined.", calibration: "Synthetic: device preparation and calibration documented.", coachNotes: "Synthetic quality review; not clinical evidence.", preparationConfirmed: true, calibrationConfirmed: true, qualityReviewed: true, evidence: { source: "validated_export", reference: "SYNTHETIC EVIDENCE ONLY — no real device session", vo2CvPercent: 5, vco2CvPercent: 6 }, protocolVersion: versions.metabolic,
      device: { ...Object.fromEntries(deviceFields.map(([key]) => [key, null])) as DeviceMeasurements, averageKcalMin: 1.29, peakKcalMin: 1.6, totalKcal: 38.7, rer: .82, fatPercent: 54, carbPercent: 37, peakFatPercent: 67, peakCarbPercent: 48, fatKcal: 20.9, carbKcal: 14.3, peakVo2: .36, averageRespiratoryRate: 13, peakRespiratoryRate: 16, averageMinuteVolume: 7, peakMinuteVolume: 8.5, averageTidalVolume: .54, peakTidalVolume: .65, exhaledCo2Percent: 4.1, exhaledO2Percent: 16.8, respiratoryUniformity: 91, tidalUniformity: 88, inhaleExhaleRatio: .8, breathCount: 390 } },
    interpretation: {
      bodyComposition: "Synthetic interpretation: review the sum of seven skinfolds independently of the body fat estimate. The estimate uses the selected adult equation and does not directly measure skeletal muscle.",
      restingMetabolism: "Synthetic interpretation: only an eligible resting analysis window supports a device-derived RMR. Resting energy expenditure is not a daily calorie prescription. Predictive comparisons provide population-based context.",
      fuelUtilisation: "Synthetic interpretation: RER and device-reported fat and carbohydrate utilisation describe the recorded session. Values are retained independently. Resting fuel use does not predict long-term fat loss.",
      limitations: "All observations and quality evidence in this preview are fictional. Interpretation depends on preparation, technique, equation applicability and adequate steady-state evidence. No diagnosis is made.",
      followUp: "Agree whether a repeat assessment would be useful. Compare separately dated results only with sufficiently compatible methods and test conditions.",
    },
  };
}
