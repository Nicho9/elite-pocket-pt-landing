import { editPrescription, lockedSession, sessionRows, validateDocument, type LibraryExercise, type Prescription, type TrainingDocument, type TrainingDraft, type TrainingRow, type TrainingSnapshot } from "./training";
import { compactDocument, manualExerciseRow } from "./manualPrescriptions";
import { canEditDraft, typedKind } from "./typedPrescriptions";
import { parseProgrammingPlan, type ProgrammingField, type ProgrammingPlan } from "./programmingSchema";
export type ExerciseMatch = { name: string; status: "exact" | "ambiguous" | "unmatched"; candidates: LibraryExercise[]; selectedId: string | null };
export type ProgrammingPreview = { plan: ProgrammingPlan; matches: ExerciseMatch[] };
export type PreviewBase = { clientId: string; week: number; session: number; revision: number; savedRevision: number; version: string; replacing: boolean; document: string };
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// Only spelling/spacing and explicit equipment aliases are interchangeable.
// Never remove movement qualifiers (front/back, seated, single-leg, etc.).
const exerciseName = (s: string) => normalize(s)
  .replace(/\b(bike|row|ski)\s*erg\b/g, "$1 erg")
  .replace(/\b(?:dumb\s*bells?|db)\b/g, "dumbbell")
  .replace(/\b(?:bar\s*bells?|bb)\b/g, "barbell")
  .replace(/\b(?:kettle\s*bells?|kb)\b/g, "kettlebell");
