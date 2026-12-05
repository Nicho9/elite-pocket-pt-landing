/** The provider and runtime use the same closed schema. No exercise IDs are accepted. */
type Schema = { type?: string | string[]; enum?: readonly unknown[]; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean; items?: Schema; minItems?: number; maxItems?: number; minimum?: number; maximum?: number; maxLength?: number; minLength?: number; anyOf?: Schema[] };
const text = (maxLength = 2000): Schema => ({ type: "string", maxLength });
const nullable = (schema: Schema): Schema => ({ anyOf: [schema, { type: "null" }] });
const object = (properties: Record<string, Schema>): Schema => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
export const exerciseFields = ["sets", "reps", "rpe", "rest_seconds", "duration_seconds", "distance_meters", "sets_range", "reps_range", "rpe_range", "rest_seconds_range", "duration_seconds_range", "distance_meters_range", "load", "tempo", "exercise_notes"] as const;
export const conditioningFields = ["rounds", "duration_minutes", "target_rpe", "work_seconds", "rest_seconds", "_vip_coach_instructions"] as const;
const fields = [...new Set([...exerciseFields, ...conditioningFields])];
export type ProgrammingField = { key: typeof fields[number]; value: number | string | number[]; source: "instruction" | "default"; evidence: string };
export type ProgrammingMovement = { exercise_name: string; target: string; calories: number | null };
export type ProgrammingChange = {
  action: "add" | "update" | "remove"; kind: "exercise" | "conditioning"; row_ref: string | null;
  exercise_name: string | null; block_order: number | null; exercise_order: number | null;
  block_type: string | null; block_name: string | null; name: string | null; format: string | null;
  fields: ProgrammingField[]; movements: ProgrammingMovement[] | null;
};
export type ProgrammingPlan = { summary: string; session_name: string | null; unsupported: string[]; changes: ProgrammingChange[] };
export const programmingSchema: Schema = object({
  summary: text(), session_name: nullable(text(200)), unsupported: { type: "array", items: text(), maxItems: 20 },
  changes: { type: "array", maxItems: 60, items: object({
    action: { enum: ["add", "update", "remove"], type: "string" }, kind: { enum: ["exercise", "conditioning"], type: "string" },
    row_ref: nullable(text(12)), exercise_name: nullable(text(160)),
    block_order: nullable({ type: "integer", minimum: 1, maximum: 100 }), exercise_order: nullable({ type: "integer", minimum: 1, maximum: 100 }),
    block_type: nullable({ type: "string", enum: ["warmup", "movement_prep", "activation", "power", "strength", "main_strength", "secondary_strength", "accessory", "support_strength", "core", "cooldown"] }),
    block_name: nullable(text(120)), name: nullable(text(120)),
    format: nullable({ type: "string", enum: ["steady", "intervals", "rounds", "amrap", "emom", "for_time"] }),
    fields: { type: "array", maxItems: fields.length, items: object({ key: { type: "string", enum: fields }, value: { anyOf: [text(2000), { type: "number", minimum: 0, maximum: 100000 }, { type: "array", items: { type: "number", minimum: 0, maximum: 100000 }, minItems: 2, maxItems: 2 }] }, source: { type: "string", enum: ["instruction", "default"] }, evidence: text(1000) }) },
    movements: nullable({ type: "array", minItems: 1, maxItems: 20, items: object({ exercise_name: { ...text(160), minLength: 1 }, target: { ...text(160), minLength: 1 }, calories: nullable({ type: "number", minimum: 1, maximum: 10000 }) }) }),
  }) },
});
function conforms(value: unknown, s: Schema): boolean {
  if (s.anyOf) return s.anyOf.some(part => conforms(value, part));
  if (s.enum && !s.enum.includes(value)) return false;
  if (s.type === "null") return value === null;
  if (s.type === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const data = value as Record<string, unknown>, props = s.properties!;
    return Object.keys(data).every(k => Object.hasOwn(props, k)) && s.required!.every(k => Object.hasOwn(data, k) && conforms(data[k], props[k]));
  }
  if (s.type === "array") return Array.isArray(value) && value.length >= (s.minItems ?? 0) && value.length <= (s.maxItems ?? Infinity) && value.every(v => conforms(v, s.items!));
  if (s.type === "string") return typeof value === "string" && value.length >= (s.minLength ?? 0) && value.length <= (s.maxLength ?? Infinity);
  if (s.type === "number" || s.type === "integer") return typeof value === "number" && Number.isFinite(value) && (s.type !== "integer" || Number.isInteger(value)) && value >= (s.minimum ?? -Infinity) && value <= (s.maximum ?? Infinity);
  return false;
}
export function parseProgrammingPlan(value: unknown): ProgrammingPlan {
  if (!conforms(value, programmingSchema)) throw new Error("The AI returned an invalid workout preview. Try again with more specific instructions.");
  const plan = value as ProgrammingPlan;
  for (const c of plan.changes) {
    if (new Set(c.fields.map(f => f.key)).size !== c.fields.length) throw new Error("The AI returned conflicting prescription values.");
    for (const f of c.fields) {
      const allowed = c.kind === "exercise" ? exerciseFields : conditioningFields;
      if (!(allowed as readonly string[]).includes(f.key)) throw new Error("The AI mixed exercise and conditioning prescriptions.");
      const range = f.key.endsWith("_range"), base = f.key.replace(/_range$/, "");
      if (["load", "tempo", "exercise_notes", "_vip_coach_instructions"].includes(base)) {
        if (typeof f.value !== "string" || !f.value.trim()) throw new Error("The AI returned an empty instruction.");
      } else {
        const values = range ? f.value : [f.value];
        const max = ({ sets: 100, reps: 1000, rpe: 10, target_rpe: 10, rest_seconds: 3600, work_seconds: 3600, duration_seconds: 86400, duration_minutes: 1440, rounds: 100, distance_meters: 100000 } as Record<string, number>)[base];
        if (!Array.isArray(values) || values.some(v => typeof v !== "number" || v < (base === "rest_seconds" ? 0 : 1) || v > max || (!["rpe", "target_rpe"].includes(base) && !Number.isInteger(v))) || (range && (values.length !== 2 || values[0] > values[1]))) throw new Error(`The AI returned an invalid ${base.replaceAll("_", " ")}.`);
        if (range && c.fields.some(other => other.key === base)) throw new Error("The AI returned both a fixed target and a range.");
      }
    }
  }
  return plan;
}
