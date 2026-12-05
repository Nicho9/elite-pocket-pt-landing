import { deviceFields, skinfoldSites, type DeviceMeasurements, type Anthropometry, type MetabolicSession, type NutritionPrescription, type PricingAdjustment, type Quote } from "./contracts";

export const versions = { body: "jp7-1978-1980-siri1961-v1", repeatability: "proposed-2mm-closest-pair-v1", predictive: "msj1990-simplified-rhb1984-cunningham1980-v1", metabolic: "proposed-resting-5min-cv10-v1", nutrition: "coach-4-4-9-v1" };
export type Result<T> = { value: T | null; errors: string[]; warnings: string[] };
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const positive = (v: unknown): v is number => finite(v) && v > 0;
function result(value: null, errors?: string[], warnings?: string[]): Result<never>;
function result<T>(value: T, errors?: string[], warnings?: string[]): Result<T>;
function result<T>(value: T | null, errors: string[] = [], warnings: string[] = []): Result<T> { return { value, errors, warnings }; }

export const siteGuidance = {
  chest: "Diagonal: halfway from anterior axillary line to nipple for men; one-third for women.",
  midaxillary: "Vertical: midaxillary line at the level of the xiphoid process.",
  triceps: "Vertical: posterior upper arm, midway between acromion and olecranon; arm relaxed.",
  subscapular: "Diagonal, approximately 45°: 1–2 cm below the inferior angle of the scapula.",
  abdominal: "Vertical: 2 cm to the right of the umbilicus.",
  suprailiac: "Diagonal: immediately above the iliac crest at the anterior axillary line.",
  thigh: "Vertical: anterior midline, midway between inguinal crease and proximal patella.",
};
export const references = [
  { label: "Jackson & Pollock (1978). Br J Nutr 40:497–504. Men’s body density.", url: "https://doi.org/10.1079/BJN19780152" },
  { label: "Jackson, Pollock & Ward (1980). Med Sci Sports Exerc 12:175–181. Women’s body density.", url: "https://pubmed.ncbi.nlm.nih.gov/7402053/" },
  { label: "Siri (1961). Body composition from fluid spaces and density; reprinted Nutrition 1993;9:480–491.", url: "https://pubmed.ncbi.nlm.nih.gov/8286893/" },
  { label: "Mifflin et al. (1990). Am J Clin Nutr 51:241–247. Resting energy expenditure.", url: "https://doi.org/10.1093/ajcn/51.2.241" },
  { label: "Roza & Shizgal (1984). Am J Clin Nutr 40:168–182. Revised Harris–Benedict.", url: "https://doi.org/10.1093/ajcn/40.1.168" },
  { label: "Cunningham (1980). Am J Clin Nutr 33:2372–2374. Basal metabolic rate.", url: "https://doi.org/10.1093/ajcn/33.11.2372" },
  { label: "Fullmer et al. (2015). J Acad Nutr Diet 115:1417–1446. Indirect calorimetry best practice.", url: "https://doi.org/10.1016/j.jand.2015.04.003" },
  { label: "Calibre RMR protocol. Thirty-minute recording; analysis requires quality review.", url: "https://cdn.shopify.com/s/files/1/0574/7009/1452/files/RMR_Protocol_-_Updated.pdf?v=1787865654" },
  { label: "ACSM Guidelines, 10th edition, Boxes 4.2–4.3. Skinfold sites, technique and equations.", url: "https://www.ncbi.nlm.nih.gov/nlmcatalog/101692713" },
  { label: "WHO (2011). Waist circumference and waist–hip ratio; 2008 expert consultation.", url: "https://www.who.int/publications-detail-redirect/9789241501491" },
  { label: "FAO/WHO/UNU (2004). Human energy requirements; general 4/4/9 factors.", url: "https://www.fao.org/4/y5686e/y5686e04.htm" },
  { label: "Frayn (1983). J Appl Physiol 55:628–634. Substrate oxidation assumptions.", url: "https://doi.org/10.1152/jappl.1983.55.2.628" },
];

