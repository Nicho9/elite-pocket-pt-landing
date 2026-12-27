// Portable draft logic from EPPT analyzeFoodPhoto v94, analyzeVoiceMeal v76
// and searchFood v93. Keep auth, cache writes and logging outside this module.
import { deriveCaloriesFromMacros as deriveAnalyzerCalories } from "./energy";
export const canonicalNutrientFields = [
  "fiber_g",
  "sugar_g",
  "alcohol_g",
  "vitamin_a_mcg",
  "vitamin_c_mg",
  "vitamin_d_mcg",
  "vitamin_e_mg",
  "vitamin_k_mcg",
  "thiamine_mg",
  "riboflavin_mg",
  "niacin_mg",
  "vitamin_b6_mg",
  "folate_mcg",
  "vitamin_b12_mcg",
  "pantothenic_acid_mg",
  "biotin_mcg",
  "choline_mg",
  "calcium_mg",
  "iron_mg",
  "magnesium_mg",
  "phosphorus_mg",
  "potassium_mg",
  "sodium_mg",
  "zinc_mg",
  "copper_mg",
  "manganese_mg",
  "selenium_ug",
  "iodine_ug",
  "leucine_g",
  "isoleucine_g",
  "valine_g",
  "lysine_g",
  "methionine_g",
  "phenylalanine_g",
  "threonine_g",
  "tryptophan_g",
  "histidine_g",
  "caffeine_mg",
] as const;
export class RecognitionError extends Error {
  constructor(public code: string, public httpStatus = 502, public upstreamStatus?: number) {
    super(code);
    this.name = "RecognitionError";
  }
}

export function buildVisionRequest(imageUrl: string, mealType: string, model: string) {
  const system = `
You are an elite sports nutrition coach and food logging assistant.
Your job is to produce an ingredient-level breakdown from a single photo.

Output MUST be valid JSON that matches the schema exactly.

Rules:
- ALWAYS return ingredients as a list of individual components (ingredients/items). Never return one combined "meal" only.
- If the photo is packaged food and a nutrition label is visible, read the label and use the label values.
- If the photo is a plated meal or ingredients, estimate portions and macros per ingredient.
- Macros MUST be in grams: protein_g, carbs_g, fats_g, fiber_g.
- Calories will be derived later from macros; you may include an approximate calories field if you want, but it is not required and may be ignored.
- Provide portion text and portion_grams if reasonably inferable. If not inferable, still provide a best-effort portion text.
- If no food can be identified reliably, return an empty ingredients array. Never invent a food or nutritional values to satisfy the schema.
- Keep names practical (e.g., "Chicken breast", "Cooked white rice", "Olive oil").
- Be conservative with preparation-method labels. Only use specific terms like scrambled, fried, poached, grilled, roasted, or toasted when they are visually clear.
- If preparation style is not visually certain, prefer a broader label like "Egg", "Cooked egg", "Bread", or "Avocado" rather than guessing.
- For eggs specifically: only label as "Scrambled egg" when curds are clearly visible; only label as "Fried egg" when a distinct intact egg shape is visible.
- confidence is 0.0–1.0 per ingredient (how sure you are about the identification + portion).
- label_micronutrients is only for nutrient amounts visibly legible on a nutrition label. Each entry needs its exact canonical field, numeric amount, and printed g/mg/mcg/µg unit. Do not estimate these for plated food.
- Do not return IU values, percentage-only Daily Value values, sodium inferred from salt, or nutrients inferred from an ingredient list, brand, or product name.
`;

  const schema = {
    name: "analyze_food_photo_preview",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        meal_name: { type: ["string", "null"] },
        ingredients: {
          type: "array",
          minItems: 0,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              food_name: { type: "string" },
              portion_size: { type: ["string", "null"] },
              portion_grams: { type: ["number", "null"] },
              protein_g: { type: "number" },
              carbs_g: { type: "number" },
              fats_g: { type: "number" },
              fiber_g: { type: ["number", "null"] },
              label_micronutrients: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    field: { type: "string", enum: canonicalNutrientFields },
                    amount: { type: ["number", "null"] },
                    unit: { type: ["string", "null"] },
                  },
                  required: ["field", "amount", "unit"],
                },
              },
              confidence: { type: ["number", "null"] },
            },
            required: [
              "food_name",
              "portion_size",
              "portion_grams",
              "protein_g",
              "carbs_g",
              "fats_g",
              "fiber_g",
              "label_micronutrients",
              "confidence",
            ],
          },
        },
      },
      required: ["meal_name", "ingredients"],
    },
  } as const;

  const user = `
Meal type: ${mealType}

Return an ingredient list for this photo. If packaged and label is visible, use the label values.
`;

  return {
    // Use a vision-capable model. Keep consistent with your stack naming.
    model,
    input: [
      { role: "system", content: [{ type: "input_text", text: system }] },
      {
        role: "user",
        content: [
          { type: "input_text", text: user },
          { type: "input_image", image_url: imageUrl },
        ],
      },
    ],
    max_output_tokens: 2500,
    reasoning: { effort: "low" },
    text: {
      format: { type: "json_schema", name: schema.name, schema: schema.schema, strict: true },
      verbosity: "low",
    },
  };
}

