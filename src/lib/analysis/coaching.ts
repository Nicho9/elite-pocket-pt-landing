import "server-only";
import { z } from "zod";
import { infer } from "./analyze";
import { type Entry, type Profile, type Report, summary } from "./diary";

// The mike/4 coaching standard adapted to a single, short observation window.
// Names, portions, exercise titles and free text stay here. Only server-owned
// references can insert them into the coach's prose.
const instructions =
  `Write a short, personal Coach Mike review in warm, direct British English. Address the reader as you.
Lead with the most useful observation for this person's goal. Recognise something worth keeping.
Interpret the whole pattern across the two days, ignoring minor differences. Treat unrecorded meals or sessions as unknown.
Explain why the priority matters for their goal using a simple physiological explanation. Tie nutrition to training
effort, meal timing or recovery where the recorded sessions justify it. Avoid a generic protein prescription.
Give three distinct practical actions, each with a specific meal or session cue and a way to notice its effect. Prefer
redistributing a familiar portion to changing total intake. Dietary restrictions are unknown. Use only foods already logged and avoid suggesting substitutions. If records are sparse, qualify the interpretation briefly. Never infer a deficiency,
weight change, progress, adherence, medical condition or calorie deficit. No targets, supplements, diagnoses,
sales pitches, signatures, URLs, or claims of personal review. Do not count or recalculate anything.
Use only the supplied evidence. Food references such as [[F1]] expand to a logged food with its exact portion.
Workout references such as [[W1]] expand to an exercise title. Use the exact tokens in natural prose.
Reference a food in your interpretation and in a practical action. Reference a workout if supplied.
Do not guess food names, exercise types or ingredients. Never add figures, measurements or reference codes
outside those tokens. Plain text only.`;

const field = z.string().trim().min(20).max(650);
const response = z.object({
  focus: field,
  reasoning: field,
  first: field,
  second: field,
  third: field,
}).strict();
const schema = {
  type: "object",
  additionalProperties: false,
  required: Object.keys(response.shape),
  properties: Object.fromEntries(Object.keys(response.shape).map((key) => [key, { type: "string" }])),
};

export async function personalise(p: Profile, entries: Entry[], facts: Report): Promise<Report> {
  const refs = new Map<string, string>();
  let foods = 0, workouts = 0;
  const days = [0, 1].map((day) => {
    const d = summary(entries, day);
    const meals = d.food.map((m) => ({
      meal: m.meal,
      time: m.time,
      foods: m.items.map((f) => {
        const ref = "[[F" + (++foods) + "]]";
        refs.set(ref, f.food_name + " (" + f.portion + ")");
        return {
          ref,
          kcal: f.calories,
          protein: f.protein_g,
          carbs: f.carbs_g,
          fat: f.fats_g,
          fibre: f.fiber_g,
        };
      }),
    }));
    const sessions = d.exercise.map((w) => {
      const ref = "[[W" + (++workouts) + "]]";
      refs.set(ref, w.title);
      return { ref, start: w.time, minutes: w.minutes, effortOutOfTen: w.rpe };
    });
    return { kcal: d.kcal, protein: d.protein, carbs: d.carbs, fat: d.fat, fibre: d.fibre, meals, sessions };
  });
  const evidence = JSON.stringify({
    goal: p.goal,
    activityLevel: p.dailyActivity,
    usualSessions: p.sessionsPerWeek,
    days,
  });
  if (evidence.length > 18000) throw Error("report_size");
  const draft = response.parse(
    await infer(
      {
        input: [{ role: "system", content: instructions }, { role: "user", content: evidence }],
        text: { format: { type: "json_schema", name: "coach_mike_48", strict: true, schema } },
        reasoning: { effort: "low" },
        max_output_tokens: 1400,
      },
      55000,
    ),
  );

  const analysis = draft.focus + " " + draft.reasoning, steps = [draft.first,draft.second,draft.third].join(" ");
  if (
    !analysis.includes("[[F") || !steps.includes("[[F") ||
    (workouts && !(analysis + steps).includes("[[W")) ||
    new Set([draft.first,draft.second,draft.third].map(t=>t.toLowerCase())).size!==3
  ) throw Error("report_references");
  function render(text: string) {
    const reference = /\[\[[FW]\d+\]\]/g;
    const prose = text.replace(reference, "");
    if (
      /[\d<>{}\[\]@%#*]|\b(?:https?|www|kcal|kg|calories? deficit|guarantee\w*|diagnos\w*|deficien\w*|supplements?|under.?eating|over.?eating)\b|\b(?:cut|reduce|lower) (?:your )?calories|\b(?:mike|i) (?:have )?(?:reviewed|checked)/i
        .test(prose)
    ) {
      throw Error("report_prose");
    }
    return text.replace(reference, (ref) => {
      const value = refs.get(ref);
      if (!value) throw Error("report_reference");
      return value;
    });
  }
  return {
    ...facts,
    sections: [
      {
        heading: "Executive summary",
        body: render(draft.focus),
      },
      ...facts.sections.slice(1),
      { heading: "Why this matters", body: render(draft.reasoning) },
    ],
    actions: [render(draft.first),render(draft.second),render(draft.third)],
  };
}