/** All raw readings remain untouched. Null extra fields are not observations. */
export function representative(readings: (number | null)[], instrumentMaxMm?: number): Result<{ mm: number; indices: [number, number] }> {
  if (instrumentMaxMm !== undefined && !positive(instrumentMaxMm)) return result(null, ["Invalid instrument measurement limit."]);
  if (readings.length < 2 || readings[0] === null || readings[1] === null) return result(null, ["Two initial readings are required."]);
  if (readings.some(v => v !== null && (!positive(v) || (instrumentMaxMm !== undefined && v > instrumentMaxMm)))) return result(null, ["Use positive finite measurements within the approved caliper range."]);
  const pairs: { difference: number; indices: [number, number]; mm: number }[] = [];
  for (let i = 0; i < readings.length; i++) for (let j = i + 1; j < readings.length; j++) {
    const a = readings[i], b = readings[j];
    if (a !== null && b !== null && Math.abs(a - b) <= 2) pairs.push({ difference: Math.abs(a - b), indices: [i, j], mm: a / 2 + b / 2 });
  }
  pairs.sort((a, b) => a.difference - b.difference);
  if (!pairs.length) return result(null, ["Repeat this site: no pair is within 2 mm."]);
  const closest = pairs.filter(p => Math.abs(p.difference - pairs[0].difference) < 1e-9);
  if (closest.some(p => Math.abs(p.mm - closest[0].mm) > 1e-9)) return result(null, ["Ambiguous closest pair: take another reading."]);
  return result({ mm: pairs[0].mm, indices: pairs[0].indices }, [], ["Proposed repeatability SOP; caliper limits require owner approval."]);
}