const equipmentWords = /\b(?:barbell|dumbbell|kettlebell|cable|machine|smith|band|bodyweight)\b/g;
function identity(name: string) {
  const normalized = exerciseName(name);
  return { name: normalized, equipment: [...new Set(normalized.match(equipmentWords) || [])].sort().join(" "), movement: normalized.replace(equipmentWords, "").replace(/\s+/g, " ").trim() };
}
export function matchExercise(name: string, library: LibraryExercise[]): ExerciseMatch {
  const query = identity(name), tokens = query.name.split(" ");
  if (!query.name) return { name, status: "unmatched", candidates: [], selectedId: null };
  const identities = (e: LibraryExercise) => {
    const canonical = identity(e.name), loggingEquipment = ({ barbell_load: "barbell", dumbbell_load: "dumbbell", kettlebell_load: "kettlebell" } as Record<string, string>)[e.load_prescription_type || ""];
    return [e.name, e.display_name || ""].filter(Boolean).map(n => {
      const alias = identity(n), equipment = alias.equipment || canonical.equipment || loggingEquipment || "";
      // Contradictory catalogue metadata is never an automatic selection.
      const conflict = !!loggingEquipment && !!equipment && !equipment.split(" ").includes(loggingEquipment);
      return { ...alias, equipment, conflict };
    });
  };
  const compatible = library.filter(e => identities(e).some(i => i.movement === query.movement && (!query.equipment || i.equipment === query.equipment)));
  const exact = compatible.filter(e => identities(e).some(i => !i.conflict && i.movement === query.movement && (query.equipment ? i.equipment === query.equipment : i.name === query.name)));
  const ranked = library.map(e => ({ e, score: Math.max(...identities(e).map(i => tokens.filter(t => i.name.split(" ").includes(t)).length + (query.equipment && i.equipment === query.equipment ? 2 : 0))) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name));
  // An equipment-free alias must not hide other equipment variants of the same movement.
  if (exact.length && !query.equipment && compatible.length > exact.length) return { name, status: "ambiguous", candidates: compatible, selectedId: null };
  const candidates = exact.length ? exact : ranked.slice(0, 12).map(x => x.e);
  return { name, status: exact.length === 1 ? "exact" : candidates.length ? "ambiguous" : "unmatched", candidates, selectedId: exact.length === 1 ? exact[0].id : null };
}
export function exerciseNames(plan: ProgrammingPlan): string[] {
  return [...new Set(plan.changes.flatMap(c => c.action === "remove" ? [] : [...(c.exercise_name ? [c.exercise_name] : []), ...(c.movements?.map(m => m.exercise_name) || [])]))];
}
export function previewBase(draft: TrainingDraft, clientId: string): PreviewBase {
  if (!draft.document || !draft.snapshot) throw new Error("Load or create a programme first.");
  return { clientId, week: draft.week, session: draft.session, revision: draft.revision, savedRevision: draft.savedRevision, version: draft.snapshot.version, replacing: draft.replacing, document: JSON.stringify(compactDocument(draft.document)) };
}
export function previewIsCurrent(draft: TrainingDraft, clientId: string, base: PreviewBase): boolean {
  return !!draft.document && !!draft.snapshot && JSON.stringify(previewBase(draft, clientId)) === JSON.stringify(base);
}
export function assistantAvailability(draft: TrainingDraft): string | null {
  if (!draft.document || !draft.snapshot || !canEditDraft(draft.snapshot)) return "This programme is read-only.";
  if (!["strength_conditioning", "bodybuilding"].includes(draft.document.profile?.program_type || "")) return "AI programming supports Strength & Conditioning and Bodybuilding only. Functional Longevity and Fat Loss contracts cannot be converted.";
  if (!draft.replacing && lockedSession(draft.snapshot, draft.week, draft.session)) return "This workout is locked or has recorded activity and cannot be changed.";
  if (sessionRows(draft.document, draft.week, draft.session).some(typedKind)) return "This session contains specialised logging contracts. Edit it manually.";
  return null;
}
export function assertFreshActivity(draft: TrainingDraft, fresh: TrainingSnapshot) {
  if (!fresh || fresh.version !== draft.snapshot?.version) throw new Error("The saved programme or workout activity changed. Your draft is kept. Reload before generating a new preview.");
  if (!canEditDraft(fresh) || (!draft.replacing && lockedSession(fresh, draft.week, draft.session))) throw new Error("This workout is now locked or has recorded activity. Your draft is kept.");
}
export function applyProgrammingPreview(draft: TrainingDraft, clientId: string, base: PreviewBase, preview: ProgrammingPreview, instructions: string, approveDefaults: boolean, approveMissing: boolean): TrainingDraft {
  if (!previewIsCurrent(draft, clientId, base)) throw new Error("This preview is stale because the draft or selected session changed. Generate a new preview. Your edits are kept.");
  const unavailable = assistantAvailability(draft); if (unavailable) throw new Error(unavailable);
  const result = buildProgrammingPreview(draft.document!, draft.week, draft.session, preview, instructions);
  if (result.errors.length) throw new Error(result.errors[0]);
  if (result.defaults.length && !approveDefaults) throw new Error("Approve the proposed defaults before applying.");
  if (result.missing.length && !approveMissing) throw new Error("Review the missing values before applying an incomplete draft.");
  for (const key of ["exercises", "conditioning"] as const) result.document[key] = result.document[key].map(r => r.id.startsWith("ai-preview-") ? { ...r, id: crypto.randomUUID() } : r);
  return { ...draft, document: result.document, revision: draft.revision + 1 };
}
const nonempty = (v: unknown): boolean => v !== null && v !== undefined && v !== "";
function conditioningLine(row: TrainingRow): string {
  const rx = row.prescription_json || {}, structure = rx.structure as Prescription || {};
  const parts = [String(row.format_type).replaceAll("_", " ")];
  if (nonempty(structure.rounds)) parts.push(`${structure.rounds} ${row.format_type === "intervals" ? "intervals" : "rounds"}`);
  for (const movement of (Array.isArray(structure.movements) ? structure.movements : []) as Prescription[]) {
    const options = movement.type === "calories" ? movement.modality_options : movement.exercise_options;
    const name = Array.isArray(options) ? options.join(" / ") : "Movement";
    parts.push(`${name}: ${movement.type === "calories" ? `${movement.amount} calories` : movement.reps}`);
  }
  for (const [key, label, unit] of [["work_seconds", "Work", "s"], ["rest_seconds", "Rest", "s"], ["duration_minutes", "Duration / cap", "min"], ["target_rpe", "RPE", ""]]) {
    const value = key === "duration_minutes" ? structure.duration_minutes ?? rx[key] : key === "target_rpe" ? rx[key] ?? rx.rpe : rx[key];
    if (nonempty(value)) parts.push(`${label} ${value}${unit ? ` ${unit}` : ""}`);
  }
  if (nonempty(rx._vip_coach_instructions)) parts.push(`Coach instructions: ${rx._vip_coach_instructions}`);
  return parts.join(" · ");
}
const evidenceText = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
function containsPhrase(text: string, phrase: string): boolean {
  if (!phrase) return false;
  for (let at = text.indexOf(phrase); at >= 0; at = text.indexOf(phrase, at + 1)) {
    const before = text[at - 1] || " ", after = text[at + phrase.length] || " ";
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after) && !(/^[\d.]/.test(phrase) && /[.+-]/.test(before))) return true;
  }
  return false;
}
function quantities(text: string) {
  const units: Record<string, [string, number]> = { s: ["time", 1], sec: ["time", 1], secs: ["time", 1], second: ["time", 1], seconds: ["time", 1], min: ["time", 60], mins: ["time", 60], minute: ["time", 60], minutes: ["time", 60], h: ["time", 3600], hr: ["time", 3600], hrs: ["time", 3600], hour: ["time", 3600], hours: ["time", 3600], m: ["distance", 1], meter: ["distance", 1], meters: ["distance", 1], metre: ["distance", 1], metres: ["distance", 1], km: ["distance", 1000], kilometer: ["distance", 1000], kilometers: ["distance", 1000], kilometre: ["distance", 1000], kilometres: ["distance", 1000] };
  return [...evidenceText(text).matchAll(/(?<![\p{L}\p{N}.+-])(\d+(?:\.\d+)?|\.\d+)\s*([a-z]+)\b/gu)].flatMap(m => units[m[2]] ? [{ dimension: units[m[2]][0], value: Number(m[1]) * units[m[2]][1], text: m[0] }] : []);
}
function supportedText(value: string, quote: string): boolean {
  const canonical = (s: string) => evidenceText(s).replace(/\b(?:each|per) side\b/g, "per side").replace(/\bzone\s*([1-5])\b/g, "zone $1");
  if (containsPhrase(canonical(quote), canonical(value))) return true;
  // A movement target may express the same exact quantity in another unit.
  const target = quantities(value);
  return target.length === 1 && evidenceText(value) === target[0].text && quantities(quote).some(q => q.dimension === target[0].dimension && q.value === target[0].value);
}
function directlySupported(field: ProgrammingField, instructions: string): boolean {
  const quote = evidenceText(field.evidence);
  if (field.source === "default" || !quote || !containsPhrase(evidenceText(instructions), quote)) return false;
  if (typeof field.value === "string") return supportedText(field.value, quote);
  const unit = ({ duration_seconds: ["time", 1], rest_seconds: ["time", 1], work_seconds: ["time", 1], duration_minutes: ["time", 60], distance_meters: ["distance", 1] } as Record<string, [string, number]>)[field.key];
  if (unit && typeof field.value === "number") {
    const measures = quantities(quote);
    if (measures.length) return measures.some(q => q.dimension === unit[0] && q.value === Number(field.value) * unit[1]);
  }
  const quotedNumbers = (quote.match(/[-+]?(?:\d+(?:\.\d+)?|\.\d+)/g) || []).map(Number);
  return (Array.isArray(field.value) ? field.value : [field.value]).every(n => quotedNumbers.includes(n));
}
function continuousWarmup(row: TrainingRow, name: string, fields: ProgrammingField[], instructions: string): boolean {
  if (row.block_type !== "warmup" || (row.library?.load_prescription_type || row.load_prescription_type) !== "time") return false;
  const duration = fields.find(f => f.key === "duration_seconds");
  if (!duration || !directlySupported(duration, instructions) || fields.some(f => f.key.endsWith("_range") || f.key === "sets" && f.value !== 1)) return false;
  return instructions.split(/[\n;]+|(?<=[.!?])\s+/).some(line => {
    const normalized = exerciseName(line);
    return /\bwarm\s*-?\s*up\b/i.test(line) && normalized.includes(exerciseName(name)) && quantities(line).length === 1
      && quantities(line)[0].dimension === "time" && quantities(line)[0].value === duration.value
      && !/\b(?:sets?|rounds?|intervals?|repeat\w*|rest|alternat\w*|then|followed|circuit)\b|\d\s*[x×]/i.test(line.replace(/\b1\s+set\b/i, ""));
  });
}
function hasZone(rx: Prescription): boolean {
  const movements = (rx.structure as Prescription)?.movements;
  return [rx.exercise_notes, rx._vip_coach_instructions, ...(Array.isArray(movements) ? movements.map(m => m?.reps) : [])].some(value => typeof value === "string" && /\bzone\s*[1-5]\b/i.test(value));
}
export function buildProgrammingPreview(document: TrainingDocument, week: number, session: number, preview: ProgrammingPreview, instructions: string) {
  const plan = parseProgrammingPlan(preview.plan), errors = [...plan.unsupported], missing: string[] = [], defaults: string[] = [];
  const interpretations: string[] = [];
  const result = structuredClone(document), rows = sessionRows(document, week, session), touched = new Set<string>();
  const changes: { label: string; before: TrainingRow | null; after: TrainingRow | null }[] = [];
  if (!["strength_conditioning", "bodybuilding"].includes(document.profile?.program_type || "") || rows.some(typedKind)) throw new Error("Specialised programming is unsupported.");
  const select = (name: string) => {
    const match = preview.matches.find(m => m.name === name), exercise = match?.candidates.find(e => e.id === match.selectedId);
    if (!exercise) errors.push(`Resolve the library exercise “${name}”.`);
    return exercise;
  };
  let nextBlock = Math.max(0, ...rows.map(r => r.block_order));
  for (const [index, change] of plan.changes.entries()) {
    const refIndex = change.row_ref?.match(/^r(\d+)$/)?.[1];
    const before = refIndex === undefined ? undefined : rows[Number(refIndex)];
    const collection = change.kind === "exercise" ? "exercises" : "conditioning";
    if (change.action !== "add" && (!before || !document[collection].some(r => r.id === before.id))) { errors.push("The AI referenced an unknown session row."); continue; }
    if (change.action === "add" && change.row_ref !== null) { errors.push("A new exercise cannot replace an existing row implicitly."); continue; }
    if (before && touched.has(before.id)) { errors.push("The AI proposed conflicting changes to the same row."); continue; }
    if (before) touched.add(before.id);
    if (change.action === "remove") {
      result[collection] = result[collection].filter(r => r.id !== before!.id);
      if (change.kind === "conditioning") result.exercises = result.exercises.filter(r => !(r.week_number === week && r.session_number === session && r.block_order === before!.block_order && r.block_type === "conditioning"));
      changes.push({ label: `Remove ${before!.exercise_name || before!.piece_name}`, before: before!, after: null }); continue;
    }
    let row: TrainingRow;
    const block = change.block_order ?? before?.block_order ?? ++nextBlock;
    nextBlock = Math.max(nextBlock, block);
    const sessionName = plan.session_name || rows[0]?.session_goal || `Session ${session}`;
    if (change.kind === "exercise") {
      if (change.movements !== null || change.format !== null) { errors.push("An exercise cannot use a conditioning structure."); continue; }
      const exercise = change.exercise_name ? select(change.exercise_name) : before?.library;
      if (change.action === "add" && !exercise) { if (!change.exercise_name) errors.push("A new exercise needs a library name."); continue; }
      if (before && exercise && exercise.id !== before.exercise_id) { errors.push("Replace an exercise with explicit remove and add changes so its logging contract is rebuilt."); continue; }
      if (before) row = structuredClone(before);
      else {
        const sibling = rows.find(r => r.block_order === block);
        row = manualExerciseRow(document, exercise!, week, session, block, change.block_type || sibling?.block_type || "strength", sessionName, change.exercise_order ?? Math.max(0, ...result.exercises.filter(r => r.week_number === week && r.session_number === session && r.block_order === block).map(r => r.exercise_order || 1)) + 1);
        row.block_name = change.block_name || sibling?.block_name || row.block_name;
        // manualExerciseRow supplies manual-editor defaults. The AI must not inherit them.
        row.prescription_json = {}; row.id = `ai-preview-${index}`;
        if (!change.block_type && !sibling) defaults.push(`${exercise!.name}: proposed Strength block.`);
      }
      const type = exercise?.load_prescription_type || row.library?.load_prescription_type || row.load_prescription_type;
      if (["calories", "pace", "heart_rate"].includes(type || "")) errors.push(`${row.exercise_name}: use conditioning for this logging contract.`);
      const quantity = type === "time" ? "duration_seconds" : type === "distance" ? "distance_meters" : "reps";
      if (change.fields.some(f => ["reps", "duration_seconds", "distance_meters"].includes(f.key.replace(/_range$/, "")) && f.key.replace(/_range$/, "") !== quantity)) errors.push(`${row.exercise_name}: the library logs ${quantity.replaceAll("_", " ")}; the requested target is incompatible.`);
      if (row.library?.bilateral_unilateral === "unilateral" && change.fields.some(f => ["reps", "reps_range"].includes(f.key) && /\b(?:total|alternating)\s+(?:reps|repetitions)\b|\b(?:reps|repetitions)\s+(?:total|alternating)\b/i.test(f.evidence))) errors.push(`${row.exercise_name}: the library logs repetitions per side. Clarify the requested total/alternating repetitions before applying.`);
      row.block_type = change.block_type || row.block_type;
    } else {
      if (change.exercise_name !== null || change.block_type !== null) { errors.push("Conditioning must use a conditioning block and named movements."); continue; }
      if (before) {
        row = structuredClone(before);
        if (before.conditioning_piece_template_id) {
          if (!before.resolved || typeof before.resolved !== "object") { errors.push("This conditioning template has no resolved prescription. Edit it manually."); continue; }
          row.prescription_json = structuredClone(before.resolved as Prescription);
        }
      } else row = { id: `ai-preview-${index}`, week_number: week, session_number: session, phase_name: document.exercises.find(r => r.week_number === week)?.phase_name || "VIP coaching", block_order: block, block_type: "conditioning", block_name: "Conditioning", session_goal: sessionName, program_type: document.profile?.program_type, load_prescription_type: "conditioning_piece", prescription_json: {} };
      if (before && change.format && change.format !== before.format_type) { errors.push("Changing an existing conditioning format requires explicit remove and add changes."); continue; }
      row.format_type = change.format || row.format_type;
      row.piece_name = change.name || row.piece_name || "Conditioning";
      row.conditioning_piece_template_id = null; delete row.resolved;
      if (!row.format_type) errors.push("Choose a conditioning format in the instructions.");
      if (change.movements) {
        const previousMovements = (row.prescription_json?.structure as Prescription)?.movements;
        const retained = Array.isArray(previousMovements) ? [...previousMovements] as Prescription[] : [];
        const movements = change.movements.map(m => {
          const exercise = select(m.exercise_name);
          if (!supportedText(m.target, instructions)) defaults.push(`${m.exercise_name}: review interpreted target “${m.target}”.`);
          const existing = retained.findIndex(old => old.exercise_id === exercise?.id);
          const movement = existing >= 0 ? { ...retained.splice(existing, 1)[0] } : {};
          if (m.calories !== null) {
            // The logger reads amount, not target. Never silently use conflicting doses.
            const calorieTarget = m.target.trim().match(/^(\d+(?:\.\d+)?)\s*(?:cal|cals|calories|kcal)$/i);
            if (!calorieTarget || Number(calorieTarget[1]) !== m.calories) errors.push(`${m.exercise_name}: the calorie amount must match the exact movement target. Clarify the calorie prescription.`);
            delete movement.reps; delete movement.exercise_options;
            return { ...movement, type: "calories", amount: m.calories, modality_options: [exercise?.display_name || exercise?.name], exercise_id: exercise?.id };
          }
          delete movement.amount; delete movement.modality_options;
          return { ...movement, type: "exercise", reps: m.target, exercise_options: [exercise?.display_name || exercise?.name], exercise_id: exercise?.id };
        });
        row.prescription_json = { ...row.prescription_json, structure: { ...(row.prescription_json?.structure as Prescription || {}), movements } };
      }
    }
    row.block_order = block; row.block_name = change.block_name || row.block_name;
    if (change.exercise_order !== null && change.kind === "exercise") row.exercise_order = change.exercise_order;
    const singleWarmup = !before && change.kind === "exercise" && continuousWarmup(row, change.exercise_name!, change.fields, instructions);
    for (const field of change.fields) {
      if (!directlySupported(field, instructions) && !(singleWarmup && field.key === "sets" && field.value === 1)) defaults.push(`${row.exercise_name || row.piece_name}: proposed ${field.key.replaceAll("_", " ")} = ${String(field.value)}.`);
      if (change.kind === "exercise") {
        const aliases: Record<string, string[]> = { rpe: ["target_rpe"], duration_seconds: ["seconds", "time", "target_time"], distance_meters: ["distance", "target_distance"], load: ["suggested_load_value", "suggested_starting_value_display", "suggested_starting_value", "anchor_value"] };
        for (const key of aliases[field.key] || []) {
          const value = row.prescription_json?.[key];
          if (nonempty(value) && String(value) !== String(field.value)) errors.push(`${row.exercise_name}: existing ${key.replaceAll("_", " ")} would override the new ${field.key.replaceAll("_", " ")} in mobile logging. Rebuild this row with explicit remove and add changes; its logging metadata will not be silently changed.`);
        }
        if (field.key === "rpe" && typeof field.value === "number" && Math.round(field.value * 10) / 10 !== field.value) errors.push(`${row.exercise_name}: the current mobile publishing contract rounds RPE to one decimal place. Specify a supported exact RPE before applying.`);
      }
      if (change.kind === "conditioning" && field.key === "duration_minutes" && nonempty((row.prescription_json?.structure as Prescription)?.duration_minutes)) {
        // The retained mobile detail reader prefers the nested legacy cap.
        row.prescription_json = { ...row.prescription_json, structure: { ...(row.prescription_json!.structure as Prescription), duration_minutes: field.value } };
      }
      if (field.key === "rounds") row.prescription_json = { ...row.prescription_json, structure: { ...(row.prescription_json?.structure as Prescription || {}), rounds: field.value } };
      else if (field.key.endsWith("_range")) {
        const base = field.key.replace(/_range$/, ""); row = editPrescription(row, base, ""); row = editPrescription(row, field.key, field.value);
      } else row = editPrescription(row, field.key, field.value);
    }
    if (singleWarmup && !nonempty(row.prescription_json?.sets)) {
      row = editPrescription(row, "sets", 1);
      interpretations.push(`${row.exercise_name}: one continuous timed warm-up is recorded as 1 set.`);
    }
    const rx = row.prescription_json || {};
    if (change.kind === "exercise") {
      // The retained VIP resolver reduces ranges to exact values (or drops their
      // logging target). Keep the proposal visible, but never approve that loss.
      for (const [key, value] of Object.entries(rx)) {
        if (key.endsWith("_range") && Array.isArray(value)) errors.push(`${row.exercise_name}: ${key.replaceAll("_", " ")} cannot be preserved by the current mobile publishing contract. Specify an exact target before applying; no midpoint will be chosen.`);
      }
      const logging = row.library?.load_prescription_type || row.load_prescription_type;
      const quantity = logging === "time" ? "duration_seconds" : logging === "distance" ? "distance_meters" : "reps";
      for (const key of ["sets", quantity, ...(!singleWarmup && !hasZone(rx) ? ["rpe"] : []), ...(!singleWarmup && rx.sets !== 1 ? ["rest_seconds"] : [])]) if (!nonempty(rx[key]) && !nonempty(rx[`${key}_range`])) missing.push(`${row.exercise_name}: ${key.replaceAll("_", " ")} is not specified; it will stay blank.`);
    } else {
      const structure = rx.structure as Prescription || {};
      for (const key of [...(!hasZone(rx) ? ["target_rpe"] : []), ...(["steady", "amrap", "emom"].includes(row.format_type || "") ? ["duration_minutes"] : []), ...(["intervals"].includes(row.format_type || "") ? ["work_seconds", "rest_seconds"] : [])]) if (!nonempty(rx[key])) missing.push(`${row.piece_name}: ${key.replaceAll("_", " ")} is not specified.`);
      if (["rounds", "intervals"].includes(row.format_type || "") && !structure.rounds) missing.push(`${row.piece_name}: rounds / intervals are not specified.`);
      if (!Array.isArray(structure.movements) || !structure.movements.length) errors.push(`${row.piece_name}: conditioning requires library movements.`);
      // Mobile summaries prefer prescription_line over the structured dose.
      // Rebuild it on every edit, while retaining and exposing coach free text.
      if (before && !change.fields.some(f => f.key === "_vip_coach_instructions")) {
        const previousRx = (before.conditioning_piece_template_id ? before.resolved : before.prescription_json) as Prescription;
        const generatedSummary = previousRx?.prescription_line === conditioningLine({ ...before, prescription_json: previousRx });
        const retainedInstructions = rx._vip_coach_instructions ?? (generatedSummary ? undefined : rx.prescription_line);
        if (nonempty(retainedInstructions)) {
          row.prescription_json = { ...rx, _vip_coach_instructions: retainedInstructions };
          defaults.push(`${row.piece_name}: review retained conditioning instructions against the changed targets: ${retainedInstructions}`);
        }
      }
      row.prescription_json = { ...row.prescription_json, prescription_line: conditioningLine(row) };
    }
    if (before) result[collection] = result[collection].map(r => r.id === before.id ? row : r); else result[collection].push(row);
    changes.push({ label: `${before ? "Update" : "Add"} ${row.exercise_name || row.piece_name}`, before: before || null, after: row });
  }
  if (plan.session_name) {
    for (const key of ["exercises", "conditioning"] as const) result[key] = result[key].map(r => r.week_number === week && r.session_number === session ? { ...r, session_goal: plan.session_name!, session_name: plan.session_name! } : r);
  }
  // Renumber exercise positions after explicit removals; no other session changes.
  const target = sessionRows(result, week, session), orders = new Map<number, number>();
  for (const row of target.filter(r => r.exercise_id)) { const n = (orders.get(row.block_order) || 0) + 1; orders.set(row.block_order, n); row.exercise_order = n; }
  for (const block of new Set(target.map(r => r.block_order))) {
    const group = target.filter(r => r.block_order === block);
    if (new Set(group.map(r => `${r.block_type}:${r.block_name}`)).size > 1 || (group.some(r => r.block_type === "conditioning") && group.length > 1)) errors.push(`Block ${block} has conflicting names or types. Specify a separate block.`);
  }
  if (!target.some(r => r.exercise_id)) errors.push("The mobile schedule requires at least one library exercise outside conditioning in this session.");
  if (!changes.length && !plan.session_name) errors.push("No supported workout changes were proposed.");
  // Validate just this session so incomplete future weeks do not prevent local authoring.
  const sessionDocument: TrainingDocument = { profile: { ...result.profile!, total_weeks: 1, days_per_week: 1 }, enrollment: { ...result.enrollment!, training_days: [result.enrollment!.training_days[0]] }, exercises: result.exercises.filter(r => r.week_number === week && r.session_number === session).map(r => ({ ...r, week_number: 1, session_number: 1 })), conditioning: result.conditioning.filter(r => r.week_number === week && r.session_number === session).map(r => ({ ...r, week_number: 1, session_number: 1 })) };
  const validation = validateDocument(sessionDocument); if (validation) errors.push(validation);
  const programmeValidation = validateDocument(compactDocument(result));
  return { document: result, changes, newSession: rows.length === 0, interpretations, errors: [...new Set(errors)], missing: [...new Set(missing)], defaults: [...new Set(defaults)], programmeValidation };
}
