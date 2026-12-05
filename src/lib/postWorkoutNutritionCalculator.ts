export const goalOptions = [
  { value: "muscle-gain", label: "Muscle gain" },
  { value: "fat-loss", label: "Fat loss" },
  { value: "performance", label: "Performance" },
  { value: "general-health", label: "General health" },
] as const;

export const activityOptions = [
  { value: "strength", label: "Strength / resistance training" },
  { value: "hiit", label: "HIIT / functional fitness" },
  { value: "endurance", label: "Endurance" },
  { value: "mixed", label: "Mixed strength and conditioning" },
  { value: "recovery", label: "Low-intensity / recovery" },
] as const;

export const sweatOptions = [
  { value: "low", label: "Low" },
  { value: "moderate", label: "Moderate" },
  { value: "high", label: "High" },
] as const;

export const recoveryOptions = [
  { value: "under-4", label: "Less than 4 hours" },
  { value: "4-to-8", label: "4 to less than 8 hours" },
  { value: "8-to-24", label: "8 to less than 24 hours" },
  { value: "24-to-48", label: "24–48 hours" },
  { value: "none-48", label: "None planned within 48 hours" },
] as const;

// Raw strings preserve empty/partially edited fields instead of treating them as zero.
export type PostWorkoutInputs = {
  age: string;
  heightCm: string;
  weightKg: string;
  goal: string;
  activity: string;
  durationMinutes: string;
  rpe: string;
  sweat: string;
  recoveryWindow: string;
};

export const emptyPostWorkoutInputs: PostWorkoutInputs = {
  age: "", heightCm: "", weightKg: "", goal: "", activity: "",
  durationMinutes: "", rpe: "", sweat: "", recoveryWindow: "",
};

// Supported input bounds are product guardrails, not biological thresholds.
export const numericInputRules = {
  age: { min: 18, max: 110, step: 1, label: "Age", unit: "years" },
  heightCm: { min: 100, max: 250, step: 0.1, label: "Height", unit: "cm" },
  weightKg: { min: 30, max: 300, step: 0.1, label: "Body weight", unit: "kg" },
  durationMinutes: { min: 1, max: 360, step: 1, label: "Session duration", unit: "minutes" },
  rpe: { min: 1, max: 10, step: 1, label: "Session RPE", unit: "out of 10" },
} as const;

export type PostWorkoutErrors = Partial<Record<keyof PostWorkoutInputs, string>>;
export type RecoveryKind = "low" | "routine" | "rapid";

export type PostWorkoutResult = {
  protein: { minGrams: number; maxGrams: number; explanation: string };
  carbohydrate: {
    kind: RecoveryKind;
    label: string;
    gramsPerHour: { min: number; max: number } | null;
    explanation: string;
    reason: string;
  };
  hydration: { advice: string; reason: string };
  goalGuidance: string;
  ageGuidance: string;
  heightGuidance: string;
  sessionSummary: string;
};

export type PostWorkoutEvaluation =
  | { status: "invalid"; errors: PostWorkoutErrors }
  | { status: "ready"; result: PostWorkoutResult };

export const recoveryHeuristicsExplanation =
  "These are conservative coaching heuristics, not validated measurements of glycogen depletion or physiological cutoffs. " +
  "Potentially meaningful glycogen demand is flagged for endurance, HIIT or mixed conditioning lasting at least 60 minutes at session RPE 7–10, " +
  "or endurance lasting at least 120 minutes at RPE 5–10. Rapid guidance also requires less than 8 hours before another demanding session. " +
  "These practical screening boundaries do not mean glycogen demand suddenly changes at a particular minute or RPE. " +
  "Low-demand guidance requires a recovery activity lasting no more than 45 minutes at RPE 1–3. " +
  "Other combinations default to routine recovery, including brief high-RPE exercise, strength-only sessions and unclear activity/effort combinations. " +
  "Routine guidance does not mean no glycogen was used. Prior food intake, work-to-rest patterns, active muscle mass and individual responses remain unknown. " +
  "The hourly strategy applies only if meaningful glycogen depletion actually occurred and rapid replenishment is needed.";