export function ageOn(dateOfBirth: string, assessmentDate: string): Result<number> {
  const valid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  if (!valid(dateOfBirth) || !valid(assessmentDate) || dateOfBirth > assessmentDate) return result(null, ["Enter valid birth and assessment dates."]);
  const [year, month, day] = assessmentDate.split("-").map(Number), [by, bm, bd] = dateOfBirth.split("-").map(Number);
  return result(year - by - (month < bm || (month === bm && day < bd) ? 1 : 0));
}
/** Sum is independent of age, equation applicability, bodyweight and height. */
export function sumSkinfolds(skinfolds: Anthropometry["skinfolds"]): Result<{sumMm:number;representatives:Record<string,number>}> {
  const errors:string[]=[],representatives:Record<string,number>={};
  for(const site of skinfoldSites){const reading=representative(skinfolds[site]??[]);if(reading.value)representatives[site]=reading.value.mm;else errors.push(`${site}: ${reading.errors.join(" ")}`);}
  if(errors.length)return result(null,errors);
  const sumMm=Object.values(representatives).reduce((a,b)=>a+b,0);
  return Number.isFinite(sumMm)?result({sumMm,representatives}):result(null,["Skinfold sum exceeds numeric limits."]);
}
export type BodyResult = { sumMm: number; density: number; bodyFatPercent: number; fatKg: number; fatFreeKg: number; bmi: number; fmi: number; ffmi: number; waistHip: number | null; waistHeight: number | null; representatives: Record<string, number> };
export function bodyComposition(input: Anthropometry): Result<BodyResult> {
  const errors: string[] = [], warnings = ["Skinfold-derived body fat is an estimate. Fat-free mass is not skeletal muscle mass.", "Repeatability SOP and instrument limits remain provisional."];
  if (input.sex !== "male" && input.sex !== "female") errors.push("Select the equation sex classification.");
  if (!positive(input.age) || !Number.isInteger(input.age)) errors.push("Completed age in years is required.");
  else if (input.age < 18 || input.age > (input.sex === "female" ? 55 : 61)) errors.push("Outside the initial JP7 age population; no extrapolated estimate is produced.");
  if (input.sex === "female" && positive(input.age) && input.age > 40) warnings.push("The original female study advises caution above age 40.");
  if (!positive(input.weightKg) || !positive(input.heightCm)) errors.push("Positive bodyweight (kg) and height (cm) are required.");
  for (const [label, value] of [["Waist", input.waistCm], ["Hip", input.hipCm]] as const) if (value !== null && !positive(value)) errors.push(`${label} must be positive or left missing.`);
  for (const [label, value] of [["Resting heart rate", input.restingHeartRate], ["Systolic pressure", input.systolic], ["Diastolic pressure", input.diastolic]] as const) if (value !== null && !positive(value)) errors.push(`${label} must be positive or left missing.`);
  if (positive(input.systolic) && positive(input.diastolic) && input.systolic <= input.diastolic) errors.push("Review blood pressure: systolic must exceed diastolic.");
  const skinfold=sumSkinfolds(input.skinfolds);errors.push(...skinfold.errors);
  if (errors.length) return result(null, errors, warnings);
  const {sumMm,representatives}=skinfold.value!;const age = input.age!, weight = input.weightKg!, height = input.heightCm!;
  const density = input.sex === "male" ? 1.112 - .00043499 * sumMm + .00000055 * sumMm ** 2 - .00028826 * age : 1.097 - .00046971 * sumMm + .00000056 * sumMm ** 2 - .00012828 * age;
  const bodyFatPercent = 495 / density - 450;
  if (!positive(density) || !positive(bodyFatPercent) || bodyFatPercent >= 100) return result(null, ["Invalid calculated body density/body fat; repeat inputs. Values have not been clamped."], warnings);
  // Quadratic turning point: do not accept a mathematically reversed high-sum branch.
  const turningPoint = input.sex === "male" ? .00043499 / .0000011 : .00046971 / .00000112;
  if (sumMm >= turningPoint) return result(null, ["Skinfold sum lies beyond the equation’s decreasing-density branch."], warnings);
  const fatKg = weight * bodyFatPercent / 100, fatFreeKg = weight - fatKg, h2 = (height / 100) ** 2;
  const output = { sumMm, density, bodyFatPercent, fatKg, fatFreeKg, bmi: weight / h2, fmi: fatKg / h2, ffmi: fatFreeKg / h2, waistHip: positive(input.waistCm) && positive(input.hipCm) ? input.waistCm / input.hipCm : null, waistHeight: positive(input.waistCm) ? input.waistCm / height : null, representatives };
  if (Object.values(output).some(v => typeof v === "number" && !Number.isFinite(v))) return result(null, ["Calculated result is non-finite; review measurement magnitude and units."], warnings);
  return result(output, [], warnings);
}
export type Predictions = { mifflin: number; harris: number; cunningham: number | null };
export function predictions(input: Anthropometry, ffm: number | null): Result<Predictions> {
  if ((input.sex !== "male" && input.sex !== "female") || !positive(input.age) || !Number.isInteger(input.age) || !positive(input.weightKg) || !positive(input.heightCm)) return result(null, ["Sex classification, completed age, kg and cm are required."]);
  if (input.age < 19 || input.age > 78) return result(null, ["Outside the initial Mifflin adult population (19–78); prediction comparison unavailable."]);
  if (ffm !== null && (!positive(ffm) || ffm > input.weightKg)) return result(null, ["Fat-free mass is invalid."]);
  const w = input.weightKg, h = input.heightCm, a = input.age;
  const mifflin = 10*w + 6.25*h - 5*a + (input.sex === "male" ? 5 : -161);
  const harris = input.sex === "male" ? 88.362 + 13.397*w + 4.799*h - 5.677*a : 447.593 + 9.247*w + 3.098*h - 4.330*a;
  if (!positive(mifflin) || !positive(harris)) return result(null, ["Non-positive predicted energy; review inputs."]);
  return result({ mifflin, harris, cunningham: ffm === null ? null : 500 + 22*ffm }, [], ["Population predictions are not individual diagnoses.", "Cunningham estimates BMR using estimated FFM as a lean-mass proxy; uncertainty compounds."]);
}
export const calibreProtocolVersion = "calibre-resting-estimate-v2";

export function deviceRmr(session: MetabolicSession): Result<number> {
  if(session.protocolVersion === calibreProtocolVersion){
    return calibreRmr(session);
  }
  return legacyDeviceRmr(session);
}

