"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { coachingRequest } from "@/lib/vipCoaching/client";
import { coachingStore } from "@/lib/vipCoaching/draftStore";
import { emptyDraft, sessionRows, type LibraryExercise, type TrainingDraft, type TrainingRow, type TrainingSnapshot } from "@/lib/vipCoaching/training";
import { compactDocument } from "@/lib/vipCoaching/manualPrescriptions";
import { applyProgrammingPreview, assistantAvailability, assertFreshActivity, buildProgrammingPreview, previewBase, previewIsCurrent, type PreviewBase, type ProgrammingPreview } from "@/lib/vipCoaching/programming";
import styles from "./TrainingEditor.module.css";

type Props = { client: SupabaseClient; owner: string; userId: string; draft: TrainingDraft; busy: boolean; day: string;
  renderPicker: (onSelect: (exercise: LibraryExercise) => void, onClose: () => void) => React.ReactNode };
const message = (e: unknown) => e instanceof Error ? e.message : "Unable to generate a preview. Your draft is kept.";
export default function ProgrammingAssistant({ client, owner, userId, draft, busy, day, renderPicker }: Props) {
  const [instructions, setInstructions] = useState("");
  const [working, setWorking] = useState<"generate" | "apply" | null>(null);
  const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const [proposal, setProposal] = useState<{ preview: ProgrammingPreview; base: PreviewBase; instructions: string } | null>(null);
  const [approveDefaults, setApproveDefaults] = useState(false); const [approveMissing, setApproveMissing] = useState(false);
  const [resolving, setResolving] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const store = coachingStore(owner, `training:${userId}`, emptyDraft());
  const unavailable = assistantAvailability(draft);
  const stale = !!proposal && !previewIsCurrent(draft, userId, proposal.base);
  useEffect(() => () => { request.current?.abort(); }, []);
  const review = useMemo(() => {
    if (!proposal || !draft.document) return null;
    try { return { result: buildProgrammingPreview(draft.document, proposal.base.week, proposal.base.session, proposal.preview, proposal.instructions), error: "" }; }
    catch (error) { return { result: null, error: message(error) }; }
  }, [proposal, draft.document]);
  function discard() { request.current?.abort(); request.current = null; setWorking(null); setProposal(null); setResolving(null); setError(""); setNotice(""); setApproveDefaults(false); setApproveMissing(false); }
  async function generate() {
    if (request.current || working || busy || unavailable || !instructions.trim()) return;
    const current = store.get(), base = previewBase(current, userId), abort = new AbortController();
    request.current = abort; setWorking("generate"); setError(""); setNotice(""); setProposal(null); setApproveDefaults(false); setApproveMissing(false);
    try {
      const compact = compactDocument(current.document!);
      // Resolved conditioning is needed for an existing template, but the provider only receives its projected targets.
      const rows = sessionRows(current.document!, base.week, base.session).map(r => ({ ...sessionRows(compact, base.week, base.session).find(c => c.id === r.id)!, ...(r.conditioning_piece_template_id ? { resolved: r.resolved } : {}) }));
      const { preview } = await coachingRequest<{ preview: ProgrammingPreview }>(client, `/${userId}/training/assistant`, { method: "POST", signal: abort.signal, body: JSON.stringify({ instructions, version: base.version, replacing: base.replacing, programType: current.document!.profile!.program_type, week: base.week, session: base.session, rows }) });
      if (abort.signal.aborted) return;
      if (!previewIsCurrent(store.get(), userId, base)) throw new Error("The draft changed during AI generation. Your edits are kept. Generate a new preview.");
      // Validate provider data before rendering any review controls.
      buildProgrammingPreview(current.document!, base.week, base.session, preview, instructions);
      setProposal({ preview, base, instructions });
    } catch (error) { if (!abort.signal.aborted) setError(message(error)); }
    finally { if (!abort.signal.aborted) { setWorking(null); request.current = null; } }
  }
  async function apply() {
    if (request.current || !proposal || working || busy || unavailable || stale) return;
    const abort = new AbortController(); request.current = abort; setWorking("apply"); setError("");
    try {
      // Read-only recheck: a client may have opened or completed the workout since generation.
      const { programme } = await coachingRequest<{ programme: TrainingSnapshot }>(client, `/${userId}/training`, { signal: abort.signal });
      if (abort.signal.aborted) return;
      store.set(current => {
        assertFreshActivity(current, programme);
        return applyProgrammingPreview(current, userId, proposal.base, proposal.preview, proposal.instructions, approveDefaults, approveMissing);
      });
      setProposal(null); setNotice("Applied to this local draft. Review the programme, then use Save programme to publish.");
    } catch (error) { if (!abort.signal.aborted) setError(message(error)); }
    finally { if (!abort.signal.aborted) { setWorking(null); request.current = null; } }
  }
  function resolve(name: string, id: string, exercise?: LibraryExercise) {
    setApproveDefaults(false); setApproveMissing(false);
    setProposal(p => p ? { ...p, preview: { ...p.preview, matches: p.preview.matches.map(m => m.name === name ? { ...m, selectedId: id || null, candidates: exercise && !m.candidates.some(c => c.id === exercise.id) ? [...m.candidates, exercise] : m.candidates } : m) } } : p);
  }
  const result = review?.result;
  return <details className={styles.assistant}>
    <summary>AI Programming Assistant <span>· Week {draft.week} · {day}</span></summary>
    <div className={styles.assistantBody}>
      <p>Propose changes to this client’s programme: <strong>Week {draft.week} · {day} (session {draft.session})</strong>. Applying updates your draft. Save programme publishes it.</p>
      {unavailable && <p className={styles.notice}>{unavailable}</p>}
      <label>Coaching instructions<textarea rows={6} maxLength={12000} disabled={!!working || busy || !!unavailable} value={instructions} onChange={e => { setInstructions(e.target.value); setProposal(null); setNotice(""); }} placeholder="For this session: add barbell back squat, 4 sets of 6 reps, RPE 8, 120 seconds rest. Or: change the existing squat to 3 sets of 8 and keep the rest of the session." /></label>
      <p className={styles.hint}>Include only workout instructions. Instructions and this session’s exercise prescriptions are sent to OpenAI; client account details and workout history are excluded. Specify equipment, units and per-side targets. Missing values remain blank.</p>
      <div className={styles.actions}><button disabled={!!working || busy || !!unavailable || !instructions.trim()} onClick={generate}>Generate preview</button>{(working || proposal) && <button onClick={discard}>{working ? "Cancel and discard preview" : "Discard preview"}</button>}</div>
      {working && <p role="status">{working === "generate" ? "Interpreting instructions and matching the exercise library… You can continue editing; any draft change will invalidate this request." : "Checking workout protection before applying…"}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}{notice && <p role="status" className={styles.notice}>{notice}</p>}
      {proposal && <section aria-label="Proposed workout changes" className={styles.assistantBody}>
        <h3>Preview · Week {proposal.base.week} · {day}</h3><p>{proposal.preview.plan.summary}</p>
        {stale && <p role="alert" className={styles.error}>This preview is stale because the draft changed. Generate a new preview; your current edits are kept.</p>}
        {review?.error && <p role="alert" className={styles.error}>{review.error}</p>}
        {!stale && <>
          {proposal.preview.matches.map(match => {
            const controls = <div className={styles.match}><label>{match.name} · {match.status === "exact" ? "Exact library match" : match.status === "unmatched" ? "No matching exercise — choose from library" : "Ambiguous exercise — choose from library"}
              <select disabled={!!working || busy} value={match.selectedId || ""} onChange={e => resolve(match.name, e.target.value)}><option value="">Choose a library exercise</option>{match.candidates.map(e => <option key={e.id} value={e.id}>{e.display_name || e.name} · {e.load_prescription_type || "repetitions"} · {e.id.slice(0, 8)}</option>)}</select></label><button disabled={!!working || busy} onClick={() => setResolving(match.name)}>Search library for {match.name}</button></div>;
            const selected = match.candidates.find(e => e.id === match.selectedId);
            return result?.newSession && match.status === "exact" && selected ? <details key={match.name} className={styles.matchedExercise}><summary>{match.name} → {selected.name} · Library match</summary>{controls}</details> : <div key={match.name}>{controls}</div>;
          })}
          {resolving && renderPicker(exercise => { resolve(resolving, exercise.id, exercise); setResolving(null); }, () => setResolving(null))}
          {proposal.preview.plan.session_name && <p>Session name: {proposal.preview.plan.session_name}</p>}
          {result?.newSession ? <section aria-label="Workout preview" className={styles.compactWorkout}>{sessionRows(result.document, proposal.base.week, proposal.base.session).map(row => <article key={row.id}><RowReview row={row} compact /></article>)}</section> : result?.changes.map((c, i) => <article key={i} className={styles.previewChange}><h3>{c.label}</h3><div className={styles.comparison}><div><strong>Current</strong>{c.before ? <RowReview row={c.before} /> : <p>New row</p>}</div><div><strong>Proposed</strong>{c.after ? <RowReview row={c.after} /> : <p>Remove this row</p>}</div></div></article>)}
          {!!result?.interpretations.length && <p className={styles.hint}>{result.interpretations.join(" ")}</p>}
          {!!result?.errors.length && <div role="alert" className={styles.error}><strong>Resolve before applying</strong><ul>{result.errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
          {!!result?.defaults.length && <div className={styles.notice}><strong>Proposed defaults / interpreted values</strong><ul>{result.defaults.map(e => <li key={e}>{e}</li>)}</ul><label className={styles.approval}><input type="checkbox" checked={approveDefaults} disabled={!!working || busy} onChange={e => setApproveDefaults(e.target.checked)} />I approve these proposed values.</label></div>}
          {!!result?.missing.length && <div className={styles.notice}><strong>Missing prescription values</strong><ul>{result.missing.map(e => <li key={e}>{e}</li>)}</ul><label className={styles.approval}><input type="checkbox" checked={approveMissing} disabled={!!working || busy} onChange={e => setApproveMissing(e.target.checked)} />Keep these values blank in the draft; I will review them before saving.</label></div>}
          {result?.programmeValidation && <p className={styles.hint}>Before saving the whole programme: {result.programmeValidation}</p>}
        </>}
        <button className={styles.primary} disabled={!!working || busy || !!unavailable || stale || !result || !!review?.error || !!result.errors.length || (!!result.defaults.length && !approveDefaults) || (!!result.missing.length && !approveMissing)} onClick={apply}>Apply to programme</button>
      </section>}
    </div>
  </details>;
}
function RowReview({ row, compact = false }: { row: TrainingRow; compact?: boolean }) {
  const rx = (row.conditioning_piece_template_id ? row.resolved : row.prescription_json) as Record<string, unknown> || {};
  const format = (value: unknown): string => Array.isArray(value) ? value.join("–") : typeof value === "object" ? JSON.stringify(value) : String(value);
  const labels: Record<string, string> = { sets: "Sets", reps: row.library?.bilateral_unilateral === "unilateral" ? "Repetitions per side" : "Repetitions", rpe: "RPE", rest_seconds: "Rest (seconds)", duration_seconds: "Duration (seconds)", distance_meters: "Distance (metres)", load: "Load", tempo: "Tempo", exercise_notes: "Instructions", duration_minutes: "Duration / cap (minutes)", target_rpe: "Target RPE", work_seconds: "Work (seconds)", _vip_coach_instructions: "Conditioning instructions", prescription_line: "Conditioning instructions" };
  const structure = rx.structure as Record<string, unknown> || {};
  const movements = Array.isArray(structure.movements) ? structure.movements as Record<string, unknown>[] : [];
  if (compact && row.format_type) return <div className={styles.rowReview}><strong>{row.piece_name} · {row.block_name}</strong><p>{String(rx.prescription_line || "")}</p></div>;
  return <div className={styles.rowReview}><p>{row.exercise_name || row.piece_name} · Block {row.block_order}: {row.block_name}{row.format_type ? ` · ${row.format_type}` : ""}</p><dl>{Object.entries(rx).filter(([k]) => labels[k.replace(/_range$/, "")] && !(k === "prescription_line" && rx._vip_coach_instructions != null)).map(([k, v]) => <div key={k}><dt>{labels[k.replace(/_range$/, "")]}</dt><dd>{format(v)}</dd></div>)}{structure.rounds != null && <div><dt>Rounds / intervals</dt><dd>{format(structure.rounds)}</dd></div>}</dl>{movements.length > 0 && <ol>{movements.map((m, i) => <li key={i}>{format(m.exercise_options || m.modality_options || "Movement")}: {format(m.reps ?? m.amount)}{m.type === "calories" ? " calories" : ""}</li>)}</ol>}</div>;
}
