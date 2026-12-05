import type { LibraryExercise, Prescription, TrainingDocument, TrainingRow } from "./training";
import { exerciseRow } from "./training";
import { synchroniseFatConditioningClock } from "./typedPrescriptions";
const object=(v:unknown):Prescription=>v&&typeof v==="object"&&!Array.isArray(v)?v as Prescription:{};
export const fatBlockTypes=["preparation","warmup","main","secondary","strength","accessory","core","stability_activation","conditioning","cooldown"];
export const fatFormats=["continuous_aerobic","distance_intervals","time_intervals","mixed_machine","amrap_2","amrap_3","for_time_2","for_time_3","descending_ladder","alternating_emom","multiple_amrap_blocks","chipper"];
export const flFormats=["continuous","amrap","for_time","intervals"];
const flWriter={writer_version:4,working_contract_version:2,conditioning_contract_version:2,prescription_schema_version:2,authoring:"vip_personal_coaching"};
export function manualExerciseRow(doc:TrainingDocument,exercise:LibraryExercise,week:number,session:number,block:number,type:string,name:string,order:number):TrainingRow {
 const row=exerciseRow(exercise,week,session,block,type,name,order),kind=doc.profile?.program_type;
 row.program_type=kind;row.phase_name=doc.exercises.find(r=>r.week_number===week)?.phase_name||"VIP coaching";
 if(kind==="functional_longevity") {
  const template=doc.exercises.find(r=>r.exercise_id===exercise.id&&(r.block_type==="warmup")===(type==="warmup"))?.prescription_json || exercise.fl_prescription;
  let rx:Prescription;
  if(template && (type==="warmup"?typeof template.duration_seconds==="number":!!template.target)) rx=structuredClone(template);
  else if(type==="warmup") rx={duration_seconds:60,instructions:exercise.instructions || "",effort_ceiling_rpe:4,working_set_count:0};
  else {
   const logging=exercise.load_prescription_type;
   const target_kind=logging==="time"?"duration":logging==="distance"?"distance":"repetitions";
   const unit=({barbell_load:"kg_total",dumbbell_load:"kg_per_hand",kettlebell_load:"kg_total",added_weight:"kg_added",bodyweight:"bodyweight",time:"none",distance:"none"} as Record<string,string>)[logging || ""] || "";
   rx={instructions:exercise.instructions || "",target:{target_kind,sets:3,rpe_fallback:7,rest_seconds:60,load_unit:unit,load_convention:unit?unit.replaceAll("_"," "):"Choose the exercise's load convention",side_semantics:exercise.bilateral_unilateral==="unilateral"?"each_side":"bilateral",suggested_kg:null,
    ...(target_kind==="repetitions"?{reps_min:8,reps_max:8,reps:8}:target_kind==="duration"?{duration_seconds:30}:{distance_m:100})}};
  }
  // Parser version metadata is not a generated approval or competency claim.
  rx={...rx,_fl_writer:flWriter,prescription_schema_version:2,exercise_id:exercise.id,exercise_name:exercise.name,block_type:type,block_order:block,exercise_order:order};
  delete rx._fl_digest;delete rx._fl_session;
  row.prescription_json=rx;row.load_prescription_type=type==="warmup"?"warmup":object(rx.target).target_kind==="duration"?"time":object(rx.target).target_kind==="distance"?"distance":"rpe_only";
 } else if(kind==="fat_loss") {
  if(!exercise.fat_loss_binding)throw new Error("This exercise has no verified Fat Loss V2 logging binding. Choose a bound exercise or use a Strength & conditioning programme.");
  const bound=structuredClone(exercise.fat_loss_binding),rx=object(bound.prescription),sem=object(bound.semantics);
  rx.sets ??= 1;rx.rpe ??= 7;rx.rest_seconds ??= 60;
  // No automatic level, day, block selection or fabricated competency evidence.
  row.prescription_json={...bound,block_type:type,block_order:block,exercise_order:order,authoring:"vip_personal_coaching",selected_implement:sem.implement ?? (Array.isArray(sem.allowed_implements)?sem.allowed_implements[0]:null),implement_identity:sem.selected_implement_identity_required?"":null,
   result_schema:{version:"fat_loss_v2.result.v1",kind:"sets",quantity_unit:object(rx.target).unit,quantity_scope:object(rx.target).scope,load_unit:rx.load_unit}};
  row.exercise_name=String(bound.exercise_name);row.load_prescription_type="fat_loss_v2";
 }
 return row;
}
export function moveBlock(doc:TrainingDocument,week:number,session:number,from:number,to:number):TrainingDocument {
 for(const key of ["exercises","conditioning"] as const)doc[key]=doc[key].map(r=>r.week_number===week&&r.session_number===session?{...r,block_order:r.block_order===from?to:r.block_order===to?from:r.block_order}:r);
 return doc;
}
export function compactDocument(doc:TrainingDocument):TrainingDocument {
 const strip=(r:TrainingRow)=>{const out={...r};delete out.library;delete out.resolved;return out;};
 return {profile:doc.profile,enrollment:doc.enrollment,exercises:doc.exercises.map(strip),conditioning:doc.conditioning.map(strip)};
}
export function newTypedConditioning(kind:string,format:string,difficulty="intermediate"):Prescription {
 if(kind==="functional_longevity")return {_fl_writer:flWriter,schema_version:2,program_type:kind,difficulty,conditioning_contract:"fl_conditioning_v2",conditioning_library_contract:"fl_conditioning_library_v1",conditioning_unit_contract:"fl_conditioning_units_v1",format,prescribed_block_seconds:900,target_rpe:7,movements:[],
  ...(format==="continuous"?{conditioning_continuous_contract:"fl_continuous_v1"}:{}),structure:format==="continuous"?{completion:"at_duration_record_total"}:format==="for_time"?{completion:"finish_work_or_time_cap",round_count:3,recovery_seconds:30,recovery_mode:"rest",recovery_placement:"after_round",include_final_recovery:false}:format==="intervals"?{completion:"finish_efforts_or_time_cap",interval_count:5,recovery_seconds:60,recovery_mode:"rest",recovery_placement:"after_effort",include_final_recovery:false}:{completion:"at_clock_record_work",recovery_seconds:30,recovery_mode:"rest",recovery_placement:"after_round",include_final_recovery:false}};
 const kindOfStage=({continuous_aerobic:"continuous",distance_intervals:"distance_repeats",time_intervals:"timed_repeats",mixed_machine:"continuous",amrap_2:"amrap",amrap_3:"amrap",for_time_2:"rounds",for_time_3:"rounds",descending_ladder:"rounds",alternating_emom:"alternating_emom",multiple_amrap_blocks:"amrap",chipper:"chipper"} as Record<string,string>)[format];
 const stage:Prescription={kind:kindOfStage,targets:[]};
 if(["continuous","amrap"].includes(kindOfStage))stage.duration_seconds=600;
 else {stage.rounds=3;if(kindOfStage==="timed_repeats")Object.assign(stage,{work_seconds:60,recovery_seconds:30});if(kindOfStage==="distance_repeats")stage.rest_between_repetitions_seconds=60;if(kindOfStage==="alternating_emom")Object.assign(stage,{station_seconds:60,station_work_ceiling_seconds:40});}
 return synchroniseFatConditioningClock({format,assignment:{work_rpe:7},stages:[stage],...(format.startsWith("for_time")||["descending_ladder","chipper","distance_intervals"].includes(format)?{time_cap_seconds:900}:{}),authoring:"vip_personal_coaching"});
}
const flMovements:Record<string,[string,string]>={"794547dc-42c2-4872-a0d5-c12793e9ff0f":["row","metres"],"e708bcd4-a7b7-4f73-9f46-4fa6f0ea266e":["ski","metres"],"1c15923c-d798-4a6b-b097-0a0192b46cbe":["assault","machine_calories"],"9a4ca1ed-ea36-4cd4-b1fc-3ef1595aa87f":["run","metres"],"ee6cc484-b3b1-45ec-b325-01311b985a32":["burpee","repetitions"],"e9074a06-4e2b-4cdf-a32c-9f1d3871f391":["box_jump","repetitions"],"8a369d80-6152-46f9-9b04-9dd2e6467006":["wall_ball","repetitions"],"7f723b0c-0073-4327-9053-5ca548ba78a0":["sled_push","metres"]};
export function addTypedMovement(doc:TrainingDocument,row:TrainingRow,exercise:LibraryExercise,stage=0):TrainingRow {
 const p=structuredClone(row.prescription_json || {});
 if(doc.profile?.program_type==="functional_longevity") {
  const binding=flMovements[exercise.id];if(!binding)throw new Error("This exercise is not supported by the existing Functional Longevity conditioning logger.");
  const movements=(p.movements || []) as Prescription[];
  if(movements.length>=(p.format==="continuous"?1:3)||movements.some(m=>m.exercise_id===exercise.id))throw new Error("This conditioning format requires distinct movements and supports up to three (one for continuous work).");
  movements.push({exercise_id:exercise.id,name:exercise.name,canonical_movement_key:binding[0],target:{unit:binding[1],...(p.format==="continuous"?{}:{value:binding[1]==="metres"?400:10})},...(binding[0]==="wall_ball"?{record_load_unit:"kg"}:{}),instructions:exercise.instructions || ""});p.movements=movements;
  // An edited movement list is manually authored; keep the scoring contract,
  // but don't claim a frozen instruction overlay for newly selected movements.
  delete p.instruction_contract;
 } else {
  const bound=manualExerciseRow(doc,exercise,row.week_number,row.session_number,row.block_order,"accessory",row.session_goal,1).prescription_json!;
  bound.block_type="conditioning";
  const stages=p.stages as Prescription[],s=stages[stage];const targets=(s.targets||[]) as Prescription[];
  targets.push({name:bound.exercise_name,unit:object(object(bound.prescription).target).unit,scope:object(object(bound.prescription).target).scope,value:object(object(bound.prescription).target).value,exercise:bound});s.targets=targets;
 }
 return {...row,prescription_json:doc.profile?.program_type==="fat_loss"?synchroniseFatConditioningClock(p):p};
}