// Evidence behind the ranges (not the operational classification cutoffs):
// Protein: ISSN nutrient timing, doi:10.1186/s12970-017-0189-4.
// Age context: Moore et al., doi:10.1093/gerona/glu103. Age 65 below is only
// a convention for displaying older-adult guidance, not a physiological cliff.
// Carbohydrate: AND/DC/ACSM 2016, doi:10.1016/j.jand.2015.12.006,
// speedy refuelling between fuel-demanding sessions <8 h apart, first 4 h.
// Hydration: NATA 2017, doi:10.4085/1062-6050-52.9.02.
// Never estimate fluid/sodium loss, glycogen depletion, energy expenditure,
// or daily macros from the subjective inputs supplied to this tool.
export function evaluatePostWorkoutNutrition(input: PostWorkoutInputs): PostWorkoutEvaluation {
  const errors: PostWorkoutErrors = {};
  const numbers = {} as Record<keyof typeof numericInputRules, number>;

  for (const field of Object.keys(numericInputRules) as Array<keyof typeof numericInputRules>) {
    const rule = numericInputRules[field];
    const raw = input[field];
    const value = typeof raw === "string" && /^\d+(?:\.\d+)?$/.test(raw.trim()) ? Number(raw) : NaN;
    if (!Number.isFinite(value) || value < rule.min || value > rule.max || (rule.step === 1 && !Number.isInteger(value))) {
      errors[field] = `Enter ${rule.step === 1 ? "a whole number" : "a number"} from ${rule.min} to ${rule.max} ${rule.unit}.`;
    } else {
      numbers[field] = value;
    }
  }

  const selections = {
    goal: goalOptions,
    activity: activityOptions,
    sweat: sweatOptions,
    recoveryWindow: recoveryOptions,
  };
  for (const field of Object.keys(selections) as Array<keyof typeof selections>) {
    if (!selections[field].some((option) => option.value === input[field])) {
      errors[field] = "Choose an option from the list.";
    }
  }
  if (Object.keys(errors).length > 0) return { status: "invalid", errors };

  const { age, heightCm, weightKg, durationMinutes, rpe } = numbers;
  const shortTurnaround = input.recoveryWindow === "under-4" || input.recoveryWindow === "4-to-8";
  // Coaching screening bands, not validated depletion thresholds. Duration and
  // whole-session RPE are considered together; neither measures glycogen use.
  // Prolonged endurance may create meaningful demand without very high RPE.
  // Interval/conditioning labels do not reveal work-to-rest ratio, so brief
  // high-RPE sessions and ambiguous strength-only sessions stay routine.
  const conditioningActivity = ["endurance", "hiit", "mixed"].includes(input.activity);
  const demandingSession = conditioningActivity && durationMinutes >= 60 && rpe >= 7;
  const prolongedEndurance = input.activity === "endurance" && durationMinutes >= 120 && rpe >= 5;
  const likelyGlycogenDemand = demandingSession || prolongedEndurance;
  const rapid = shortTurnaround && likelyGlycogenDemand;
  const low = input.activity === "recovery" && durationMinutes <= 45 && rpe <= 3;
  const kind: RecoveryKind = rapid ? "rapid" : low ? "low" : "routine";

  const goalGuidance = {
    "muscle-gain": "For muscle gain, make a quality protein feeding part of your recovery meal. Your goal does not add an extra multiplier to this range.",
    "fat-loss": "For fat loss, fit this recovery meal into your usual eating pattern. Avoid automatically cutting recovery carbohydrate when another demanding session is close.",
    performance: "For performance, prioritise readiness for your next demanding session. Faster refuelling is useful when the training demand and turnaround justify it.",
    "general-health": "For general health, a balanced meal and a sustainable routine usually matter more than a special recovery product.",
  }[input.goal as typeof goalOptions[number]["value"]];

  const hydrationAdvice = {
    low: "Drink to thirst alongside your next meal and keep fluids available through recovery. You do not need to force extra fluid simply because you exercised.",
    moderate: "Drink gradually to thirst through recovery and include your usual meals. Sodium-containing foods can contribute to replacing sweat losses.",
    high: "Make time to drink gradually during recovery. A meal with sodium-containing foods, or an electrolyte-containing drink, may help. Consider comparable pre/post-exercise weigh-ins to inform a future individual plan.",
  }[input.sweat as typeof sweatOptions[number]["value"]];

  return {
    status: "ready",
    result: {
      protein: {
        minGrams: Math.round(weightKg * 0.25),
        maxGrams: Math.round(weightKg * 0.4),
        explanation: `${weightKg} kg × 0.25–0.40 g/kg per feeding, rounded to whole grams. An evidence-informed starting range for many healthy adults, not a universal maximum effective dose. ${
          input.activity === "strength" || input.activity === "mixed"
            ? "After resistance work, include a quality protein source in your next recovery meal."
            : "Protein also supports recovery after endurance and other training."
        }`,
      },
      carbohydrate: {
        kind,
        label: rapid ? "Rapid recovery may be appropriate" : low ? "Likely low glycogen demand" : "Routine recovery",
        gramsPerHour: rapid ? { min: Math.round(weightKg), max: Math.round(weightKg * 1.2) } : null,
        explanation: rapid
          ? "Only if this session caused meaningful glycogen depletion and another demanding session is less than 8 hours away, approximately 1.0–1.2 g/kg/hour during the first few recovery hours (up to the first 4 hours) may help. This is a short-term hourly strategy, not a universal single-meal prescription. Spread intake into tolerable food and drink portions; adapt to your next session and what you already ate."
          : low
            ? `A normal balanced meal is a reasonable starting point. This session does not, by itself, justify an aggressive carbohydrate replacement target.${shortTurnaround ? " Your next demanding session is soon, so consider its fuelling needs even though this workout appears light." : ""}`
            : "Include appropriate carbohydrate foods across your subsequent meals. There is not enough evidence from these inputs to prescribe an aggressive hourly target.",
        reason: rapid
          ? `${durationMinutes} minutes of ${input.activity === "endurance" ? "endurance" : "intermittent / mixed"} training at session RPE ${rpe}/10 suggest potentially meaningful glycogen demand. With less than 8 hours before another demanding session, rapid refuelling may be useful. These coaching heuristics do not establish how much glycogen you used or confirm depletion; rest periods, prior fuelling and individual responses matter.`
          : low
            ? `Your recovery activity lasted ${durationMinutes} minutes at RPE ${rpe}/10. Low demand is a cautious interpretation, not a measurement of glycogen stores.`
            : shortTurnaround
              ? "Your next session is soon, but activity, duration and session RPE do not give enough context to justify an aggressive hourly target. The conservative default is routine recovery; this does not mean no glycogen was used."
              : `${likelyGlycogenDemand ? "Your activity, duration and session RPE suggest potentially meaningful glycogen demand, not measured depletion. " : ""}With at least 8 hours before another demanding session, focus on recovery across meals rather than automatically using a rapid hourly strategy.`,
      },
      hydration: {
        advice: hydrationAdvice,
        reason: `You reported ${input.sweat} sweating. Perceived sweat cannot quantify fluid or sodium loss.${shortTurnaround ? " With another session soon, give hydration attention across the available recovery time without forcing fluids." : ""}`,
      },
      goalGuidance,
      ageGuidance: age >= 65
        ? "Older adults may benefit from considering the upper end of the protein range. Age changes this coaching note, not the numerical multiplier; individual needs vary."
        : "Age does not add a numerical multiplier. Protein needs vary with training, food quality and individual circumstances.",
      heightGuidance: `Height (${heightCm} cm) provides personal context only; it does not adjust these recovery amounts.`,
      sessionSummary: `${activityOptions.find((option) => option.value === input.activity)!.label} · ${durationMinutes} min · RPE ${rpe}/10`,
    },
  };
}
