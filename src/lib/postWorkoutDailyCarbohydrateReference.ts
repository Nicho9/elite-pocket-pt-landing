import { numericInputRules } from "./postWorkoutNutritionCalculator";

// Owner-approved educational daily references, not an inferred prescription.
// Thomas, Erdman & Burke (2016), doi:10.1016/j.jand.2015.12.006.
export const dailyTrainingDemandOptions = [
  { value: "light", label: "Light training", lower: 3, upper: 5 },
  { value: "moderate", label: "Moderate training", lower: 5, upper: 7 },
  { value: "high-endurance", label: "High endurance training", lower: 6, upper: 10 },
  { value: "very-high-endurance", label: "Very high endurance training", lower: 8, upper: 12 },
] as const;

export function evaluateDailyCarbohydrateReference(weightInput: string, trainingDemand: string) {
  if (trainingDemand === "") return { status: "unselected" } as const;
  const band = dailyTrainingDemandOptions.find((option) => option.value === trainingDemand);
  if (!band) return { status: "invalid-category", message: "Choose one of the four training-demand categories." } as const;

  // Same decimal parsing, supported weight bounds and whole-gram rounding as
  // the existing recovery calculator. No other session or personal inputs.
  const { min, max, unit } = numericInputRules.weightKg;
  const weightKg = typeof weightInput === "string" && /^\d+(?:\.\d+)?$/.test(weightInput.trim()) ? Number(weightInput) : NaN;
  if (!Number.isFinite(weightKg) || weightKg < min || weightKg > max) {
    return { status: "invalid-weight", message: `Enter a body weight from ${min} to ${max} ${unit} in Your details above.` } as const;
  }

  return {
    status: "ready",
    band,
    weightKg,
    lowerGramsPerDay: Math.round(weightKg * band.lower),
    upperGramsPerDay: Math.round(weightKg * band.upper),
  } as const;
}
