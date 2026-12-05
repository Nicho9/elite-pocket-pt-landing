import type { Prescription, TrainingRow, TrainingSnapshot } from "./training";
export type PrescriptionField = { key: string; label: string; text?: boolean; max?: number; min?: number; step?: number; readOnly?: boolean; options?: {value:string;label:string}[] };
export type TypedKind = "functional_longevity" | "fat_loss_v2";
const object = (v: unknown): Prescription => v && typeof v === "object" && !Array.isArray(v) ? v as Prescription : {};
export function typedKind(row: TrainingRow): TypedKind | null {
  const p = row.prescription_json || {};
  if (p._fl_writer || p.program_type === "functional_longevity") return "functional_longevity";
  if (p.binding_version === "fat_loss_v2.catalogue.v1" || (row.program_type === "fat_loss" && Array.isArray(p.stages))) return "fat_loss_v2";
  return null;
}
export function prescriptionValue(row: TrainingRow, path: string): unknown {
  return path.split(".").reduce<unknown>((value,key) => object(value)[key] ?? (Array.isArray(value) ? value[Number(key)] : undefined), row.prescription_json)
    ?? (path.includes(".") ? undefined : object(row.resolved)[path]) ?? "";
}
export function setPrescriptionPath(raw: Prescription, path: string, value: unknown): Prescription {
  const copy = structuredClone(raw); const keys = path.split("."); let cursor: Record<string, unknown> = copy;
  for (const key of keys.slice(0,-1)) {
    if (!cursor[key] || typeof cursor[key] !== "object") cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  if (value === "") delete cursor[keys.at(-1)!]; else cursor[keys.at(-1)!] = value;
  return copy;
}
function numeric(key: string, label: string, max=100000, options: Partial<PrescriptionField>={}): PrescriptionField { return { key,label,max,min:0,...options }; }
function quantityLabel(unit: unknown, scope?: unknown) {
  const label = ({ repetitions:"Repetitions",metres:"Distance (metres)",seconds:"Duration (seconds)",machine_calories:"Device calories",individual_alternating_knee_lifts:"Alternating knee lifts" } as Record<string,string>)[String(unit)] || "Target";
  return label + (scope === "per_overhead_arm" ? " per overhead arm" : scope === "per_side" || scope === "each_side" ? " per side" : scope === "alternating_total" ? " · alternating total" : "");
}
// Keep the duration used by the native result validator equal to its timer.
// A retained interval may omit its final recovery; preserve that choice on edit.
export function synchroniseFatConditioningClock(raw: Prescription, before: Prescription = raw): Prescription {
  const p=structuredClone(raw); let total=0, timed=true;
  if (!Array.isArray(p.stages)) return p;
  p.stages=p.stages.map((item,i)=>{
    const s=object(item), old=object(Array.isArray(before.stages)?before.stages[i]:item);
    if (s.kind==="timed_repeats") {
      const omitFinal=old.duration_seconds!=null && Number(old.recovery_seconds)>0 && Number(old.duration_seconds)===Number(old.rounds)*(Number(old.work_seconds)+Number(old.recovery_seconds))-Number(old.recovery_seconds);
      s.duration_seconds=Number(s.rounds)*(Number(s.work_seconds)+Number(s.recovery_seconds))-(omitFinal?Number(s.recovery_seconds):0);
    } else if (s.kind==="alternating_emom") s.duration_seconds=Number(s.rounds)*Number(s.station_seconds)*(Array.isArray(s.targets)?s.targets.length:0);
    if (["continuous","recovery","amrap","timed_repeats","alternating_emom"].includes(String(s.kind))) total+=Number(s.duration_seconds);
    else timed=false;
    return s;
  });
  p.duration_seconds=timed?total:null;
  return p;
}
export function typedPrescriptionFields(row: TrainingRow): PrescriptionField[] | null {
  const kind = typedKind(row); if (!kind) return null;
  const p = row.prescription_json || {}; const fields: PrescriptionField[] = [];
  if (kind === "functional_longevity") {
    if (row.block_type === "conditioning") {
      fields.push(numeric("prescribed_block_seconds","Duration / cap (seconds)",1080,{min:720}),numeric("target_rpe","Target RPE",10,{min:1,step:.5}));
      const structure = object(p.structure);
      for (const [key,label] of Object.entries({ round_count:"Rounds",interval_count:"Intervals",recovery_seconds:"Recovery (seconds)",work_seconds:"Work (seconds)" })) if (structure[key] != null) fields.push(numeric(`structure.${key}`,label));
      if (Array.isArray(p.movements)) p.movements.forEach((m,i) => {
        const movement = object(m), target = object(movement.target);
        if (target.value != null) fields.push(numeric(`movements.${i}.target.value`,`${movement.name} · ${quantityLabel(target.unit)}`));
      });
      if (p.instructions != null) fields.push({key:"instructions",label:"Conditioning instructions",text:true});
      return fields;
    }
    if (row.block_type === "warmup") {
      fields.push(numeric("duration_seconds","Preparation allowance (seconds)",3600));
      if (Array.isArray(p.duration_seconds_range)) fields.push(numeric("duration_seconds_range.0","Minimum allowance (seconds)",3600),numeric("duration_seconds_range.1","Maximum allowance (seconds)",3600));
      if (p.effort_ceiling_rpe != null) fields.push(numeric("effort_ceiling_rpe","Effort ceiling (RPE)",10,{step:.5}));
      fields.push({key:"instructions",label:"Preparation instructions",text:true});
      return fields; // Preparation has time/instructions, not invented working sets.
    }
    const t = object(p.target);
    const fixedSets = !!(t.set_contract || t.optional_set_contract || t.offset_contract);
    const fixedDose = !!(t.set_contract || t.optional_set_contract || t.reps_total);
    for (const [key,label] of Object.entries({warmup_sets:"Warm-up sets",optional_sets:"Optional sets",total_sets:"Total logging sets",reps_per_side:"Repetitions per side"})) {
      if (t[key] != null) fields.push(numeric(`target.${key}`,label,100,{readOnly:true}));
    }
    fields.push(numeric("target.sets","Working sets",100,{min:1,readOnly:fixedSets}));
    if (t.target_kind === "distance") {
      fields.push(numeric("target.distance_m",t.side_semantics === "each_side" ? "Distance, both sides combined (metres)" : "Distance (metres)",100000,{readOnly:fixedDose}));
      if (t.distance_per_side_m != null) fields.push(numeric("target.distance_per_side_m","Distance per side (metres)",100000,{readOnly:fixedDose}));
    } else if (t.target_kind === "duration") fields.push(numeric("target.duration_seconds",quantityLabel("seconds",t.side_semantics),100000,{readOnly:fixedDose}));
    else {
      fields.push(numeric("target.reps_min",quantityLabel("repetitions",t.side_semantics)+(t.reps_min !== t.reps_max ? " · minimum" : ""),1000,{min:1,readOnly:fixedDose}));
      if (t.reps_min !== t.reps_max) fields.push(numeric("target.reps_max","Repetitions · maximum",1000,{min:1,readOnly:fixedDose}));
      if (t.reps_total != null) fields.push(numeric("target.reps_total","Total repetitions",1000,{readOnly:true}));
    }
    fields.push(numeric("target.rpe_fallback","RPE",10,{min:1,step:.5}),numeric("target.rest_seconds","Rest (seconds)",3600));
    if (t.intensity_percent !== null && t.intensity_percent != null) fields.push(numeric("target.intensity_percent","Assessment intensity (%)",100,{step:.5}));
    if (Array.isArray(object(t.intensity).range)) fields.push(numeric("target.intensity.range.0","Assessment intensity · minimum (%)",100,{step:.5}),numeric("target.intensity.range.1","Assessment intensity · maximum (%)",100,{step:.5}));
    if (object(p._fl_writer).authoring === "vip_personal_coaching" && !fixedSets) fields.push({key:"target.load_unit",label:"Load recorded as",options:[{value:"",label:"Choose load convention"},{value:"kg_total",label:"Total external kg"},{value:"kg_per_hand",label:"Kg per hand"},{value:"kg_added",label:"Added kg"},{value:"bodyweight",label:"Bodyweight"},{value:"none",label:"No external load"},{value:"assistance_level",label:"Assistance level"}]});
    if (t.tempo != null && t.tempo !== null) fields.push({key:"target.tempo",label:"Tempo",text:true});
    if (p.instructions != null) fields.push({key:"instructions",label:"Exercise instructions",text:true});
    return fields;
  }
  if (row.block_type === "conditioning") {
    for (const [key,label] of Object.entries({duration_seconds:"Total duration (seconds)",time_cap_seconds:"Time cap (seconds)"})) if (p[key] != null) fields.push(numeric(key,label,100000,{readOnly:key==="duration_seconds"}));
    const assignment = object(p.assignment); if (assignment.work_rpe != null) fields.push(numeric("assignment.work_rpe","Target RPE",10,{min:1,step:.5}));
    if (Array.isArray(p.stages)) p.stages.forEach((item,i) => {
      const stage = object(item), prefix = `Stage ${i+1}`;
      for (const [key,label] of Object.entries({duration_seconds:"duration (seconds)",rounds:"rounds / cycles",work_seconds:"work (seconds)",recovery_seconds:"recovery (seconds)",time_cap_seconds:"cap (seconds)",rest_between_rounds_seconds:"rest between rounds (seconds)",rest_between_repetitions_seconds:"rest between repetitions (seconds)",rest_after_round_seconds:"rest after round (seconds)",station_seconds:"station duration (seconds)",station_work_ceiling_seconds:"station work ceiling (seconds)",transition_seconds_included:"included transition (seconds)",quality_round_ceiling:"quality round ceiling"})) if (stage[key] != null) fields.push(numeric(`stages.${i}.${key}`,`${prefix} · ${label}`,100000,{readOnly:key==="duration_seconds"&&["timed_repeats","alternating_emom"].includes(String(stage.kind))}));
      if (Array.isArray(stage.targets)) stage.targets.forEach((item,j) => {
        const target=object(item); if (target.value != null) fields.push(numeric(`stages.${i}.targets.${j}.value`,`${prefix} · ${target.name || "Movement"} · ${quantityLabel(target.unit,target.scope)}`));
      });
    });
    return fields;
  }
  const rx=object(p.prescription), t=object(rx.target), sem=object(p.semantics);
  if (Array.isArray(sem.allowed_implements)) fields.push({key:"selected_implement",label:"Equipment",options:sem.allowed_implements.map(v=>({value:String(v),label:String(v).replaceAll("_"," ")}))});
  if (sem.selected_implement_identity_required) fields.push({key:"implement_identity",label:"Equipment identity / description",text:true});
  if (rx.sets != null) fields.push(numeric("prescription.sets",["preparation","warmup"].includes(row.block_type)?"Preparation sets":"Working sets",100,{min:1}));
  if (t.value != null) fields.push(numeric("prescription.target.value",quantityLabel(t.unit,t.scope)));
  if (rx.rpe != null) fields.push(numeric("prescription.rpe","RPE",10,{min:1,step:.5}));
  if (rx.between_sides_seconds != null) fields.push(numeric("prescription.between_sides_seconds","Rest between sides (seconds)",3600));
  if (rx.rest_seconds != null) fields.push(numeric("prescription.rest_seconds","Rest (seconds)",3600));
  if (rx.percent_1rm !== null && rx.percent_1rm != null) fields.push(numeric("prescription.percent_1rm","Assessment intensity (%)",100,{step:.5}));
  if (rx.fraction_of_chosen_working_load != null) fields.push(numeric("prescription.fraction_of_chosen_working_load","Fraction of chosen working load",1,{step:.05}));
  if (rx.tempo != null) fields.push({key:"prescription.tempo",label:"Tempo",text:true});
  return fields;
}
export function editTypedPrescription(row: TrainingRow, key: string, value: unknown): TrainingRow {
  const field = typedPrescriptionFields(row)?.find(f => f.key === key);
  if (!field || field.readOnly) return row;
  const before=row.prescription_json || {}; let p=setPrescriptionPath(before,key,value); const target=object(before.target);
  // The retained FL target has mirrors used by different presentation/logging versions.
  if (key === "target.reps_min" && target.reps_min === target.reps_max) {
    p=setPrescriptionPath(p,"target.reps_max",value); if ("reps" in target) p=setPrescriptionPath(p,"target.reps",value);
  }
  if (key === "target.rpe_fallback" && "rpe" in target) p=setPrescriptionPath(p,"target.rpe",value);
  if (key === "target.distance_m" && target.distance_per_side_m != null && typeof value === "number") p=setPrescriptionPath(p,"target.distance_per_side_m",value/2);
  if (key === "target.distance_per_side_m" && typeof value === "number") p=setPrescriptionPath(p,"target.distance_m",value*2);
  const movementValue=key.match(/^stages\.(\d+)\.targets\.(\d+)\.value$/);
  if (typedKind(row)==="fat_loss_v2" && movementValue) p=setPrescriptionPath(p,`stages.${movementValue[1]}.targets.${movementValue[2]}.exercise.prescription.target.value`,value);
  if (typedKind(row)==="fat_loss_v2" && row.block_type==="conditioning") p=synchroniseFatConditioningClock(p,before);
  return {...row,prescription_json:p};
}
export function typedRowHint(row: TrainingRow): string | null {
  const kind=typedKind(row); if (!kind) return null;
  const p=row.prescription_json || {}, t=object(p.target), rx=kind==="fat_loss_v2"?object(p.prescription):t;
  if (kind==="functional_longevity" && row.block_type==="warmup") return "Preparation is prescribed by time allowance and movement instructions. It does not prescribe working sets or a separate repetition target.";
  if (row.block_type==="conditioning") {
    const movements = Array.isArray(p.movements) ? p.movements.map(m => object(m).name).filter(Boolean).join(", ") : "";
    return `Format: ${String(p.format || row.format_type).replaceAll("_"," ")}. ${movements}${p.format === "continuous" ? " · Record total work at the duration; there is no fixed distance or calorie target." : ""} Existing movement identities, units and result format are retained.`;
  }
  return [rx.load_convention || rx.load_unit, t.side_semantics, t.counting, t.set_contract && "Fixed warm-up / working-set sequence", t.optional_set_contract && "Two required sets plus the existing optional set", t.reps_total && "Fixed equal-offset repetitions and side sequence", p.preparation_guidance && object(p.preparation_guidance).instructions].filter(Boolean).map(String).join(" · ");
}
export function canEditDraft(snapshot: TrainingSnapshot | null): boolean {
  if (!snapshot) return false;
  if (snapshot.draft_editable !== undefined) return snapshot.draft_editable;
  if (snapshot.reason && !snapshot.reason.startsWith("Manual assignment is locked") && !snapshot.reason.startsWith("This specialised programme is read-only")) return snapshot.editable;
  const type=snapshot.profile?.program_type;
  if (!type || ["strength_conditioning","bodybuilding"].includes(type)) return true;
  if (snapshot.enrollment?.workout_generator_profile_id && snapshot.enrollment.workout_generator_profile_id !== snapshot.profile?.id) return false;
  return ["functional_longevity","fat_loss"].includes(type) && snapshot.exercises.length>0 && [...snapshot.exercises,...snapshot.conditioning].every(r => {
    const kind=typedKind(r), p=r.prescription_json || {};
    return kind === "fat_loss_v2" || (kind === "functional_longevity" && object(p._fl_writer).writer_version === 4 && object(p._fl_writer).working_contract_version === 2 && object(p._fl_writer).conditioning_contract_version === 2);
  });
}
