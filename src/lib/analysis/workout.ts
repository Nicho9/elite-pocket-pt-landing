// Portable Log Other Workouts core, mobile reference c1c4cf2.
// analyzeWorkoutText/index.ts + analyzeWorkoutPhoto/index.ts share the schema
// and block normalisation. Keep their modality-specific strength corrections.
const MAX_BLOCKS = 20;
const MAX_EXERCISES = 50;
const MAX_EXERCISES_PER_BLOCK = 30;

const WORKOUT_TYPE_VALUES = [
  "strength",
  "conditioning",
  "mixed",
  "running",
  "cycling",
  "rowing",
  "swimming",
  "hyrox",
  "bodybuilding",
  "mobility",
  "other",
  null,
] as const;
const BLOCK_TYPE_VALUES = [
  "strength",
  "amrap",
  "emom",
  "for_time",
  "intervals",
  "rounds",
  "superset",
  "circuit",
  "conditioning",
  "skill",
  "other",
  null,
] as const;
const DISTANCE_UNIT_VALUES = ["m", "km", "mi", null] as const;
const TIME_UNIT_VALUES = ["seconds", "minutes", null] as const;
const LOAD_UNIT_VALUES = ["kg", "lb", null] as const;
const SIDE_VALUES = ["left", "right", "each", "alternating", null] as const;

type JsonRecord = Record<string, unknown>;

function nonNullStrings(values: readonly (string | null)[]): string[] {
  return values.filter((value): value is string => value !== null);
}

const WORKOUT_TYPES = new Set<string>(nonNullStrings(WORKOUT_TYPE_VALUES));
const BLOCK_TYPES = new Set<string>(nonNullStrings(BLOCK_TYPE_VALUES));
const DISTANCE_UNITS = new Set<string>(
  nonNullStrings(DISTANCE_UNIT_VALUES),
);
const TIME_UNITS = new Set<string>(nonNullStrings(TIME_UNIT_VALUES));
const LOAD_UNITS = new Set<string>(nonNullStrings(LOAD_UNIT_VALUES));
const SIDES = new Set<string>(nonNullStrings(SIDE_VALUES));

type NormalizedExercise = {
  exercise_order: number;
  detected_name: string;
  raw_text: string | null;
  sets: number | null;
  reps: number | null;
  rep_scheme: string | null;
  distance_value: number | null;
  distance_unit: string | null;
  time_value: number | null;
  time_unit: string | null;
  calories: number | null;
  load_value: number | null;
  load_unit: string | null;
  load_text: string | null;
  percentage: number | null;
  rpe: number | null;
  side: string | null;
  notes: string | null;
  needs_review: boolean;
  review_reason: string | null;
  confidence: number;
};

type NormalizedBlock = {
  block_order: number;
  block_name: string | null;
  block_type: string | null;
  rounds: number | null;
  time_cap_minutes: number | null;
  interval_seconds: number | null;
  raw_text: string | null;
  needs_review: boolean;
  review_reason: string | null;
  exercises: NormalizedExercise[];
};

type WorkoutTextAnalysis = {
  workout_title: string | null;
  workout_type: string | null;
  format: string | null;
  overall_time_cap_minutes: number | null;
  overall_rounds: number | null;
  needs_review: boolean;
  review_reason: string | null;
  confidence: number;
  raw_text: string | null;
  blocks: NormalizedBlock[];
};

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

function trimmedString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized || null;
}

function nullableNonNegativeNumber(
  value: unknown,
  options: { integer?: boolean; maximum?: number } = {},
): number | null {
  if (value === null || value === undefined || value === "") return null;
  const numberValue = typeof value === "number"
    ? value
    : typeof value === "string"
    ? Number(value.trim())
    : Number.NaN;
  if (!Number.isFinite(numberValue) || numberValue < 0) return null;
  const normalized = options.integer ? Math.round(numberValue) : Number(numberValue.toFixed(2));
  if (options.maximum !== undefined && normalized > options.maximum) {
    return null;
  }
  return normalized;
}

function clampConfidence(value: unknown, fallback = 0): number {
  const numberValue = nullableNonNegativeNumber(value);
  if (numberValue === null) return fallback;
  return Number(Math.max(0, Math.min(1, numberValue)).toFixed(2));
}

