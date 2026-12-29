import { z } from "zod";
import { deriveCaloriesFromMacros } from "./energy";

export const diaryInstructions = "Complete both days now using your recent nutrition and training, or log your meals and workouts as you go.";

export const goals = {
  "fat-loss": "Fat Loss",
  "muscle-gain": "Muscle Gain",
  performance: "Performance",
  maintain: "Maintenance",
};
export const meals = ["Breakfast", "Lunch", "Dinner", "Snack", "Pre-workout", "Intra-workout", "Post-workout"] as const;
export function nextDay(date: string, offset = 1) {
  return new Date(Date.parse(date + "T00:00:00Z") + 86400000 * offset).toISOString().slice(0, 10);
}
export function localDate(zone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function dayLabel(date: string) {
  return new Date(date + "T00:00Z").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}
const text = (n: number) => z.string().trim().min(1).max(n).regex(/^[^\p{Cc}<>]*$/u);
export const profileSchema = z.object({
  name: text(80),
  zone: z.string().max(64).refine((value) => {
    try {
      localDate(value);
      return true;
    } catch {
      return false;
    }
  }),
  goal: z.enum(["fat-loss", "muscle-gain", "performance", "maintain"]),
  sex: z.enum(["female", "male", "other"]),
  age: z.number().int().min(18).max(100),
  weightKg: z.number().min(30).max(300),
  heightCm: z.number().min(100).max(250),
  dailyActivity: z.enum(["sedentary", "lightly_active", "moderately_active", "very_active", "extremely_active"]),
  sessionsPerWeek: z.number().int().min(1).max(7),
  consent: z.literal(true),
  newsletter: z.boolean(),
}).strict();
export type Profile = z.infer<typeof profileSchema> & { start: string };
const nutrient = z.number().min(0).max(1000);
export const itemSchema = z.object({
  food_name: text(120),
  portion: text(80),
  portion_grams: z.number().positive().max(10000).nullable(),
  protein_g: nutrient,
  carbs_g: nutrient,
  fats_g: nutrient,
  fiber_g: nutrient.nullable(),
  calories: z.number().min(0).max(10000),
}).strict().refine(
  (i) => i.fiber_g === null || i.fiber_g <= i.carbs_g,
  "Fibre cannot exceed total carbohydrate.",
);
export type Food = z.infer<typeof itemSchema>;
const core = {
  id: z.uuid(),
  day: z.union([z.literal(0), z.literal(1)]),
  time: z.iso.time({ precision: -1 }),
  source: z.enum(["manual", "voice", "photo", "search", "estimate"]),
};
export const entrySchema = z.discriminatedUnion("kind", [
  z.object({
    ...core,
    kind: z.literal("food"),
    meal: z.enum(meals),
  mealName: z.string().trim().max(100).optional(),
    items: z.array(itemSchema).min(1).max(20),
  }).strict(),
  z.object({
    ...core,
    kind: z.literal("exercise"),
    title: text(100),
    minutes: z.number().int().min(1).max(1440),
    rpe: z.number().int().min(1).max(10),
    details: z.string().trim().max(4000),
  }).strict(),
]);
export type Entry = z.infer<typeof entrySchema>;
export type Meal = Extract<Entry, { kind: "food" }>;
export type Workout = Extract<Entry, { kind: "exercise" }>;
export type Diary = {
  profile: Profile | null;
  entries: Entry[];
  complete: boolean[];
  revision: number;
  submitted: string | null;
  report: Report | null;
  remaining: number;
};
export type Comparison = {label:string; values:(number|null)[]};
export type Report = {
  title:string;
  dates:string[];
  goal:string;
  nutrients:(Comparison & {unit:string; average:number|null})[];
  protein:Comparison[];
  activity:Pick<Workout,"day"|"title"|"time"|"minutes"|"rpe">[];
  minutes:number;
  sections:{heading:string;body:string}[];
  actions:[string,string,string];
};
export const displayValue = (value:number|null) => value===null?"—":value.toLocaleString("en-GB",{maximumFractionDigits:1});
export function barWidth(value:number, maximum:number){
  return maximum > 0 ? Math.min(100,round(value/maximum*100)) : 0;
}
export const round = (n: number) => Math.round(n * 10) / 10;
export function energy(f: Food) {
  return deriveCaloriesFromMacros(f.protein_g, f.carbs_g, f.fats_g, f.fiber_g);
}
export function scale(f: Food, grams: number): Food {
  if (!f.portion_grams || grams <= 0) return { ...f, portion_grams: grams || null };
  const factor = grams / f.portion_grams;
  return {
    ...f,
    portion: grams + " g",
    portion_grams: grams,
    calories: Math.round(f.calories * factor),
    protein_g: round(f.protein_g * factor),
    carbs_g: round(f.carbs_g * factor),
    fats_g: round(f.fats_g * factor),
    fiber_g: f.fiber_g === null ? null : round(f.fiber_g * factor),
  };
}
export function summary(entries: Entry[], day: number) {
  const rows = entries.filter((x) => x.day === day).sort((a, b) => a.time.localeCompare(b.time));
  const food = rows.filter((x): x is Meal => x.kind === "food");
  const exercise = rows.filter((x): x is Workout => x.kind === "exercise");
  const items = food.flatMap((x) => x.items);
  const sum = (k: "calories" | "protein_g" | "carbs_g" | "fats_g" | "fiber_g") =>
    round(items.reduce((s, f) => s + (f[k] ?? 0), 0));
  return {
    rows,
    food,
    exercise,
    items,
    kcal: Math.round(sum("calories")),
    protein: sum("protein_g"),
    carbs: sum("carbs_g"),
    fat: sum("fats_g"),
    fibre: items.length && items.every((f) => f.fiber_g !== null) ? sum("fiber_g") : null,
    minutes: exercise.reduce((s, t) => s + t.minutes, 0),
  };
}
export function reviewReady(d: Diary) {
  return !!d.profile && [0, 1].every((i) => d.complete[i] && summary(d.entries, i).food.length > 0);
}
