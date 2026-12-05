import { numericInputRules } from "./postWorkoutNutritionCalculator";

// Owner-approved practical coaching estimate for a non-rapid recovery meal.
// Not a universal physiological requirement or a glycogen-restoration model.
// This helper neither selects a recovery category nor changes hourly/daily logic.
export function calculatePostWorkoutCarbohydrateMeal(weightInput: string) {
  const { min, max } = numericInputRules.weightKg;
  const weightKg = typeof weightInput === "string" && /^\d+(?:\.\d+)?$/.test(weightInput.trim()) ? Number(weightInput) : NaN;
  if (!Number.isFinite(weightKg) || weightKg < min || weightKg > max) return null;
  return {
    weightKg,
    minGrams: Math.round(weightKg * 0.5),
    // 7/10 avoids binary 0.7 turning exact half grams (e.g. 85 kg → 59.5 g)
    // into 59.49999999999999 before nearest-whole-gram rounding.
    maxGrams: Math.round(weightKg * 7 / 10),
  };
}