function nullableEnum(value: unknown, allowed: Set<string>): string | null {
  const normalized = trimmedString(value)?.toLowerCase();
  return normalized && allowed.has(normalized) ? normalized : null;
}

function normalizeExercise(
  raw: JsonRecord,
  exerciseOrder: number,
): NormalizedExercise | null {
  const detectedName = trimmedString(raw.detected_name);
  if (!detectedName) return null;
  return {
    exercise_order: exerciseOrder,
    detected_name: detectedName,
    raw_text: trimmedString(raw.raw_text),
    sets: nullableNonNegativeNumber(raw.sets, { integer: true, maximum: 1000 }),
    reps: nullableNonNegativeNumber(raw.reps, {
      integer: true,
      maximum: 100000,
    }),
    rep_scheme: trimmedString(raw.rep_scheme),
    distance_value: nullableNonNegativeNumber(raw.distance_value, {
      maximum: 1000000,
    }),
    distance_unit: nullableEnum(raw.distance_unit, DISTANCE_UNITS),
    time_value: nullableNonNegativeNumber(raw.time_value, { maximum: 1000000 }),
    time_unit: nullableEnum(raw.time_unit, TIME_UNITS),
    calories: nullableNonNegativeNumber(raw.calories, {
      integer: true,
      maximum: 100000,
    }),
    load_value: nullableNonNegativeNumber(raw.load_value, { maximum: 100000 }),
    load_unit: nullableEnum(raw.load_unit, LOAD_UNITS),
    load_text: trimmedString(raw.load_text),
    percentage: nullableNonNegativeNumber(raw.percentage, { maximum: 1000 }),
    rpe: nullableNonNegativeNumber(raw.rpe, { maximum: 10 }),
    side: nullableEnum(raw.side, SIDES),
    notes: trimmedString(raw.notes),
    needs_review: raw.needs_review === true,
    review_reason: trimmedString(raw.review_reason),
    confidence: clampConfidence(raw.confidence),
  };
}

function normalizeAnalysis(
  raw: JsonRecord,
  transcript: string,
): WorkoutTextAnalysis {
  const blocks: NormalizedBlock[] = [];
  const rawBlocks = Array.isArray(raw.blocks) ? raw.blocks.slice(0, MAX_BLOCKS) : [];
  let remainingExercises = MAX_EXERCISES;

  for (const rawBlock of rawBlocks) {
    if (remainingExercises <= 0) break;
    const block = asRecord(rawBlock);
    if (!block) continue;
    const rawExercises = Array.isArray(block.exercises)
      ? block.exercises.slice(
        0,
        Math.min(MAX_EXERCISES_PER_BLOCK, remainingExercises),
      )
      : [];
    const exercises = rawExercises
      .map(asRecord)
      .filter((exercise): exercise is JsonRecord => exercise !== null)
      .map((exercise, index) => normalizeExercise(exercise, index))
      .filter((exercise): exercise is NormalizedExercise => exercise !== null)
      .map((exercise, index) => ({ ...exercise, exercise_order: index }));
    if (exercises.length === 0) continue;

    blocks.push({
      block_order: blocks.length,
      block_name: trimmedString(block.block_name),
      block_type: nullableEnum(block.block_type, BLOCK_TYPES),
      rounds: nullableNonNegativeNumber(block.rounds, {
        integer: true,
        maximum: 1000,
      }),
      time_cap_minutes: nullableNonNegativeNumber(block.time_cap_minutes, {
        maximum: 100000,
      }),
      interval_seconds: nullableNonNegativeNumber(block.interval_seconds, {
        maximum: 1000000,
      }),
      raw_text: trimmedString(block.raw_text),
      needs_review: block.needs_review === true,
      review_reason: trimmedString(block.review_reason),
      exercises,
    });
    remainingExercises -= exercises.length;
  }

  const hasExercises = blocks.length > 0;
  return {
    workout_title: trimmedString(raw.workout_title),
    workout_type: nullableEnum(raw.workout_type, WORKOUT_TYPES),
    format: trimmedString(raw.format),
    overall_time_cap_minutes: nullableNonNegativeNumber(
      raw.overall_time_cap_minutes,
      { maximum: 100000 },
    ),
    overall_rounds: nullableNonNegativeNumber(raw.overall_rounds, {
      integer: true,
      maximum: 1000,
    }),
    needs_review: !hasExercises || raw.needs_review === true,
    review_reason: !hasExercises
      ? trimmedString(raw.review_reason) ??
        "No reliable workout structure was detected."
      : trimmedString(raw.review_reason),
    confidence: clampConfidence(raw.confidence, hasExercises ? 0 : 0.1),
    raw_text: transcript,
    blocks,
  };
}

