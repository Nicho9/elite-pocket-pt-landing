// Shared EPPT ingredient calculation from confirmNutritionLog/nutrients.ts.
/**
 * Uses total carbohydrate with known dietary fibre removed from the digestible
 * carbohydrate calculation, then restores fibre at 2 kcal/g. Missing or
 * invalid fibre deliberately retains the deployed 4/4/9 fallback.
 */
export function deriveCaloriesFromMacros(
  proteinG: number,
  carbsG: number,
  fatsG: number,
  fiberG: number | null,
  alcoholG = 0,
): number {
  const hasKnownFiber = fiberG !== null && Number.isFinite(fiberG) &&
    fiberG >= 0;
  const calories = hasKnownFiber
    ? (proteinG * 4) + (Math.max(0, carbsG - fiberG) * 4) +
      (fatsG * 9) + (fiberG * 2)
    : (proteinG * 4) + (carbsG * 4) + (fatsG * 9);
  return Math.round(calories + alcoholG * 7);
}