function calibreRmr(session: MetabolicSession): Result<number> {
  const errors: string[] = [];
  const duration = session.actualDurationSeconds;
  const start = session.analysisStartSeconds;
  const end = session.analysisEndSeconds;
  const rate = session.analysisAverageKcalMin;

  if(session.type !== "resting")
    errors.push("Only resting recordings qualify.");

  if(!positive(duration) || duration < 600)
    errors.push("A resting recording of at least 10 minutes is required.");

  if(!session.measuredAt.trim())
    errors.push("Record the assessment date and time.");

  if(!finite(start) || !finite(end) ||
     start < 0 || end-start < 300 ||
     !positive(duration) || end > duration)
    errors.push("Select an analysis period of at least five minutes within the recording.");

  if(!positive(rate) || !Number.isFinite(rate*1440))
    errors.push("Enter a valid average energy expenditure in kcal/min.");

  if(!session.preparationConfirmed ||
     !session.preparation.trim() ||
     !session.conditions.trim())
    errors.push("Complete and review the client preparation and testing conditions.");

  if(!session.calibrationConfirmed ||
     !session.calibration.trim())
    errors.push("Complete and document device calibration.");

  if(!session.qualityReviewed)
    errors.push("Review the recording quality.");

  if(!["validated_export","device_window_report"].includes(session.evidence.source) ||
     !session.evidence.reference.trim())
    errors.push("Record the Calibre session or export reference.");

  const warnings = [
    "Calibre-derived RMR estimate; independent steady-state validation is not established."
  ];

  return errors.length
    ? result(null,errors,warnings)
    : result(rate!*1440,[],warnings);
}