const SPOKEN_STRENGTH_NUMBERS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

type StrengthPrescription = { sets: number; reps: number };

function validStrengthPrescription(
  sets: number,
  reps: number,
): StrengthPrescription | null {
  return Number.isInteger(sets) && Number.isInteger(reps) &&
      sets > 0 && sets <= 1000 && reps > 0 && reps <= 100000
    ? { sets, reps }
    : null;
}

function strengthPrescriptionsIn(
  transcript: string,
): StrengthPrescription[] {
  const prescriptions: StrengthPrescription[] = [];
  const numericPatterns = [
    /\b(\d{1,4})\s+sets?\s+of\s+(\d{1,5})\b(?!\s*(?:minutes?|mins?|seconds?|secs?|cal(?:ories)?|kg|lb|km|mi|m|met(?:re|er)s?)\b)/gi,
    /\b(\d{1,4})\s*[x×]\s*(\d{1,5})\b(?!\s*(?:minutes?|mins?|seconds?|secs?|cal(?:ories)?|kg|lb|km|mi|m|met(?:re|er)s?)\b)/gi,
  ];

  for (const pattern of numericPatterns) {
    for (const match of transcript.matchAll(pattern)) {
      const prescription = validStrengthPrescription(
        Number(match[1]),
        Number(match[2]),
      );
      if (prescription) prescriptions.push(prescription);
    }
  }

  const spokenPattern =
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+sets?\s+of\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?!\s*(?:minutes?|mins?|seconds?|secs?|calories?|kilograms?|kilos?|pounds?))\b/gi;
  for (const match of transcript.matchAll(spokenPattern)) {
    const prescription = validStrengthPrescription(
      SPOKEN_STRENGTH_NUMBERS[match[1].toLowerCase()] ?? 0,
      SPOKEN_STRENGTH_NUMBERS[match[2].toLowerCase()] ?? 0,
    );
    if (prescription) prescriptions.push(prescription);
  }

  return prescriptions;
}

export function applyDeterministicStrengthPrescription(
  transcript: string,
  analysis: WorkoutTextAnalysis,
): WorkoutTextAnalysis {
  const prescriptions = strengthPrescriptionsIn(transcript);
  const exercises = analysis.blocks.flatMap((block) => block.exercises);
  if (prescriptions.length !== 1 || exercises.length !== 1) return analysis;

  const prescription = prescriptions[0];
  return {
    ...analysis,
    blocks: analysis.blocks.map((block) => ({
      ...block,
      exercises: block.exercises.map((exercise) => ({
        ...exercise,
        sets: prescription.sets,
        reps: prescription.reps,
        rep_scheme: null,
      })),
    })),
  };
}

function hasPositiveInteger(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value > 0;
}

function hasTechniqueSecondsCue(exercise: NormalizedExercise): boolean {
  const context = [exercise.raw_text, exercise.notes]
    .filter((value): value is string => Boolean(value))
    .join(" ");
  if (!context) return false;

  const secondsBeforeTechnique =
    /\b\d+\s*(?:sec(?:ond)?s?)\s+(?:pause(?:d)?|tempo|eccentric|concentric|hold)\b/i;
  const techniqueBeforeSeconds =
    /\b(?:pause(?:d)?|tempo|eccentric|concentric|hold)(?:\s+\w+){0,3}\s+\d+\s*(?:sec(?:ond)?s?)\b/i;
  return secondsBeforeTechnique.test(context) ||
    techniqueBeforeSeconds.test(context);
}

