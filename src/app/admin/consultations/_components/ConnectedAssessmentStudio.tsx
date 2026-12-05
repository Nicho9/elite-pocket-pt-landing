"use client";
import EquipmentSettings from "./EquipmentSettings";
import Link from 'next/link';
import {useRef,useState} from 'react';
import {useConsultationAccess} from '../../../consultations/_components/useConsultationAccess';
import {usePersistentDraft} from './usePersistentDraft';
import MeasurementSections from './MeasurementSections';
import {consultationRequest} from '../../../../lib/consultations/client';
import {calculatePreview,assessmentVersionsFor} from '../../../../lib/consultations/calculation';
import {emptyProfile,reviewSnapshot,type Document} from '../../../../lib/consultations/database';
import {TextField,NumberField,Check,SelectField} from '../../../consultations/_components/Fields';
import ReportView from '../../../consultations/_components/ReportView';
import styles from '../Consultation.module.css';
import ClientProfileCard from './ClientProfileCard';

const tabs=['Profile','Body composition','Calibre','Interpretation','History','Client report','PDF','Results email','Approval'];
export default function ConnectedAssessmentStudio({assessmentId}:{assessmentId:string}){
  const access=useConsultationAccess(true);if(access.status!=='authorized')return <p role="status">{access.error||'Checking consultation authority…'}</p>;
  return <Editor key={`${access.owner}:${assessmentId}`} owner={access.owner} assessmentId={assessmentId}/>;
}
function Editor({owner,assessmentId}:{owner:string;assessmentId:string}){
  const {controller,state}=usePersistentDraft(owner,assessmentId);const [tab,setTab]=useState('Body composition'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reviewed,setReviewed]=useState(''),[replaces,setReplaces]=useState('');
  const locked=useRef(false),approval=useRef<{key:string;command:string}|null>(null);
  if(!controller||!state?.assessment||!state.document)return <section className={styles.panel}><p role="status">{state?.error||'Loading the saved assessment…'}</p><button className={styles.button} onClick={()=>void controller?.load()}>Retry loading</button></section>;
  const a=state.assessment,d=state.document,profile={...emptyProfile(),...a.client?.profile},current=a.revisions.find(r=>r.revision===state.revision),approved=a.reports?.find(r=>r.revision_id===current?.id);
  const preview=reviewSnapshot({id:'preview',revision:state.revision,input_hash:'',saved_at:'',document:d,profile_snapshot:profile,calculation:{results:calculatePreview(d),versions:assessmentVersionsFor(d),calculation_hash:'',engine_sha256:''}},a.assessed_on);
  const review=current?.calculation?reviewSnapshot(current,a.assessed_on):null,reviewKey=current?.calculation?`${current.id}:${current.calculation.calculation_hash}`:'';
  const update=(fn:(doc:Document)=>Document)=>{setReviewed('');controller.update(fn);};
  async function run(fn:()=>Promise<void>){if(locked.current)return;locked.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'The assessment operation failed.');}finally{locked.current=false;setBusy(false);}}
  async function finishCalibre(){
      await controller!.refresh();
      if(controller!.state.status!=='saved'||controller!.state.dirty)
        throw new Error('Resolve the draft save before continuing.');
      setTab('Interpretation');
    }

    async function calculate(){await controller!.refresh();if(controller!.state.status!=='saved'||controller!.state.dirty)throw new Error('Resolve the draft save before calculating.');await consultationRequest('calculate',{assessment:assessmentId,expected:controller!.state.revision},owner);await controller!.load();setReviewed('');setTab('Client report');}
  async function approve(){if(!current?.calculation||state!.dirty||reviewed!==reviewKey)throw new Error('Review the current server calculation first.');const key=`${reviewKey}:${replaces}`;if(approval.current?.key!==key)approval.current={key,command:crypto.randomUUID()};await consultationRequest('approve',{command:approval.current.command,assessment:assessmentId,expected:state!.revision,calculationHash:current.calculation.calculation_hash,replaces:replaces||null},owner);await controller!.load();setTab('Approval');}
  return <main className={styles.workspace} data-consultation-editor><div className={styles.heading}><div><p className={styles.eyebrow}>Elite Pocket PT · Consultation assessment</p><h1>Assessment studio</h1><p className={styles.muted}>{profile.firstName} {profile.surname} · {a.assessed_on}</p></div><Link className={styles.button} href="/admin/consultations">Consultation overview</Link></div>
    <div className={styles.notice} role="status" data-draft-status={state.status}><strong>{state.revision===0&&!state.dirty&&state.status==='saved'?'New assessment · no measurements saved':({loading:'Loading',saved:'Saved',pending:'Pending save',saving:'Saving',offline:'Offline',error:'Save error',conflict:'Revision conflict'} as const)[state.status]}</strong> · Revision {state.revision}{state.acknowledgedAt?` · Server acknowledged ${new Date(state.acknowledgedAt).toLocaleTimeString()}`:''}{state.dirty?' · Changes not yet acknowledged':''}<p>{state.error||'Saved revisions recover after reload. During an outage, unsaved edits exist only in this open page; keep it open until saved.'}</p><button className={styles.button} disabled={busy||state.status==='conflict'} onClick={()=>void controller.flush()}>Save now / retry</button></div>
    {error&&<p className={styles.notice} role="alert">{error}</p>}
    {state.status==='conflict'&&<section className={styles.panel}><h2>A newer draft exists</h2><p>Your edits have been retained. Inspect the server revision before choosing how to continue.</p>{state.server?<><details><summary>Server revision {state.server.head_revision}</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(state.server.revisions.find(r=>r.revision===state.server!.head_revision)?.document,null,2)}</pre></details><div className={styles.actions}><button className={styles.button} onClick={()=>{if(window.confirm('Discard this page’s unsaved edits and use the displayed server revision?'))controller.resolve(false);}}>Use server draft</button><button className={styles.primary} onClick={()=>{if(window.confirm('Save your retained edits as a new revision after the displayed server revision?'))controller.resolve(true);}}>Save my edits as the next revision</button></div></>:<button className={styles.button} onClick={()=>void controller.load()}>Load conflict details</button>}</section>}
    <div className={styles.tabs} role="tablist" aria-label="Assessment sections">{tabs.map(t=><button key={t} role="tab" aria-selected={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    <div role="tabpanel" aria-label={tab}>
      {tab==='Profile'&&<ClientProfileCard
  profile={profile}
  email={a.client?.verified_email??''}
  consents={a.client?.consents}
/>}
      <fieldset disabled={busy||a.editor_id!==owner} style={{border:0,padding:0,minWidth:0}}><MeasurementSections onCompleteCalibre={()=>void run(finishCalibre)} a={d} report={preview} activeTab={tab} setBody={patch=>update(x=>({...x,body:{...x.body,...patch}}))} setSession={patch=>update(x=>({...x,metabolic:{...x.metabolic,...patch}}))} setInterpretation={patch=>update(x=>({...x,interpretation:{...x.interpretation,...patch}}))} plan={{appointmentMinutes:a.appointment?.appointment_minutes??40,recordingMinutes:a.appointment?.recording_minutes??30}}/>
      {tab==='Body composition'&&
      <EquipmentSettings owner={owner}
        value={d.provenance}
        onChange={patch=>update(x=>({
          ...x,provenance:{...x.provenance,...patch}
        }))}/>}
      {tab==='Interpretation'&&<section className={styles.panel}><h2>Private administrator notes</h2><TextField label="Private notes — excluded from client reports" value={d.privateNotes} multiline onChange={v=>update(x=>({...x,privateNotes:v}))}/></section>}</fieldset>
      {a.editor_id!==owner&&<p className={styles.notice}>This assessment is assigned to another consultation administrator. Review is available; draft editing is restricted to its assigned editor.</p>}
      {tab==='History'&&<section className={styles.panel}><h2>Saved assessment revisions</h2><p>Previous raw measurements and calculations remain immutable.</p><button className={styles.button} disabled={busy||state.dirty} onClick={()=>void run(()=>controller.refresh())}>Refresh saved history</button>{a.revisions.map(r=><details key={r.id}><summary>Revision {r.revision} · {new Date(r.saved_at).toLocaleString()} · {r.calculation?'Calculated':'Draft'}</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(r.document,null,2)}</pre></details>)}</section>}
      {(tab==='Client report'||tab==='Approval')&&<section className={styles.panel}><h2>Server calculation &amp; professional review</h2><p>Save the draft, calculate the immutable server inputs, then review all results and interpretation. Calibre-derived RMR estimates and unavailable results are explicitly identified.</p><button className={styles.primary} disabled={busy||state.status==='conflict'} onClick={()=>void run(calculate)}>{busy?'Working…':'Save & calculate on server'}</button>{state.dirty&&<p className={styles.warning}>There are unsaved edits. Any report below belongs to the last calculated server revision.</p>}</section>}
      {tab==='Client report'&&review&&<><ReportView report={review}/><button className={styles.primary} disabled={state.dirty||busy} onClick={()=>setTab('Approval')}>Continue to approval</button></>}
      {tab==='Approval'&&<section className={styles.panel}><h2>Approve the assessment snapshot</h2>{approved?<><p role="status">This revision is approved and immutable. {approved.released_at?'It has been released.':'It remains private; no email was sent.'}</p><Link className={styles.button} href={`/admin/consultations/reports/${approved.id}`}>View approved report</Link></>:<><p>Approval freezes this revision’s client report and generates its private PDF. Review the final PDF before releasing results and sending the email.</p>{review?<><p>Server revision {current!.revision} · Calculated and ready for review</p><Check label="I have reviewed the client association, scientific results, quality evidence, limitations and assessment-only professional interpretation for this exact revision." checked={reviewed===reviewKey} onChange={v=>setReviewed(v?reviewKey:'')} disabled={state.dirty||busy}/>{a.reports?.some(r=>r.released_at)&&<SelectField label="Released report being corrected" value={replaces} onChange={setReplaces}><option value="">Select the original report</option>{a.reports.filter(r=>r.released_at).map(r=><option key={r.id} value={r.id}>{r.id}</option>)}</SelectField>}<div className={styles.actions}><button className={styles.button} onClick={()=>setTab('Client report')}>Review report content</button><button className={styles.primary} disabled={busy||state.dirty||!reviewKey||reviewed!==reviewKey} onClick={()=>void run(approve)}>Approve private report snapshot</button></div></>:<p>A current server calculation is required before approval.</p>}</>}</section>}
      {(tab==='PDF'||tab==='Results email')&&<section className={styles.panel}><h2>{tab==='PDF'?'Professional PDF':'Personalised results email'}</h2><p>The approved snapshot powers the online report, private PDF and results email. Approval generates the final PDF; release remains a separate action after PDF review.</p>{approved?<Link className={styles.button} href={`/admin/consultations/reports/${approved.id}`}>Review PDF &amp; manage delivery</Link>:<p>Complete assessment approval first.</p>}</section>}
    </div>
  </main>;
}