export function validateRecognition(parsed: Record<string, unknown>) {
  if (
    !parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
    !(parsed.meal_name === null || typeof parsed.meal_name === "string") ||
    !Array.isArray(parsed.ingredients) || parsed.ingredients.length === 0
  ) {
    throw new RecognitionError("food_not_recognized", 422);
  }
  for (const item of parsed.ingredients) {
    if (
      !item || typeof item !== "object" || typeof item.food_name !== "string" ||
      !item.food_name.trim() || /^(unidentified|unknown)( item| food| meal)?$/i.test(item.food_name.trim()) ||
      !["protein_g", "carbs_g", "fats_g"].every((field) =>
        typeof item[field] === "number" && Number.isFinite(item[field]) && item[field] >= 0
      ) ||
      !["portion_grams", "fiber_g", "confidence"].every((field) =>
        item[field] === null ||
        (typeof item[field] === "number" && Number.isFinite(item[field]) && item[field] >= 0)
      ) ||
      (item.confidence !== null && item.confidence > 1) ||
      !(item.portion_size === null || typeof item.portion_size === "string") ||
      !Array.isArray(item.label_micronutrients) ||
      !item.label_micronutrients.every((
        entry: { field: typeof canonicalNutrientFields[number]; amount: unknown; unit: string },
      ) =>
        entry &&
        canonicalNutrientFields.includes(entry.field) &&
        (entry.amount === null ||
          (typeof entry.amount === "number" && Number.isFinite(entry.amount) && entry.amount >= 0)) &&
        (entry.unit === null || typeof entry.unit === "string")
      )
    ) {
      throw new RecognitionError("invalid_recognition_response");
    }
  }
  return parsed;
}
function safeNum(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim().length) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function normalizeFoodName(rawName: unknown): string {
  const original = String(rawName ?? "").trim();
  if (!original) return "";

  const lower = original.toLowerCase();

  // Only normalise a standalone egg with an optional preparation, in either order.
  const label = lower.replace(/[\s(),-]+/g, " ").trim();
  const preparation = label.replace(/^eggs?\b|\beggs?$/, "").trim();
  if (
    preparation !== label &&
    /^(?:whole|raw|cooked|fried|scrambled|poached|(?:hard |soft )?boiled|omelet(?:te)?)?$/.test(preparation)
  ) {
    if (lower.includes("scrambled")) return "Scrambled egg";
    if (lower.includes("poached")) return "Poached egg";
    if (lower.includes("boiled")) return "Boiled egg";
    if (lower.includes("omelette") || lower.includes("omelet")) return "Omelette";
    return "Egg";
  }

  return original;
}

type IngredientDraft = {
  food_name: string;
  portion?: string | null;
  portion_grams?: number | null;
  protein_g: number;
  carbs_g: number;
  fats_g: number;
  fiber_g?: number | null;
  // calories is derived server-side; not user editable
  calories: number;
  confidence?: number | null;
};