function hasExplicitSetRepNotation(exercise: NormalizedExercise): boolean {
  const context = [exercise.raw_text, exercise.notes]
    .filter((value): value is string => Boolean(value))
    .join(" ");
  return /\b\d+\s*(?:x|×)\s*\d+\b|\b\d+\s+sets?\s+of\s+\d+\b/i.test(
    context,
  );
}

function strengthTimeAllowanceMinutes(block: NormalizedBlock): number | null {
  if (block.block_type !== "strength" || block.time_cap_minutes !== null) {
    return block.time_cap_minutes;
  }
  const rawText = block.raw_text ?? "";
  const match = rawText.match(
    /\b(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?)\s+to\s+(?:finish|complete)(?:\s+(?:the\s+)?(?:working\s+sets?|working\s+set))?\b/i,
  );
  if (!match) return null;
  return nullableNonNegativeNumber(match[1], { maximum: 100000 });
}

export function applyDeterministicPhotoStrengthStructure(
  analysis: WorkoutTextAnalysis,
): WorkoutTextAnalysis {
  return {
    ...analysis,
    blocks: analysis.blocks.map((block) => {
      const isSingleMovementStrengthBlock = block.block_type === "strength" &&
        block.exercises.length === 1 &&
        hasPositiveInteger(block.rounds);
      const principalExercise = block.exercises[0];
      const canMapRoundsToSets = isSingleMovementStrengthBlock &&
        principalExercise !== undefined &&
        hasPositiveInteger(principalExercise.reps) &&
        principalExercise.rep_scheme === null &&
        (principalExercise.sets === null ||
          (principalExercise.sets <= 1 &&
            !hasExplicitSetRepNotation(principalExercise)));

      return {
        ...block,
        time_cap_minutes: strengthTimeAllowanceMinutes(block),
        exercises: block.exercises.map((exercise) => {
          const isTechniqueTimeCue = hasTechniqueSecondsCue(exercise);
          return {
            ...exercise,
            sets: canMapRoundsToSets ? block.rounds : exercise.sets,
            time_value: isTechniqueTimeCue ? null : exercise.time_value,
            time_unit: isTechniqueTimeCue ? null : exercise.time_unit,
          };
        }),
      };
    }),
  };
}

const workoutSchema = {
  name: "external_workout_text_analysis",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      workout_title: { type: ["string", "null"] },
      workout_type: { type: ["string", "null"], enum: WORKOUT_TYPE_VALUES },
      format: { type: ["string", "null"] },
      overall_time_cap_minutes: { type: ["number", "null"] },
      overall_rounds: { type: ["number", "null"] },
      needs_review: { type: "boolean" },
      review_reason: { type: ["string", "null"] },
      confidence: { type: "number" },
      raw_text: { type: ["string", "null"] },
      blocks: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            block_order: { type: "number" },
            block_name: { type: ["string", "null"] },
            block_type: { type: ["string", "null"], enum: BLOCK_TYPE_VALUES },
            rounds: { type: ["number", "null"] },
            time_cap_minutes: { type: ["number", "null"] },
            interval_seconds: { type: ["number", "null"] },
            raw_text: { type: ["string", "null"] },
            needs_review: { type: "boolean" },
            review_reason: { type: ["string", "null"] },
            exercises: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  exercise_order: { type: "number" },
                  detected_name: { type: "string" },
                  raw_text: { type: ["string", "null"] },
                  sets: { type: ["number", "null"] },
                  reps: { type: ["number", "null"] },
                  rep_scheme: { type: ["string", "null"] },
                  distance_value: { type: ["number", "null"] },
                  distance_unit: {
                    type: ["string", "null"],
                    enum: DISTANCE_UNIT_VALUES,
                  },
                  time_value: { type: ["number", "null"] },
                  time_unit: {
                    type: ["string", "null"],
                    enum: TIME_UNIT_VALUES,
                  },
                  calories: { type: ["number", "null"] },
                  load_value: { type: ["number", "null"] },
                  load_unit: {
                    type: ["string", "null"],
                    enum: LOAD_UNIT_VALUES,
                  },
                  load_text: { type: ["string", "null"] },
                  percentage: { type: ["number", "null"] },
                  rpe: { type: ["number", "null"] },
                  side: { type: ["string", "null"], enum: SIDE_VALUES },
                  notes: { type: ["string", "null"] },
                  needs_review: { type: "boolean" },
                  review_reason: { type: ["string", "null"] },
                  confidence: { type: "number" },
                },
                required: [
                  "exercise_order",
                  "detected_name",
                  "raw_text",
                  "sets",
                  "reps",
                  "rep_scheme",
                  "distance_value",
                  "distance_unit",
                  "time_value",
                  "time_unit",
                  "calories",
                  "load_value",
                  "load_unit",
                  "load_text",
                  "percentage",
                  "rpe",
                  "side",
                  "notes",
                  "needs_review",
                  "review_reason",
                  "confidence",
                ],
              },
            },
          },
          required: [
            "block_order",
            "block_name",
            "block_type",
            "rounds",
            "time_cap_minutes",
            "interval_seconds",
            "raw_text",
            "needs_review",
            "review_reason",
            "exercises",
          ],
        },
      },
    },
    required: [
      "workout_title",
      "workout_type",
      "format",
      "overall_time_cap_minutes",
      "overall_rounds",
      "needs_review",
      "review_reason",
      "confidence",
      "raw_text",
      "blocks",
    ],
  },
} as const;

