import { typedKind, typedPrescriptionFields, editTypedPrescription, type PrescriptionField } from "./typedPrescriptions";
export type Prescription = Record<string, unknown>;
export type LibraryExercise = {
  fl_prescription?: Prescription; fat_loss_binding?: Prescription;
  id: string; name: string; display_name: string | null; load_prescription_type: string | null;
  exercise_family: string | null; movement_pattern: string | null; bilateral_unilateral: string | null;
  instructions: string | null; video_url: string | null; thumbnail_url: string | null;
};
export type TrainingRow = {
  [key: string]: unknown;
  id: string; week_number: number; session_number: number; block_order: number;
  block_type: string; block_name: string; session_goal: string; phase_name: string;
  prescription_json: Prescription | null; exercise_order?: number; exercise_id?: string;
  exercise_name?: string; load_prescription_type?: string | null; library?: LibraryExercise | null;
  piece_name?: string; format_type?: string | null; conditioning_piece_template_id?: string | null;
};
export type TrainingProfile = { id: string; program_type: string; total_weeks: number; days_per_week: number; goal: string };
export type TrainingEnrollment = { program_name: string; start_date: string; training_days: string[]; workout_generator_profile_id?: string };
export type TrainingDocument = {
  profile: TrainingProfile | null; enrollment: TrainingEnrollment | null;
  exercises: TrainingRow[]; conditioning: TrainingRow[];
};
export type TrainingSnapshot = TrainingDocument & {
  draft_editable?: boolean; publishing_protocol?: number;
  version: string; editable: boolean; reason: string | null; manual: boolean;
  locked: { week_number: number; session_number: number; reason: string }[];
};
export type TrainingDraft = {
  snapshot: TrainingSnapshot | null; document: TrainingDocument | null; revision: number;
  savedRevision: number; replacing: boolean; week: number; session: number;
};
export const emptyDraft = (): TrainingDraft => ({ snapshot: null, document: null, revision: 0, savedRevision: 0, replacing: false, week: 1, session: 1 });
export const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const blockTypes = ["warmup", "movement_prep", "activation", "power", "strength", "main_strength", "secondary_strength", "accessory", "support_strength", "core", "cooldown"];
export const supportedTypes = ["strength_conditioning", "bodybuilding", "functional_longevity", "fat_loss"];
export const conditioningFormats = ["steady", "intervals", "rounds", "amrap", "emom", "for_time"];
export function newDocument(): TrainingDocument {
  const start = new Date(); start.setDate(start.getDate() + 1);
  return { profile: { id: "", program_type: "strength_conditioning", total_weeks: 4, days_per_week: 3, goal: "performance" },
    enrollment: { program_name: "Personal training programme", start_date: `${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,"0")}-${String(start.getDate()).padStart(2,"0")}`, training_days: ["mon", "wed", "fri"] }, exercises: [], conditioning: [] };
}
export function sessionRows(document: TrainingDocument, week: number, session: number) {
  // Match the retained mobile reader: a conditioning piece supersedes its
  // generated exercise-selection placeholder, while retaining that row on disk.
  const exercises = document.exercises.filter(r => r.block_type !== "conditioning" || !document.conditioning.some(c => c.week_number === r.week_number && c.session_number === r.session_number && c.block_order === r.block_order));
  return [...exercises, ...document.conditioning].filter(r => r.week_number === week && r.session_number === session)
    .sort((a,b) => a.block_order - b.block_order || (a.exercise_order || 1) - (b.exercise_order || 1));
}
export function lockedSession(snapshot: TrainingSnapshot | null, week: number, session: number) {
  return snapshot?.locked.find(r => r.week_number === week && r.session_number === session)?.reason;
}
export function duplicateSession(document: TrainingDocument, fromWeek: number, fromSession: number, toWeek: number, toSession: number): TrainingDocument {
  const copy = structuredClone(document);
  const phase = document.exercises.find(r=>r.week_number===toWeek)?.phase_name || document.exercises.find(r=>r.week_number===fromWeek)?.phase_name || "VIP coaching";
  for (const key of ["exercises", "conditioning"] as const) {
    copy[key] = copy[key].filter(r => r.week_number !== toWeek || r.session_number !== toSession);
    copy[key].push(...document[key].filter(r => r.week_number === fromWeek && r.session_number === fromSession).map(r => ({ ...structuredClone(r), id: crypto.randomUUID(), week_number: toWeek, session_number: toSession, phase_name:phase })));
  }
  return copy;
}
export function duplicateWeek(document: TrainingDocument, from: number, to: number) {
  let copy = document;
  for (let session = 1; session <= (document.profile?.days_per_week || 0); session++) copy = duplicateSession(copy, from, session, to, session);
  return copy;
}
export function exerciseRow(exercise: LibraryExercise, week: number, session: number, block: number, type: string, name: string, order: number): TrainingRow {
  const logging = exercise.load_prescription_type;
  const prescription: Prescription = { sets: type === "warmup" ? 2 : 3, rest_seconds: 60, rpe: 7 };
  if (logging === "time") prescription.duration_seconds = 30;
  else if (logging === "distance") prescription.distance_meters = 200;
  else prescription.reps = 8;
  return { id: crypto.randomUUID(), week_number: week, session_number: session, block_order: block, block_type: type,
    block_name: type.replaceAll("_", " "), session_goal: name, phase_name: "VIP coaching", exercise_order: order,
    exercise_id: exercise.id, exercise_name: exercise.name, load_prescription_type: exercise.load_prescription_type,
    library: exercise, prescription_json: prescription };
}
export function prescriptionFields(row: TrainingRow): PrescriptionField[] {
  const typed = typedPrescriptionFields(row); if (typed) return typed;
  const type = row.library?.load_prescription_type || row.load_prescription_type;
  const fields = [{ key: "sets", label: row.block_type === "warmup" ? "Warm-up sets" : "Working sets", max: 100 }];
  if (type === "time") fields.push({ key: "duration_seconds", label: "Duration (seconds)", max: 86400 });
  else if (type === "distance") fields.push({ key: "distance_meters", label: "Distance (metres)", max: 100000 });
  else fields.push({ key: "reps", label: row.library?.bilateral_unilateral === "unilateral" ? "Repetitions per side" : "Repetitions", max: 1000 });
  const result: { key: string; label: string; text?: boolean; max?: number }[] = [...fields, { key: "rpe", label: "RPE", max: 10 }, { key: "rest_seconds", label: "Rest (seconds)", max: 3600 }];
  if (!["time", "distance"].includes(type || "")) result.push({ key: "tempo", label: "Tempo", text: true });
  if (type && !["bodyweight", "time", "distance", "calories", "pace", "heart_rate"].includes(type)) result.push({ key: "load", label: "Load instruction", text: true });
  if (row.library?.instructions === null) result.push({ key: "exercise_notes", label: "Exercise instructions", text: true });
  return result;
}
/** Never discard unknown prescription keys. Explicit edits replace only the corresponding range. */
export function editPrescription(row: TrainingRow, key: string, value: unknown): TrainingRow {
  if (typedKind(row)) return editTypedPrescription(row,key,value);
  const prescription = { ...row.prescription_json };
  delete prescription[`${key}_range`];
  if (value === "") delete prescription[key]; else prescription[key] = value;
  return { ...row, prescription_json: prescription };
}
export function validateDocument(document: TrainingDocument): string | null {
  const p = document.profile, e = document.enrollment;
  if (!p || !e || !supportedTypes.includes(p.program_type)) return "This programme format is available for viewing only.";
  if (!e.program_name.trim() || e.program_name.length > 120) return "Enter a programme name of up to 120 characters.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.start_date) || !Number.isFinite(Date.parse(e.start_date))) return "Enter a valid start date.";
  if (!Number.isInteger(p.total_weeks) || p.total_weeks < 1 || p.total_weeks > 52) return "Choose between 1 and 52 weeks.";
  if (!Number.isInteger(p.days_per_week) || p.days_per_week < 1 || p.days_per_week > 7 || e.training_days.length !== p.days_per_week || new Set(e.training_days).size !== e.training_days.length || e.training_days.some(d => !days.includes(d))) return "Choose one training day for each weekly session.";
  if (document.exercises.length + document.conditioning.length > 5000) return "This programme exceeds the editor’s 5,000 exercise limit.";
  for (let w = 1; w <= p.total_weeks; w++) for (let s = 1; s <= p.days_per_week; s++) {
    if (!document.exercises.some(r => r.week_number === w && r.session_number === s)) return `Week ${w}, session ${s} needs a library exercise. The mobile schedule does not support conditioning-only sessions.`;
  }
  for (const r of [...document.exercises, ...document.conditioning]) {
    if (r.week_number < 1 || r.week_number > p.total_weeks || r.session_number < 1 || r.session_number > p.days_per_week) return "Remove sessions outside the selected duration or frequency before saving.";
    if (!r.session_goal?.trim() || !r.block_name?.trim()) return "Every session and block needs a name.";
    const raw = r.prescription_json;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "Every exercise needs a prescription.";
    if (["functional_longevity","fat_loss"].includes(p.program_type)) {
      if(p.program_type==="fat_loss" && (raw.semantics as Prescription)?.selected_implement_identity_required && !(typeof raw.implement_identity==="string"&&raw.implement_identity.trim()))return `Describe the equipment for ${r.exercise_name}.`;
      if (!typedKind(r)) return "Every specialised exercise needs its existing typed logging contract.";
      for(const field of prescriptionFields(r)) {
        const value=field.key.split(".").reduce<unknown>((v,k)=>v&&typeof v==="object"?(v as Record<string,unknown>)[k]:undefined,raw);
        if(value==null)continue;
        if(!field.text && !field.options && (typeof value!=="number"||!Number.isFinite(value)||value<(field.min??0)||value>(field.max??100000)))return `Check ${field.label} for ${r.exercise_name||r.piece_name}.`;
      }
      if(p.program_type==="functional_longevity"&&r.block_type!=="warmup"&&r.block_type!=="conditioning"&&!(raw.target as Prescription)?.load_unit)return `Choose how load is recorded for ${r.exercise_name}.`;
      continue;
    }
    for (const [key, max] of Object.entries({ sets: 100, reps: 1000, rpe: 10, rest_seconds: 3600, duration_seconds: 86400, duration_minutes: 1440, distance_meters: 100000 })) {
      if (raw[key] !== undefined && (typeof raw[key] !== "number" || !Number.isFinite(raw[key]) || (raw[key] as number) < 0 || (raw[key] as number) > max || (key !== "rpe" && !Number.isInteger(raw[key])))) return `Check ${key.replaceAll("_", " ")} for ${r.exercise_name || r.piece_name}.`;
    }
  }
  return null;
}