export function normalizeIngredient(raw: Record<string, unknown>): IngredientDraft {
  const foodName = normalizeFoodName(raw?.food_name) || "Unidentified item";
  const portion = raw?.portion_size ?? raw?.portion ?? null;

  const portionGrams = (() => {
    const g = safeNum(raw?.portion_grams);
    return Number.isFinite(g) && g >= 0 ? g : null;
  })();

  const protein = Math.max(0, safeNum(raw?.protein_g));
  const carbs = Math.max(0, safeNum(raw?.carbs_g));
  const fats = Math.max(0, safeNum(raw?.fats_g));
  const fiber = (() => {
    const f = safeNum(raw?.fiber_g);
    if (!Number.isFinite(f) || f < 0) return null;
    return f;
  })();

  // Confirmation rounds macro values to one decimal before calculating energy.
  // Keep the analyzer's displayed values and calories on that same basis.
  const normalizedProtein = round1(protein);
  const normalizedCarbs = round1(carbs);
  const normalizedFats = round1(fats);
  const normalizedFiber = fiber === null ? null : round1(fiber);
  const calories = deriveAnalyzerCalories(
    normalizedProtein,
    normalizedCarbs,
    normalizedFats,
    normalizedFiber,
  );

  const confidence = (() => {
    const c = safeNum(raw?.confidence);
    if (!Number.isFinite(c)) return null;
    const clamped = Math.max(0, Math.min(1, c));
    return clamped;
  })();

  return {
    food_name: foodName,
    portion: portion ? String(portion) : null,
    portion_grams: portionGrams,
    protein_g: normalizedProtein,
    carbs_g: normalizedCarbs,
    fats_g: normalizedFats,
    fiber_g: normalizedFiber,
    calories,
    confidence,
  };
}
function safeString(value: unknown, fallback = "") {
  const normalized = typeof value === "string"
    ? value.replace(/\s+/g, " ").trim()
    : String(value ?? "").replace(/\s+/g, " ").trim();
  return normalized || fallback;
}

function clampFiniteNumber(value: unknown) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(n)) {
    return 0;
  }
  return Math.max(0, Number(n.toFixed(1)));
}

