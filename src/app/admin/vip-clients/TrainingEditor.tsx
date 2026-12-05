"use client";

import { useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coachingRequest } from "@/lib/vipCoaching/client";
import { coachingStore } from "@/lib/vipCoaching/draftStore";
import { useCoachingState, useCoachingScroll } from "@/lib/vipCoaching/useCoachingState";
import { blockTypes, conditioningFormats, days, duplicateSession, duplicateWeek, editPrescription, emptyDraft, lockedSession, newDocument, prescriptionFields, sessionRows, validateDocument,
  type LibraryExercise, type Prescription, type TrainingDocument, type TrainingDraft, type TrainingRow, type TrainingSnapshot } from "@/lib/vipCoaching/training";
import { canEditDraft, prescriptionValue, typedKind, typedRowHint, synchroniseFatConditioningClock } from "@/lib/vipCoaching/typedPrescriptions";
import { manualExerciseRow, moveBlock, compactDocument, newTypedConditioning, addTypedMovement, fatBlockTypes, fatFormats, flFormats } from "@/lib/vipCoaching/manualPrescriptions";
import ProgrammingAssistant from "./ProgrammingAssistant";
import styles from "./TrainingEditor.module.css";

const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Unable to save your programme.";
const title = (value: string) => value.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
type Props = { client: SupabaseClient; owner: string; userId: string };