function legacyDeviceRmr(session: MetabolicSession): Result<number> {
  const errors: string[] = [];
  if (session.type !== "resting") errors.push("Only resting sessions qualify.");
  if (!positive(session.actualDurationSeconds) || session.actualDurationSeconds < 600) errors.push("Insufficient actual recording duration.");
  const start = session.analysisStartSeconds, end = session.analysisEndSeconds;
  if (!finite(start) || !finite(end) || start < 300 || end - start < 300 || !positive(session.actualDurationSeconds) || end > session.actualDurationSeconds) errors.push("Select at least 5 contiguous analysis minutes after the first 5 minutes, within the recording.");
  if (!positive(session.analysisAverageKcalMin)) errors.push("A verified analysis-window average kcal/min is required.");
  if (!session.preparationConfirmed || !session.preparation.trim() || !session.conditions.trim()) errors.push("Preparation and conditions must be documented and reviewed.");
  if (!session.calibrationConfirmed || !session.calibration.trim()) errors.push("Calibration must be documented and reviewed.");
  if (!session.qualityReviewed) errors.push("Coach quality review is required.");
  if (!["validated_export", "device_window_report"].includes(session.evidence.source) || !session.evidence.reference.trim()) errors.push("Steady-state evidence is unavailable.");
  for (const cv of [session.evidence.vo2CvPercent, session.evidence.vco2CvPercent]) if (!finite(cv) || cv < 0 || cv > 10) errors.push("VO₂ and VCO₂ CV must each be evidenced at ≤10% for this window.");
  if (session.protocolVersion !== versions.metabolic) errors.push("Unsupported quality protocol version.");
  if (positive(session.analysisAverageKcalMin) && !Number.isFinite(session.analysisAverageKcalMin * 1440)) errors.push("Derived RMR exceeds numeric limits.");
  return errors.length ? result(null, errors, ["Unverified: no validated RMR is available."]) : result(session.analysisAverageKcalMin! * 1440, [], ["Eligible under the proposed software protocol only; operational protocol and evidence require professional approval."]);
}
export function compareEnergy(measured: number | null, predicted: number | null) {
  if (!positive(measured) || !positive(predicted)) return null;
  const difference = { signed: measured - predicted, absolute: Math.abs(measured - predicted), percentage: (measured - predicted) / predicted * 100 };
  return Object.values(difference).every(Number.isFinite) ? difference : null;
}
export type NutritionResult = { basis: number; tdee: number; adjusted: number; prescribed: number; proteinG: number; carbohydrateG: number; fatG: number; proteinKcal: number; carbohydrateKcal: number; fatKcal: number; macroKcal: number; proteinPercent: number; carbohydratePercent: number; fatPercent: number; discrepancy: number; consistent: boolean };
export function nutrition(p: NutritionPrescription, resting: Predictions | null, measured: number | null, weight: number | null): Result<NutritionResult> {
  const basis = p.basis === "measured" ? measured : resting?.[p.basis];
  if (!positive(basis)) return result(null, ["Choose an available, valid resting-energy basis."]);
  if (!positive(p.activityFactor) || p.activityFactor < 1 || p.activityFactor > 3) return result(null, ["Activity factor must be between 1 and 3 for this initial interface; review individually."]);
  if (!finite(p.calorieAdjustment) || !positive(p.prescribedKcal)) return result(null, ["Enter a signed calorie adjustment and a positive prescribed calorie target."]);
  if (!["grams", "grams_per_kg"].includes(p.mode) || [p.protein, p.carbohydrate, p.fat].some(v => !finite(v) || v < 0)) return result(null, ["Complete all non-negative macronutrient targets."]);
  if (p.mode === "grams_per_kg" && !positive(weight)) return result(null, ["Bodyweight is required for g/kg prescriptions."]);
  const factor = p.mode === "grams_per_kg" ? weight! : 1, proteinG = p.protein!*factor, carbohydrateG = p.carbohydrate!*factor, fatG = p.fat!*factor;
  const proteinKcal = proteinG*4, carbohydrateKcal = carbohydrateG*4, fatKcal = fatG*9, macroKcal = proteinKcal + carbohydrateKcal + fatKcal;
  const tdee = basis*p.activityFactor, adjusted = tdee+p.calorieAdjustment;
  if (!positive(macroKcal) || !positive(adjusted) || !Number.isFinite(macroKcal)) return result(null, ["Macro energy and adjusted maintenance must be positive and finite."]);
  const discrepancy = macroKcal-p.prescribedKcal, consistent = Math.abs(discrepancy) <= .01;
  const warnings = consistent ? [] : ["Macronutrient energy does not match the prescribed calories. Review before approval."];
  if (Math.abs(p.calorieAdjustment) > tdee*.25) warnings.push("Large calorie adjustment: professional review required. This is a review flag, not a universal clinical cutoff.");
  return result({ basis, tdee, adjusted, prescribed: p.prescribedKcal, proteinG, carbohydrateG, fatG, proteinKcal, carbohydrateKcal, fatKcal, macroKcal, proteinPercent: proteinKcal/macroKcal*100, carbohydratePercent: carbohydrateKcal/macroKcal*100, fatPercent: fatKcal/macroKcal*100, discrepancy, consistent }, [], warnings);
}
export function priceQuote(standard: number, adjustment: PricingAdjustment): Result<Quote> {
  if (!Number.isSafeInteger(standard) || standard <= 0 || !finite(adjustment.value) || adjustment.value < 0) return result(null, ["Use positive integer fils and a non-negative adjustment."]);
  let final = standard;
  if (adjustment.kind === "complimentary") final = 0;
  else if (adjustment.kind === "percentage") { if (adjustment.value > 100) return result(null, ["Percentage cannot exceed 100%."]); final = standard - Math.round(standard*adjustment.value/100); }
  else if (adjustment.kind === "fixed") final = standard-adjustment.value;
  else if (adjustment.kind === "custom") final = adjustment.value;
  else if (adjustment.kind !== "standard") return result(null, ["Unknown pricing mode."]);
  if (!Number.isSafeInteger(final) || final < 0) return result(null, ["Final price must be non-negative integer fils."]);
  return result({ currency: "AED", standardPriceFils: standard, discountFils: adjustment.kind === "custom" ? Math.max(0, standard-final) : standard-final, finalPriceFils: final, adjustment, paymentStatus: final === 0 ? "not_required" : "unpaid", authorisedBy: null, priceVersion: "proposed-price-v1" });
}
/** Validation never changes or normalises the original device observations. */
export function deviceMeasurementIssues(device: DeviceMeasurements): string[] {
  return deviceFields.flatMap(([key,label,unit]) => { const v=device[key]; if(v===null||v===undefined)return []; if(!finite(v)||v<0)return [`${label}: review the non-negative finite device value.`]; if(unit==="%"&&v>100)return [`${label}: outside percentage range; verify the source without altering it.`]; if(key==="breathCount"&&!Number.isInteger(v))return ["Breath count must be a whole number."]; return []; });
}
export function compatibleHistory(a: { versions: typeof versions }, b: { versions: typeof versions }) { return Object.keys(versions).every(k => a.versions[k as keyof typeof versions] === b.versions[k as keyof typeof versions]); }
export const display = (n: number | null | undefined, decimals = 1) => n === null || n === undefined || !Number.isFinite(n) ? "Unavailable" : n.toLocaleString("en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