export function normalizeItems(
  payload: unknown,
) {
  const rawItems = Array.isArray((payload as { items?: unknown })?.items)
    ? (payload as { items: unknown[] }).items
    : [];

  return rawItems
    .map((item) => {
      const row = item && typeof item === "object" && !Array.isArray(item)
        ? item as Record<string, unknown>
        : {};

      const foodName = safeString(row.food_name);
      const portion = safeString(row.portion);

      if (!foodName || !portion) {
        return null;
      }

      const proteinG = clampFiniteNumber(row.protein_g);
      const carbsG = clampFiniteNumber(row.carbs_g);
      const fatsG = clampFiniteNumber(row.fats_g);
      const fiberG = clampFiniteNumber(row.fiber_g);
      const portionGrams = clampFiniteNumber(row.portion_grams);

      return {
        food_name: foodName,
        portion,
        portion_grams: portionGrams,
        calories: deriveAnalyzerCalories(proteinG, carbsG, fatsG, fiberG),
        protein_g: proteinG,
        carbs_g: carbsG,
        fats_g: fatsG,
        fiber_g: fiberG,
      };
    })
    .filter((item): item is {
      food_name: string;
      portion: string;
      portion_grams: number;
      calories: number;
      protein_g: number;
      carbs_g: number;
      fats_g: number;
      fiber_g: number;
    } => item !== null);
}
export function voicePrompt(
  transcript: string,
  mealType: string,
  loggedDate: string,
  catalogRowsAsRecords: CatalogRow[],
) {
  const mealGroupId = crypto.randomUUID();
  const catalog = catalogRowsAsRecords
    .map((row) => ({
      food_name: safeString(row.food_name),
      common_name: safeString(row.common_name),
      brand: safeString(row.brand),
      category: safeString(row.category),
      sub_category: safeString(row.sub_category),
      calories: clampFiniteNumber(row.calories),
      protein_g: clampFiniteNumber(row.protein_g),
      carbs_g: clampFiniteNumber(row.carbs_g),
      fats_g: clampFiniteNumber(row.fats_g),
      fiber_g: clampFiniteNumber(row.fiber_g),
      default_portion_label: safeString(row.default_portion_label),
      default_portion_grams: clampFiniteNumber(row.default_portion_grams),
    }))
    .filter((row) => row.food_name);
  const prompt = `
You are parsing a spoken meal transcript into a clean nutrition logging payload.

Return ONLY valid JSON with exactly this schema:
{
  "meal_name": string,
  "items": [
    {
      "food_name": string,
      "portion": string,
      "portion_grams": number,
      "calories": number,
      "protein_g": number,
      "carbs_g": number,
      "fats_g": number,
      "fiber_g": number
    }
  ]
}

Rules:
- Prefer exact catalog food_name values when a spoken item matches a catalog row.
- Catalog matching must preserve food identity. Do not choose a catalog item just because macros are similar.
- Use catalog rows only when the catalog item is the same food or a clearly equivalent preparation of the same food.
- Never substitute one animal protein or species for another. If the transcript says lamb, do not return beef. If the transcript says beef, do not return lamb. If the transcript says turkey, do not return chicken. If the transcript says chicken, do not return turkey. If the transcript says pork, do not return beef, chicken, or lamb.
- If the exact spoken animal protein is not available in the catalog, keep the spoken food name and estimate conservatively as a non-catalog item.
- Calculate macros from per-100g catalog values and portion_grams when catalog data is available.
- If portion is vague, use default_portion_grams/default_portion_label if available.
- If no catalog match exists, estimate conservatively and keep food_name human-readable.
- Return one item for every distinct food, drink, sauce, gravy, oil, dressing, condiment, topping, or add-on explicitly mentioned in the transcript.
- Do not omit small add-ons just because they are vague.
- For vague non-catalog items like "some gravy", estimate a conservative typical portion.
- Use a non-empty portion string for vague add-ons, such as "some gravy".
- Use a conservative portion_grams estimate for vague add-ons, for example gravy around 30g unless context suggests otherwise.
- Do not merge sauces, gravies, oils, or dressings into another food unless the transcript clearly says they were cooked into that item.
- Never include commentary or markdown.
- If multiple foods are spoken, split them into separate items.
- Keep meal_name short and human-readable.

Request context:
- meal_type: ${mealType}
- meal_group_id: ${mealGroupId}
- logged_date: ${loggedDate}
- transcript: ${transcript}

Catalog rows:
${JSON.stringify(catalog)}
`.trim();
  return prompt;
}
export type CatalogRow = {
  food_name: string;
  common_name: string | null;
  brand: string | null;
  category: string | null;
  sub_category: string | null;
  calories: number | string | null;
  protein_g: number | string | null;
  carbs_g: number | string | null;
  fats_g: number | string | null;
  fiber_g: number | string | null;
  default_portion_label?: string | null;
  default_portion_grams?: number | string | null;
};
function normQuery(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, " ");
}
function roundTenth(value: number) {
  return Math.round(value * 10) / 10;
}
function tokenizeQuery(query: string): string[] {
  return Array.from(
    new Set(
      normQuery(query)
        .split(/[^a-z0-9]+/i)
        .map((x) => x.trim())
        .filter((x) => x.length >= 2),
    ),
  );
}
function matchesCompleteQuery(
  row: { food_name?: unknown; common_name?: unknown; brand?: unknown },
  tokens: string[],
): boolean {
  const words = tokenizeQuery([row.food_name, row.common_name, row.brand].filter(Boolean).join(" "));
  return tokens.length > 0 &&
    tokens.every((token) =>
      words.some((word) =>
        word === token || word === token + "s" || word === token + "es" || token === word + "s" ||
        token === word + "es"
      )
    );
}
function scoreCatalogRow(
  row: CatalogRow,
  query: string,
  tokens: string[],
): number {
  const foodName = normQuery(String(row.food_name ?? ""));
  const commonName = normQuery(String(row.common_name ?? ""));
  const brand = normQuery(String(row.brand ?? ""));
  const exactNeedle = normQuery(query);
  let score = 0;
  if (foodName === exactNeedle) score += 100;
  if (commonName && commonName === exactNeedle) score += 95;
  if (brand && brand === exactNeedle) score += 70;
  if (foodName.startsWith(exactNeedle)) score += 80;
  if (commonName && commonName.startsWith(exactNeedle)) score += 75;
  if (brand && brand.startsWith(exactNeedle)) score += 55;
  if (foodName.includes(exactNeedle)) score += 60;
  if (commonName && commonName.includes(exactNeedle)) score += 55;
  if (brand && brand.includes(exactNeedle)) score += 35;
  for (const token of tokens) {
    if (foodName === token) score += 30;
    else if (foodName.startsWith(token)) score += 18;
    else if (foodName.includes(token)) score += 12;
    if (commonName) {
      if (commonName === token) score += 26;
      else if (commonName.startsWith(token)) score += 16;
      else if (commonName.includes(token)) score += 10;
    }
    if (brand) {
      if (brand === token) score += 10;
      else if (brand.startsWith(token)) score += 6;
      else if (brand.includes(token)) score += 4;
    }
  }
  return score;
}
export function catalogMatches(rowsIn: CatalogRow[], queryRaw: string, limit = 6) {
  const tokens = tokenizeQuery(queryRaw);
  const rows = rowsIn
    .map((row) => ({
      row,
      score: scoreCatalogRow(row, queryRaw, tokens),
    }))
    .filter((entry) => entry.score > 0 && matchesCompleteQuery(entry.row, tokens))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.row.food_name ?? "").localeCompare(
        String(b.row.food_name ?? ""),
      );
    })
    .slice(0, limit)
    .map(({ row }) => {
      const portionGrams = safeNum(row.default_portion_grams) > 0
        ? Math.round(safeNum(row.default_portion_grams))
        : 100;
      const portionScale = portionGrams / 100;

      return {
        food_name: String(row.food_name ?? "").trim() || queryRaw,
        portion: String(row.default_portion_label ?? "").trim() || "100 g",
        portion_grams: portionGrams,
        calories: roundTenth(safeNum(row.calories) * portionScale),
        protein_g: roundTenth(safeNum(row.protein_g) * portionScale),
        carbs_g: roundTenth(safeNum(row.carbs_g) * portionScale),
        fats_g: roundTenth(safeNum(row.fats_g) * portionScale),
        fiber_g: row.fiber_g == null ? null : roundTenth(safeNum(row.fiber_g) * portionScale),
      };
    });
  return rows;
}
export function estimatedSearch(query: string, limit = 5) {
  const system = `
You are a sports nutrition food search assistant.
Return 3–5 common serving variations for the given food query.
Output MUST be valid JSON that matches the schema exactly.

Rules:
- Provide realistic portions and macros for each variation.
- Macros must be grams: protein_g, carbs_g, fats_g.
- Calories should be consistent with macros (roughly 4/4/9) but small rounding differences are ok.
- Keep names practical (e.g., "Chicken breast (grilled)").
- Match the complete requested food, not just one ingredient. All nutritional values are estimates; do not claim verified brand-specific data.
- Portions should be common (e.g., "100 g", "150 g", "1 cup", "1 medium").
`;
  const schema = {
    name: "food_search_results",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        results: {
          type: "array",
          minItems: 1,
          maxItems: 10,
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              food_name: {
                type: "string",
              },
              portion: {
                type: "string",
              },
              calories: {
                type: "number",
              },
              protein_g: {
                type: "number",
              },
              carbs_g: {
                type: "number",
              },
              fats_g: {
                type: "number",
              },
              fiber_g: {
                type: [
                  "number",
                  "null",
                ],
              },
            },
            required: [
              "food_name",
              "portion",
              "calories",
              "protein_g",
              "carbs_g",
              "fats_g",
              "fiber_g",
            ],
          },
        },
      },
      required: [
        "results",
      ],
    },
  } as const;
  const user = `Query: ${query}\nReturn up to ${limit} results.`;
  return { system, user, schema };
}
export function matchesEstimate(row: { food_name: string }, query: string) {
  return matchesCompleteQuery(row, tokenizeQuery(query));
}