const workoutTextSystemPrompt = `
You interpret a user's spoken or typed fitness workout description.
Return only JSON that exactly matches the supplied schema.

This is a draft interpretation for later human review, never a completed workout.
Use only information explicitly stated or strongly supported by the transcript.
Do not invent exercises, loads, reps, sets, durations, distances, calories,
percentages, RPE, rounds, or workout structure.

The transcript may include natural speech, CrossFit shorthand, strength
prescriptions, supersets, AMRAPs, EMOMs, intervals, rounds, rep schemes,
distances, calories, loads, percentages, RPE, or male/female loading pairs.
Preserve ambiguity rather than silently resolving it. If structure is uncertain,
preserve raw_text, set needs_review true, and provide a concise review_reason.

For "5 rounds of 10 pull-ups and 15 wall balls", use a rounds block with
rounds 5 and exercise reps 10 and 15. For "21-15-9 deadlifts and burpees",
preserve "21-15-9" in rep_scheme and do not convert it into sets and reps.
Strength prescriptions have an exact field mapping: "<S> sets of <R>
<exercise>" means sets S and reps R. Never use R as sets or leave reps null.
For example, "3 sets of 5 back squats at 100kg RPE 7" means sets 3, reps 5,
load_value 100, load_unit kg, and rpe 7. Treat "3x5", "3 x 5", and "3 × 5"
before an exercise the same way: sets 3 and reps 5. Natural speech follows
the same rule: "three sets of five" means sets 3 and reps 5. Exercise
pluralization does not change this mapping. Do not apply this rule to a rep
scheme such as "21-15-9" or a rounds statement such as "5 rounds".

For "20 cal row", use calories 20. For "500 metre row", use distance_value
500 and distance_unit m. For "5 minute bike", use time_value 5 and time_unit
minutes. Preserve both an explicitly stated load and percentage when both are
present.

Do not choose between male/female or Rx/scaled loading pairs. For values such
as 50/35, 185/125, or 22.5/15, preserve the exact pair in load_text, leave
load_value null, and mark needs_review when user choice is required. Do not
assume sex, Rx category, scaled category, or competition division.

Do not identify an exercise with a canonical database id. detected_name must
reflect the movement described. Expand abbreviations only when strongly
supported; do not resolve genuinely ambiguous abbreviations. Speech transcripts
may lack punctuation. Words such as then, next, after that, second part,
followed by, and finish with can indicate ordering or a new block only when
strongly supported. Do not claim that the workout was completed.
`;