export default function TrainingEditor({ client, owner, userId }: Props) {
  const area = `training:${userId}`;
  const [draft, setDraft] = useCoachingState<TrainingDraft>(owner, area, emptyDraft());
  const [loading, setLoading] = useState(!draft.snapshot);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [picker, setPicker] = useState<{ block: number; type: string; movement?: string; stage?: number; replace?: string } | null>(null);
  const [blockType, setBlockType] = useState("strength");
  const [copyWeek, setCopyWeek] = useState(2);
  const [copySession, setCopySession] = useState(2);
  const request = useRef(0);
  const dirty = draft.revision !== draft.savedRevision;
  const document = draft.document;
  const profile = document?.profile;
  const enrollment = document?.enrollment;

  const scheduledDays = (() => {
    if (!enrollment?.start_date) return [];
    const start = new Date(enrollment.start_date + "T00:00:00Z");
    const offset = (start.getUTCDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) =>
      days[(offset + i) % 7]
    ).filter(day => enrollment.training_days.includes(day));
  })();

  const weekdayNames: Record<string, string> = {
    mon: "Monday", tue: "Tuesday", wed: "Wednesday",
    thu: "Thursday", fri: "Friday", sat: "Saturday",
    sun: "Sunday"
  };

  const sessionLabel = (session: number) =>
    weekdayNames[scheduledDays[session - 1]] ||
    `Session ${session}`;

  const readOnly = !canEditDraft(draft.snapshot);
  const specialised = !!profile && !["strength_conditioning", "bodybuilding"].includes(profile.program_type);
  // Local work is independent of the database release switch. Assignment is not.
  const assignmentReady = draft.snapshot?.editable === true && draft.snapshot?.publishing_protocol === 3;
  const assignmentReason = draft.snapshot?.publishing_protocol === 3 ? draft.snapshot.reason : "Install the incremental publishing migration before assigning a programme. Local drafts remain available.";
  const availableBlocks = profile?.program_type === "fat_loss" ? fatBlockTypes.filter(t=>t!=="conditioning") : blockTypes;
  const lock = draft.replacing ? undefined : lockedSession(draft.snapshot, draft.week, draft.session);
  const rows = document ? sessionRows(document, draft.week, draft.session) : [];
  const blocks = [...new Set(rows.map(r => r.block_order))];
  const metadataLocked = !draft.replacing && !!draft.snapshot?.locked.length;
  const storageWarning = coachingStore(owner, area, emptyDraft()).warning;
  useCoachingScroll(owner, `${area}:training`, !!draft.snapshot);

  useEffect(() => {
    const abort = new AbortController(); const revision = ++request.current;
    coachingRequest<{ programme: TrainingSnapshot }>(client, `/${userId}/training`, { signal: abort.signal })
      .then(({ programme }) => {
        if (abort.signal.aborted || revision !== request.current) return;
        setDraft(previous => previous.revision !== previous.savedRevision ? { ...previous, snapshot: previous.snapshot ? { ...previous.snapshot, editable: programme.editable, reason: programme.reason, draft_editable: programme.draft_editable, publishing_protocol: programme.publishing_protocol } : programme } : { ...previous, snapshot: programme, document: programme.profile ? programme : null });
      }).catch(error => { if (!abort.signal.aborted) setError(errorMessage(error)); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => { abort.abort(); };
  }, [client, userId, setDraft]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function change(update: (value: TrainingDocument) => TrainingDocument) {
    if (readOnly || saving) return;
    setError(""); setNotice("");
    setDraft(previous => previous.document ? { ...previous, document: update(structuredClone(previous.document)), revision: previous.revision + 1 } : previous);
  }
  function updateRow(row: TrainingRow, update: (row: TrainingRow) => TrainingRow) {
    const apply=(r:TrainingRow)=>{if(r.id!==row.id)return r;const next=update(r);return typedKind(next)==="fat_loss_v2"&&next.block_type==="conditioning"?{...next,prescription_json:synchroniseFatConditioningClock(next.prescription_json!)}:next;};
    change(value => ({ ...value, exercises: value.exercises.map(apply), conditioning: value.conditioning.map(apply) }));
  }
  function updateSessionName(name: string) {
    change(value => {
      for (const key of ["exercises", "conditioning"] as const) value[key] = value[key].map(r => r.week_number === draft.week && r.session_number === draft.session ? { ...r, session_goal: name, session_name: name } : r);
      return value;
    });
  }
  function create() {
    if (!draft.snapshot || readOnly) return;
    if ((dirty || draft.snapshot.profile) && !window.confirm("Create a new programme? This replaces your local draft. Saving will archive the current programme and retain its workout history.")) return;
    setDraft(previous => ({ ...previous, document: newDocument(), replacing: !!previous.snapshot?.profile, revision: previous.revision + 1, week: 1, session: 1 }));
    setError(""); setNotice("");
  }
  async function reload() {
    if (dirty && !window.confirm("Discard this local draft and load the current saved programme?")) return;
    setLoading(true); setError("");
    const revision = ++request.current;
    try {
      const { programme } = await coachingRequest<{ programme: TrainingSnapshot }>(client, `/${userId}/training`);
      if (revision === request.current) setDraft({ ...emptyDraft(), snapshot: programme, document: programme.profile ? programme : null });
    } catch (error) { setError(errorMessage(error)); }
    finally { setLoading(false); }
  }
  async function save() {
    if (!document || !draft.snapshot || saving || !assignmentReady) return;
    const validation = validateDocument(document);
    if (validation) { setError(validation); return; }
    const sent = draft;
    setSaving(true); setError(""); setNotice("");
    try {
      const { programme } = await coachingRequest<{ programme: TrainingSnapshot }>(client, `/${userId}/training`, { method: "PUT", body: JSON.stringify({ version: sent.snapshot!.version, replace: sent.replacing, document: compactDocument(sent.document!) }) });
      // An asynchronous save never overwrites a newer local revision.
      setDraft(previous => ({ ...previous, snapshot: programme, replacing: false, savedRevision: sent.revision,
        document: previous.revision === sent.revision ? programme : previous.document }));
      setNotice("Saved. The programme is available through the existing mobile workout screens.");
    } catch (error) { setError(errorMessage(error)); }
    finally { setSaving(false); }
  }
  function addExercise(exercise: LibraryExercise) {
    if (!picker || !document) return;
    try {
    if (picker.movement) {
      const row = document!.conditioning.find(r => r.id === picker.movement)!;
      if (typedKind(row)) {
        const updated=addTypedMovement(document,row,exercise,picker.stage);
        updateRow(row,()=>updated);setPicker(null);return;
      }
      const prescription = { ...row.prescription_json };
      const structure = (prescription.structure || {}) as Prescription;
      const movements = Array.isArray(structure.movements) ? structure.movements : [];
      prescription.structure = { ...structure, movements: [...movements, { type: "exercise", reps: 10, exercise_options: [exercise.display_name || exercise.name], exercise_id: exercise.id }] };
      updateRow(row, r => conditioningChange(r, prescription));
    } else {
      if (["calories", "pace", "heart_rate"].includes(exercise.load_prescription_type || "")) {
        setError("Use a conditioning block for calorie, pace or heart-rate prescriptions; the ordinary set logger does not support these targets."); return;
      }
      const old = picker.replace ? document.exercises.find(r=>r.id===picker.replace) : undefined;
      const next = manualExerciseRow(document,exercise,draft.week,draft.session,picker.block,picker.type,rows[0]?.session_goal || `Session ${draft.session}`,old?.exercise_order || rows.filter(r=>r.block_order===picker.block&&r.exercise_id).length+1);
      next.block_name=old?.block_name || rows.find(r=>r.block_order===picker.block)?.block_name || next.block_name;
      change(value=>{if(old)value.exercises=value.exercises.map(r=>r.id===old.id?next:r);else value.exercises.push(next);return value;});
    }
    setPicker(null);
    } catch(error) {setError(errorMessage(error));}
  }
  function addConditioning() {
    change(value => { value.conditioning.push({ id: crypto.randomUUID(), phase_name: value.exercises.find(r=>r.week_number===draft.week)?.phase_name || "VIP coaching", week_number: draft.week, session_number: draft.session,
      session_goal: rows[0]?.session_goal || `Session ${draft.session}`, block_order: Math.max(0, ...blocks) + 1, block_type: "conditioning", block_name: "Conditioning",
      piece_name: "Conditioning", format_type: specialised ? profile?.program_type === "fat_loss" ? "amrap_2" : "amrap" : "rounds",
      program_type: profile?.program_type, load_prescription_type: "conditioning_piece", conditioning_piece_template_id: null,
      prescription_json: specialised ? newTypedConditioning(profile!.program_type,profile!.program_type === "fat_loss" ? "amrap_2" : "amrap") : { structure: { rounds: 3, movements: [] }, target_rpe: 7, prescription_line: "Rounds", _vip_coach_instructions: "" } }); return value; });
  }
  function remove(row: TrainingRow) {
    change(value => {
      value.conditioning = value.conditioning.filter(r => r.id !== row.id);
      value.exercises = value.exercises.filter(r => r.id !== row.id && !(!row.exercise_id && r.block_type === "conditioning" && r.week_number === row.week_number && r.session_number === row.session_number && r.block_order === row.block_order));
      let order = 0;
      value.exercises = value.exercises.map(r => r.week_number === row.week_number && r.session_number === row.session_number && r.block_order === row.block_order ? { ...r, exercise_order: ++order } : r);
      return value;
    });
  }
  function move(row: TrainingRow, direction: number) {
    const siblings = rows.filter(r => r.block_order === row.block_order && r.exercise_id);
    const other = siblings[siblings.findIndex(r => r.id === row.id) + direction];
    if (!other) return;
    change(value => { value.exercises = value.exercises.map(r => r.id === row.id ? { ...r, exercise_order: other.exercise_order } : r.id === other.id ? { ...r, exercise_order: row.exercise_order } : r); return value; });
  }
  function duplicate(kind: "session" | "week") {
    if (!document || !profile) return;
    if (copyWeek < 1 || copyWeek > profile.total_weeks || copySession < 1 || copySession > profile.days_per_week) { setError("Choose an existing destination week and session."); return; }
    const targets = kind === "week" ? Array.from({ length: profile.days_per_week }, (_,i) => i+1) : [copySession];
    if (!draft.replacing && targets.some(s => lockedSession(draft.snapshot, copyWeek, s))) { setError("The destination includes a recorded workout and cannot be replaced."); return; }
    if (copyWeek === draft.week && (kind === "week" || copySession === draft.session)) { setError("Choose a different destination."); return; }
    if (targets.some(s => sessionRows(document, copyWeek, s).length) && !window.confirm("Replace the destination’s unstarted sessions with this copy?")) return;
    change(value => kind === "week" ? duplicateWeek(value, draft.week, copyWeek) : duplicateSession(value, draft.week, draft.session, copyWeek, copySession));
    setNotice(`Copied ${kind} to week ${copyWeek}${kind === "session" ? `, session ${copySession}` : ""}. Save to publish your changes.`);
  }
  function resize(key: "total_weeks" | "days_per_week", count: number) {
    if (!profile || !document || !Number.isInteger(count) || count < 1 || count > (key === "total_weeks" ? 52 : 7)) return;
    const field = key === "total_weeks" ? "week_number" : "session_number";
    if (!draft.replacing && draft.snapshot?.locked.some(r => r[field] > count)) { setError("Recorded workouts must remain within the programme schedule."); return; }
    if ([...document.exercises,...document.conditioning].some(r => r[field] > count) && !window.confirm("Remove the unstarted sessions outside this new programme size?")) return;
    change(value => { value.profile![key] = count;
      for (const k of ["exercises", "conditioning"] as const) value[k] = value[k].filter(r => r[field] <= count);
      if (key === "days_per_week") value.enrollment!.training_days = days.filter(d => value.enrollment!.training_days.includes(d)).slice(0,count);
      return value; });
    setDraft(previous => ({ ...previous, week: key === "total_weeks" ? Math.min(count, previous.week) : previous.week, session: key === "days_per_week" ? Math.min(count, previous.session) : previous.session }));
  }

  function fillEmptyWeeks() {
    if (!document || !profile) return;
    const targets = Array.from({ length: profile.total_weeks }, (_, i) => i+1).filter(w => w > draft.week &&
      ![...document.exercises,...document.conditioning].some(r => r.week_number === w) &&
      (draft.replacing || !draft.snapshot?.locked.some(r => r.week_number === w)));
    if (!targets.length) { setNotice("There are no empty later weeks to fill."); return; }
    change(value => targets.reduce((copy,w) => duplicateWeek(copy,draft.week,w),value));
    setNotice(`Copied this week into ${targets.length} empty later ${targets.length === 1 ? "week" : "weeks"}.`);
  }

  return <section className={styles.editor} aria-label="Training programme editor">
    <header className={styles.topbar}><div><h2>Training Programme</h2><span role="status">{saving ? "Saving…" : dirty ? "Unsaved changes · kept in this tab" : draft.snapshot ? "Saved programme" : "Loading programme…"}</span></div>
      <div className={styles.actions}><button disabled={loading || saving} onClick={reload}>Reload saved</button><button disabled={!draft.snapshot || readOnly || saving} onClick={create}>New programme</button><button className={styles.primary} disabled={!dirty || saving || !assignmentReady || !document || loading} onClick={save}>Save programme</button></div></header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {storageWarning && <p role="alert">{storageWarning}</p>}
    {!assignmentReady && draft.snapshot && <p className={styles.notice}>{assignmentReason} {canEditDraft(draft.snapshot) && "You can create, edit and inspect a local draft now."}</p>}
    {loading && !document && <p role="status">Loading the client’s active programme…</p>}
    {!loading && !document && draft.snapshot && <div className={styles.empty}><h3>No active training programme</h3><p>Create the first programme, choose training days, and add sessions from the existing exercise library.</p><button onClick={create} disabled={readOnly}>Create training programme</button></div>}
    {document && profile && enrollment && <>
      <fieldset disabled={readOnly || saving} className={styles.settings}><legend>Programme settings</legend>
        <label>Programme name<input value={enrollment.program_name} maxLength={120} onChange={e => change(v => { v.enrollment!.program_name = e.target.value; return v; })} /></label>
        <label>Start date<input disabled={metadataLocked} type="date" value={enrollment.start_date} onChange={e => change(v => { v.enrollment!.start_date = e.target.value; return v; })} /></label>
        <label>Duration (weeks)<input type="number" min={1} max={52} value={profile.total_weeks} onChange={e => resize("total_weeks", Number(e.target.value))} /></label>
        <label>Sessions per week<input disabled={metadataLocked} type="number" min={1} max={7} value={profile.days_per_week} onChange={e => resize("days_per_week", Number(e.target.value))} /></label>
        <label>Programme style<select disabled={!draft.replacing && !!draft.snapshot?.profile || !!document.exercises.length || !!document.conditioning.length} value={profile.program_type} onChange={e => change(v => { v.profile!.program_type = e.target.value; return v; })}><option value="strength_conditioning">Strength & conditioning</option><option value="bodybuilding">Bodybuilding</option><option value="functional_longevity">Functional Longevity V4</option><option value="fat_loss">Fat Loss V2</option></select></label>
        <div className={styles.days} role="group" aria-label="Training days">{days.map(day => <label key={day}><input disabled={metadataLocked} type="checkbox" checked={enrollment.training_days.includes(day)} onChange={e => change(v => { const selected = days.filter(d => d === day ? e.target.checked : v.enrollment!.training_days.includes(d));
          if (!selected.length) return v;
          const count = selected.length;
          if ([...v.exercises, ...v.conditioning].some(r => r.session_number > count)) {
            window.alert("Move or remove the affected sessions before reducing training frequency.");
            return v;
          }
          v.enrollment!.training_days = selected;
          v.profile!.days_per_week = count;
          return v; })} />{title(day)}</label>)}</div>
      </fieldset>
      {metadataLocked && <p className={styles.hint}>The start date and weekly schedule are retained after workout activity. Unstarted sessions remain editable.</p>}
      {specialised && <p className={styles.hint}>Publishing creates a new programme revision and retains earlier prescriptions and results. Exercise logging conventions and recorded sessions stay protected.</p>}
      <p className={styles.hint}>The current app supports exercise and conditioning instructions. It has no general programme or session instruction field. Load suggestions and readiness adjustments remain active.</p>
      <div className={styles.navigation}>
        <label>Training week<select value={draft.week} onChange={e => { setPicker(null); setDraft(v => ({ ...v, week: Number(e.target.value) })); }}>{Array.from({length:profile.total_weeks},(_,i) => <option key={i} value={i+1}>Week {i+1}</option>)}</select></label>
        <nav aria-label="Training sessions">{Array.from({length:profile.days_per_week},(_,i) => <button key={i} aria-current={draft.session === i+1 ? "step" : undefined} onClick={() => { setPicker(null); setDraft(v => ({ ...v, session:i+1 })); }}>{sessionLabel(i+1)}{!draft.replacing && lockedSession(draft.snapshot,draft.week,i+1) ? " · Locked" : ""}</button>)}</nav>
      </div>
      <ProgrammingAssistant key={`${owner}:${userId}:${draft.week}:${draft.session}`} client={client} owner={owner} userId={userId} draft={draft} busy={saving || loading} day={sessionLabel(draft.session)} renderPicker={(onSelect,onClose) => <ExercisePicker client={client} userId={userId} programType={profile.program_type} onSelect={onSelect} onClose={onClose} />} />
      {lock && <p className={styles.notice}>{lock}. This session is read-only.</p>}
      <fieldset disabled={readOnly || saving || !!lock} className={styles.session}>
        <legend>Week {draft.week} · {sessionLabel(draft.session)}</legend>
        <label>Session name<input maxLength={200} value={rows[0]?.session_goal || `Session ${draft.session}`} disabled={!rows.length} onChange={e => updateSessionName(e.target.value)} /></label>
        {!rows.length && <p className={styles.empty}>Add your first exercise, then name this session.</p>}
        {blocks.map(block => {
          const items = rows.filter(r => r.block_order === block); const first = items[0];
          return <section className={styles.block} key={block} aria-label={first.block_name}>
            <div className={styles.blockHeading}><div className={styles.actions}><button aria-label={`Move block ${block} up`} disabled={blocks.indexOf(block)===0} onClick={()=>change(v=>moveBlock(v,draft.week,draft.session,block,blocks[blocks.indexOf(block)-1]))}>↑ Block</button><button aria-label={`Move block ${block} down`} disabled={blocks.indexOf(block)===blocks.length-1} onClick={()=>change(v=>moveBlock(v,draft.week,draft.session,block,blocks[blocks.indexOf(block)+1]))}>↓ Block</button></div><label>Block name<input value={first.block_name} maxLength={120} onChange={e => change(v => { for (const key of ["exercises","conditioning"] as const) v[key] = v[key].map(r => r.week_number === draft.week && r.session_number === draft.session && r.block_order === block ? {...r,block_name:e.target.value} : r); return v; })}/></label>
              {first.block_type !== "conditioning" && <label>Block type<select disabled={specialised && first.block_type === "warmup"} value={first.block_type} onChange={e => change(v => { v.exercises = v.exercises.map(r => r.week_number === draft.week && r.session_number === draft.session && r.block_order === block ? {...r,block_type:e.target.value} : r); return v; })}>{[...new Set([...availableBlocks.filter(t=>!specialised||t!=="warmup"),first.block_type])].map(t => <option key={t} value={t}>{title(t)}</option>)}</select></label>}
            </div>
            {items.map((row,index) => row.exercise_id ? <article className={styles.exercise} key={row.id}>
              <div className={styles.exerciseHeading}><h3>{index+1}. {row.library?.display_name || row.exercise_name}</h3><div className={styles.actions}>
                <button aria-label={`Move ${row.exercise_name} up`} disabled={index === 0} onClick={() => move(row,-1)}>↑</button><button aria-label={`Move ${row.exercise_name} down`} disabled={index === items.length-1} onClick={() => move(row,1)}>↓</button><button onClick={()=>setPicker({block:row.block_order,type:row.block_type,replace:row.id})}>Replace exercise</button><button onClick={() => remove(row)}>Remove exercise</button>
              </div></div>
              {(row.library?.instructions || safeVideo(row.library?.video_url)) && <details><summary>Exercise instructions & demonstration</summary>{row.library?.instructions && <p>{row.library.instructions}</p>}{safeVideo(row.library?.video_url) && <a href={row.library!.video_url!} target="_blank" rel="noopener noreferrer">Watch demonstration ↗</a>}</details>}
              <PrescriptionFields row={row} onChange={update => updateRow(row,update)} />
            </article> : typedKind(row) ? <TypedConditioningFields key={row.id} row={row} onChange={update=>updateRow(row,update)} onRemove={()=>remove(row)} onAddMovement={stage=>setPicker({block,type:"conditioning",movement:row.id,stage})} /> : <ConditioningFields key={row.id} row={row} onChange={update => updateRow(row,update)} onRemove={() => remove(row)} onAddMovement={() => setPicker({ block, type:"conditioning", movement:row.id })} />)}
            {first.block_type !== "conditioning" && <button onClick={() => setPicker({block,type:first.block_type})}>Add exercise to block</button>}
          </section>;
        })}
        {<div className={styles.actions}><label>New block<select value={blockType} onChange={e => setBlockType(e.target.value)}>{availableBlocks.map(type => <option key={type} value={type}>{title(type)}</option>)}</select></label><button onClick={() => setPicker({block:Math.max(0,...blocks)+1,type:blockType})}>Add exercise block</button><button onClick={addConditioning}>Add conditioning</button></div>}
        {picker && <ExercisePicker key={`${draft.week}:${draft.session}:${picker.block}:${picker.movement || ""}`} client={client} userId={userId} programType={profile.program_type} onSelect={addExercise} onClose={() => setPicker(null)} />}
      </fieldset>
      <fieldset className={styles.copy} disabled={readOnly || saving}><legend>Reuse programming</legend>
        <label>Destination week<input type="number" min={1} max={profile.total_weeks} value={copyWeek} onChange={e => setCopyWeek(Number(e.target.value))} /></label>
        <label>Destination session<input type="number" min={1} max={profile.days_per_week} value={copySession} onChange={e => setCopySession(Number(e.target.value))} /></label>
        <button onClick={() => duplicate("session")}>Copy this session</button><button onClick={() => duplicate("week")}>Copy this week</button><button onClick={fillEmptyWeeks}>Fill empty later weeks</button>
      </fieldset>
    </>}
  </section>;
}

function PrescriptionFields({ row, onChange }: { row: TrainingRow; onChange: (update: (row: TrainingRow) => TrainingRow) => void }) {
  const hint = typedRowHint(row);
  return <>{hint && <p className={styles.hint}>{hint}</p>}<div className={styles.fields}>{prescriptionFields(row).map(field => {
    const value = prescriptionValue(row,field.key);
    const change = (text: string) => onChange(r => editPrescription(r,field.key,text === "" ? "" : field.text || field.options ? text : Number(text)));
    return <label key={field.key}>{field.label}{field.options ? <select value={String(value)} onChange={e=>change(e.target.value)}>{field.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select> : field.text
      ? <textarea rows={3} maxLength={4000} value={String(value)} readOnly={field.readOnly} onChange={e => change(e.target.value)} />
      : <input type="number" min={field.min ?? 0} max={field.max} step={field.step ?? (field.key === "rpe" ? .5 : 1)} value={String(value)} readOnly={field.readOnly} onChange={e => change(e.target.value)} />}</label>;
  })}</div></>;
}

function TypedConditioningFields({row,onChange,onRemove,onAddMovement}:{row:TrainingRow;onChange:(update:(row:TrainingRow)=>TrainingRow)=>void;onRemove:()=>void;onAddMovement:(stage:number)=>void}) {
 const p=row.prescription_json || {},fl=typedKind(row)==="functional_longevity";
 const stages=(fl?[{targets:p.movements}]:p.stages || []) as Prescription[];
 function editMovements(index:number,from:number,to:number|null) {
  onChange(r=>{const rx=structuredClone(r.prescription_json!);const container=fl?rx:(rx.stages as Prescription[])[index],key=fl?"movements":"targets",list=container[key] as Prescription[];
   if(to===null)list.splice(from,1);else [list[from],list[to]]=[list[to],list[from]];
   if(fl)delete rx.instruction_contract;
   return {...r,prescription_json:rx};});
 }
 return <article className={styles.exercise}><label>Conditioning format<select value={String(p.format)} onChange={e=>{if(!window.confirm("Change this format and replace its local conditioning prescription?"))return;onChange(r=>({...r,format_type:e.target.value,prescription_json:newTypedConditioning(fl?"functional_longevity":"fat_loss",e.target.value,String(p.difficulty || "intermediate"))}));}}>{(fl?flFormats:fatFormats).map(f=><option key={f} value={f}>{title(f)}</option>)}</select></label>
  <PrescriptionFields row={row} onChange={onChange}/>
  {stages.map((stage,i)=><div key={i} className={styles.block}><strong>{fl?"Movements":`Stage ${i+1} · ${title(String(stage.kind))}`}</strong>
   {((stage.targets || []) as Prescription[]).map((m,j)=><div className={styles.movement} key={j}><span>{String(m.name)}</span><button disabled={j===0} onClick={()=>editMovements(i,j,j-1)}>Move movement up</button><button onClick={()=>editMovements(i,j,null)}>Remove movement</button></div>)}
   <button onClick={()=>onAddMovement(i)}>Add movement from library</button>
   {!fl&&<button disabled={stages.length===1} onClick={()=>onChange(r=>({...r,prescription_json:{...r.prescription_json,stages:stages.filter((_,n)=>n!==i)}}))}>Remove stage</button>}
  </div>)}
  {!fl&&<div className={styles.actions}><button onClick={()=>onChange(r=>({...r,prescription_json:{...r.prescription_json,stages:[...stages,structuredClone(stages.at(-1)!)]}}))}>Duplicate last stage</button><button onClick={()=>onChange(r=>({...r,prescription_json:{...r.prescription_json,stages:[...stages,{kind:"recovery",duration_seconds:60,targets:[]}]}}))}>Add recovery stage</button></div>}
  <button onClick={onRemove}>Remove conditioning</button>
 </article>;
}

function safeVideo(url: string | null | undefined) { return !!url && /^https:\/\//i.test(url); }

function ExercisePicker({ client, userId, programType, onSelect, onClose }: { client: SupabaseClient; userId: string; programType: string; onSelect: (exercise: LibraryExercise) => void; onClose: () => void }) {
  const [query,setQuery] = useState(""); const [result,setResult] = useState<{query:string;items?:LibraryExercise[];error?:string}>();
  useEffect(() => {
    if (query.trim().length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(() => { coachingRequest<{items:LibraryExercise[]}>(client,`/${userId}/exercises?q=${encodeURIComponent(query.trim())}&program_type=${encodeURIComponent(programType)}`,{signal:abort.signal})
      .then(data => { if (!abort.signal.aborted) setResult({query,items:data.items}); }).catch(error => { if (!abort.signal.aborted) setResult({query,error:errorMessage(error)}); }); },200);
    return () => { clearTimeout(timer); abort.abort(); };
  },[client,userId,query,programType]);
  const current = result?.query === query ? result : undefined;
  return <div className={styles.picker}><div className={styles.blockHeading}><label>Search exercise library<input autoFocus type="search" value={query} maxLength={100} onChange={e => setQuery(e.target.value)} placeholder="Exercise name" /></label><button onClick={onClose}>Close search</button></div>
    {query.trim().length >= 2 && !current && <p role="status">Searching exercises…</p>}{current?.error && <p role="alert">{current.error}</p>}
    {current?.items?.length === 0 && <p>No matching exercises.</p>}<ul>{current?.items?.map(exercise => <li key={exercise.id}><div><strong>{exercise.display_name || exercise.name}</strong><small>{title(exercise.load_prescription_type || "repetitions")}</small></div><button onClick={() => onSelect(exercise)}>Add {exercise.display_name || exercise.name}</button></li>)}</ul>
  </div>;
}

function conditioningChange(row: TrainingRow, prescription: Prescription): TrainingRow {
  const instructions = String(prescription._vip_coach_instructions ?? prescription.prescription_line ?? "");
  const timing = ["intervals","emom"].includes(row.format_type || "") ? [prescription.work_seconds ? `${prescription.work_seconds}s work` : "", prescription.rest_seconds ? `${prescription.rest_seconds}s rest` : ""].filter(Boolean).join(" / ") : "";
  return { ...row, conditioning_piece_template_id:null, resolved:undefined, prescription_json:{ ...prescription, _vip_coach_instructions:instructions, prescription_line:[title(row.format_type || "steady"),timing,instructions].filter(Boolean).join(" · ") } };
}
function ConditioningFields({ row, onChange, onRemove, onAddMovement }: { row:TrainingRow; onChange:(update:(row:TrainingRow)=>TrainingRow)=>void; onRemove:()=>void; onAddMovement:()=>void }) {
  const raw = (row.conditioning_piece_template_id ? row.resolved as Prescription : row.prescription_json) || {}; const structure = (raw.structure || {}) as Prescription;
  const movements = (Array.isArray(structure.movements) ? structure.movements : []) as Prescription[];
  function update(patch: Prescription, newStructure = structure) {
    const next = { ...raw,...patch,structure:newStructure };
    onChange(r => conditioningChange(r,next));
  }
  return <div className={styles.exercise}><div className={styles.fields}>
    <label>Conditioning name<input value={row.piece_name || ""} maxLength={120} onChange={e => onChange(r => ({...r,piece_name:e.target.value}))}/></label>
    <label>Format<select aria-label="Conditioning format" value={row.format_type || "steady"} onChange={e => onChange(r => {
      const nextStructure = {...structure}; if (!["rounds","intervals","emom"].includes(e.target.value)) delete nextStructure.rounds;
      return conditioningChange({...r,format_type:e.target.value},{...raw,structure:nextStructure});
    })}>{[...new Set([...conditioningFormats,row.format_type || "steady"])].map(f => <option key={f} value={f}>{title(f)}</option>)}</select></label>
    {(["rounds","intervals","emom"].includes(row.format_type || "")) && <label>Rounds / intervals<input type="number" min={1} max={100} value={String(structure.rounds ?? "")} onChange={e => update({}, {...structure,rounds:Number(e.target.value)})}/></label>}
    <label>Duration / cap (minutes)<input type="number" min={1} max={300} value={String(raw.duration_minutes ?? "")} onChange={e => update({duration_minutes:Number(e.target.value)})}/></label>
    <label>Target RPE<input type="number" min={1} max={10} step={.5} value={String(raw.target_rpe ?? "")} onChange={e => update({target_rpe:Number(e.target.value)})}/></label>
    {["intervals","emom"].includes(row.format_type || "") && <><label>Work (seconds)<input type="number" min={1} max={3600} value={String(raw.work_seconds ?? "")} onChange={e => update({work_seconds:Number(e.target.value)})}/></label><label>Recovery (seconds)<input type="number" min={0} max={3600} value={String(raw.rest_seconds ?? "")} onChange={e => update({rest_seconds:Number(e.target.value)})}/></label></>}
  </div>
    <label>Conditioning instructions<textarea rows={3} maxLength={2000} value={String(raw._vip_coach_instructions ?? raw.prescription_line ?? "")} onChange={e => update({_vip_coach_instructions:e.target.value})} placeholder="Include pacing and how to complete the piece." /></label>
    <p className={styles.hint}>Use instructions for work/rest intervals and pacing. The app uses its existing conditioning result logger.</p>
    {movements.map((movement,index) => {
      const calories = movement.type === "calories";
      const options = calories ? movement.modality_options : movement.exercise_options;
      const name = String((Array.isArray(options) ? options[0] : null) || "Exercise");
      function changeMovement(patch:Prescription) { update({}, {...structure,movements:movements.map((m,i) => i === index ? {...m,...patch} : m)}); }
      return <div className={styles.movement} key={index}><strong>{name}</strong><label>Target<select value={calories ? "calories" : "exercise"} onChange={e => changeMovement(e.target.value === "calories" ? {type:"calories",amount:10,modality_options:[name]} : {type:"exercise",reps:10,exercise_options:[name]})}><option value="exercise">Repetitions / distance / time</option><option value="calories">Calories</option></select></label><label>{calories ? "Calories" : "Target (e.g. 10 reps, 200 m, 30 sec)"}<input value={String(calories ? movement.amount ?? "" : movement.reps ?? "")} maxLength={80} onChange={e => changeMovement(calories ? {amount:e.target.value} : {reps:e.target.value})}/></label><button onClick={() => update({}, {...structure,movements:movements.filter((_,i) => i !== index)})}>Remove movement</button></div>;
    })}
    <div className={styles.actions}><button onClick={onAddMovement}>Add movement from library</button><button onClick={onRemove}>Remove conditioning</button></div>
  </div>;
}
