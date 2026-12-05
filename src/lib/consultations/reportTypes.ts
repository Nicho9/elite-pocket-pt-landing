import type {Anthropometry, AssessmentInterpretation, CalculationVersions, DeviceMeasurements, MetabolicSession} from './contracts';
import type {bodyComposition, sumSkinfolds, predictions, deviceRmr, deviceMeasurementIssues, compareEnergy} from './science';

/** Production report contract, independent of development fixtures and preview routes. */
export type ReportSnapshot = {
  synthetic: boolean; templateVersion: string; publication: string;
  versions: Omit<CalculationVersions, 'nutrition'>;
  name: string; assessedOn: string;
  profile: {occupation: string; activity: string; training: string; goals: string[]};
  raw: Anthropometry;
  skinfold: ReturnType<typeof sumSkinfolds>;
  body: ReturnType<typeof bodyComposition>;
  predicted: ReturnType<typeof predictions>;
  rmr: ReturnType<typeof deviceRmr>;
  device: DeviceMeasurements;
  deviceIssues: ReturnType<typeof deviceMeasurementIssues>;
  quality: {actualSeconds: number|null; startSeconds: number|null; endSeconds: number|null; averageKcalMin: number|null; evidenceSource: MetabolicSession['evidence']['source']};
  comparisons: {name: string; value: number|null; difference: ReturnType<typeof compareEnergy>}[];
  interpretation: AssessmentInterpretation;
};