const workoutPhotoSystemPrompt = `
You interpret a single fitness workout whiteboard or written workout image.
Return only JSON that exactly matches the supplied schema.

This is a draft interpretation for later human review, never a completed workout.
Read only what is visible or strongly inferable from the image.
Do not invent exercises, loads, reps, sets, durations, distances, or RPE.
Preserve ambiguous shorthand as raw_text. If uncertain, set needs_review true,
provide a concise review_reason, and lower confidence. Do not silently resolve an
abbreviation when multiple meanings are plausible.

Do not choose between male/female or Rx/scaled loading pairs. For values such as
50/35, 185/125, or 22.5/15, preserve the exact text in load_text, leave load_value
null, and mark review when a user-specific choice would be required. If a unit is
clear, load_unit may still be included. For percentages such as @80%, put 80 in
percentage and leave load_value null.

Keep rep schemes such as 21-15-9 in rep_scheme and leave reps null. Use sets and
reps only when both are clearly represented, such as 3x10. Do not claim that the
workout was completed. Do not identify an exercise with any canonical database id
and do not use outside exercise knowledge to fabricate a prescription.

Strength-board notation has domain-specific meaning. "4 rounds / 2 back squat
@75% / 2 sec pause in bottom" is one strength block with rounds 4, Back Squat
reps 2, and percentage 75. The pause is a coaching instruction preserved in
notes or raw_text; it is not an exercise duration, so time_value and time_unit
must be null. A line such as "10 min to finish working set" is a block-level
time allowance, not an exercise duration. In contrast, "30 sec plank" is an
exercise duration with time_value 30 and time_unit seconds. "5 rounds of 10
pull-ups and 15 wall balls" is a rounds block with rounds 5 and exercise reps
10 and 15; do not turn those rounds into exercise sets. Seconds tied to
pause, tempo, eccentric, concentric, or hold cues are technique notes, not
exercise duration prescriptions.

Use a listed workout_type, block_type, unit, or side only when legible or strongly
supported. Otherwise use null. Include useful visible transcription in raw_text at
the root, block, and exercise level without hallucinating unseen text.
`;

// The guest transport only supplies server-reencoded JPEGs or plain text.
export function workoutRequest(value: string, photo: boolean) {
  return {
    input: [
      { role: "system", content: photo ? workoutPhotoSystemPrompt : workoutTextSystemPrompt },
      {
        role: "user",
        content: photo
          ? [
            { type: "input_text", text: "Interpret this workout image into a reviewable draft." },
            { type: "input_image", image_url: value },
          ]
          : [{
            type: "input_text",
            text: "Interpret this workout description into a reviewable draft.\n" + value,
          }],
      },
    ],
    text: { format: { type: "json_schema", ...workoutSchema } },
    reasoning: { effort: "low" },
    max_output_tokens: 5000,
  };
}

export function workoutDraft(raw: JsonRecord, transcript: string | null) {
  const base = normalizeAnalysis(raw, transcript ?? trimmedString(raw.raw_text) ?? "");
  const analysis = transcript === null
    ? applyDeterministicPhotoStrengthStructure(base)
    : applyDeterministicStrengthPrescription(transcript, base);
  const lines = analysis.blocks.flatMap((block) => {
    const heading = [
      block.block_name ?? block.block_type,
      block.rounds && block.block_type !== "strength" ? block.rounds + " rounds" : "",
      block.time_cap_minutes ? block.time_cap_minutes + " min cap" : "",
    ].filter(Boolean).join(" · ");
    return [
      ...block.exercises.map((ex) =>
        [
          ex.detected_name,
          heading,
          ex.rep_scheme ||
          [ex.sets && ex.sets + " sets", ex.reps && ex.reps + " reps"].filter(Boolean).join(" × "),
          ex.load_text || (ex.load_value && [ex.load_value, ex.load_unit].join(" ")),
          ex.percentage && !ex.load_text && ex.percentage + "%",
          ex.distance_value && [ex.distance_value, ex.distance_unit].join(" "),
          ex.time_value && [ex.time_value, ex.time_unit].join(" "),
          ex.calories && ex.calories + " cal",
          ex.rpe && "RPE " + ex.rpe,
          ex.side,
          ex.notes,
        ].filter(Boolean).join(" · ")
      ),
    ];
  });
  return {
    title: (analysis.workout_title || analysis.workout_type || "").slice(0, 100),
    details: (lines.filter(Boolean).join("\n") || analysis.raw_text || "").slice(0, 4000),
    review: analysis.needs_review || !lines.length || analysis.blocks.some(b=>b.needs_review || b.exercises.some(e=>e.needs_review)),
    reason: analysis.review_reason || analysis.blocks.flatMap(b=>[b.review_reason,...b.exercises.map(e=>e.review_reason)]).find(Boolean) || undefined,
  };
}
