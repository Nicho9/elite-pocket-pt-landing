"use client";
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {useConsultationAccess} from '../../consultations/_components/useConsultationAccess';
import {consultationRequest} from '../../../lib/consultations/client';
import type {Overview,Appointment} from '../../../lib/consultations/database';
import type {PricingAdjustment} from '../../../lib/consultations/contracts';
import {display} from '../../../lib/consultations/science';
import {TextField,NumberField,SelectField,Metric} from '../../consultations/_components/Fields';
import styles from './Consultation.module.css';
import ClientProfileCard from './_components/ClientProfileCard';

type IssuedInvitation={
      invitationId:string;
      token:string|null;
      finalPriceFils:number;
      emailDelivery?:{
        status:string;
        providerId?:string;
      };
    };

    function invitationEmailMessage(status?:string){
      switch(status){
        case 'accepted':
          return 'Invitation email accepted for delivery.';
        case 'failed':
          return 'Email sending failed. Use Resend email or copy the invitation link.';
        case 'not_sent':
          return 'Email was not sent. Use Resend email or copy the invitation link.';
        default:
          return 'Email delivery could not be confirmed. Check the recipient before resending.';
      }
    }

    const tabs=['Overview','Clients','Appointments','Invitations','Pricing','Reports & delivery','Conversions'];
const localDubai=(instant:string)=>new Date(new Date(instant).getTime()+4*3600000).toISOString().slice(0,16);
const dubaiInstant=(local:string)=>new Date(`${local}:00+04:00`).toISOString();
export default function ConsultationManagementPage(){const access=useConsultationAccess(true);if(access.status!=='authorized')return <p role="status">{access.error||'Checking consultation authority…'}</p>;return <Workspace key={access.owner} owner={access.owner}/>;}
function Workspace({owner}:{owner:string}){
  const router=useRouter();const [data,setData]=useState<Overview|null>(null),[tab,setTab]=useState('Overview'),[search,setSearch]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [snapshotAt,setSnapshotAt]=useState(()=>Date.now());
  const locked=useRef(false),commands=useRef(new Map<string,{payload:string;id:string}>());
  const [email,setEmail]=useState(''),[expiry,setExpiry]=useState(()=>localDubai(new Date(Date.now()+7*86400000).toISOString())),[mode,setMode]=useState<PricingAdjustment['kind']>('complimentary'),[adjustment,setAdjustment]=useState<number|null>(0),[issued,setIssued]=useState<IssuedInvitation|null>(null);
  const [standard,setStandard]=useState<number|null>(499),[effective,setEffective]=useState(()=>localDubai(new Date().toISOString())),[minutes,setMinutes]=useState<number|null>(40),[recording,setRecording]=useState<number|null>(30);
  const [invitation,setInvitation]=useState(''),[start,setStart]=useState(''),[appointmentMinutes,setAppointmentMinutes]=useState<number|null>(40),[plannedRecording,setPlannedRecording]=useState<number|null>(30),[status,setStatus]=useState('scheduled'),[payment,setPayment]=useState('not_required'),[assessmentDate,setAssessmentDate]=useState(()=>localDubai(new Date().toISOString()).slice(0,10));
  const [selectedClient,setSelectedClient]=useState('');
  const load=async()=>{setData(await consultationRequest<Overview>('overview',{},owner));setSnapshotAt(Date.now());};
  useEffect(()=>{let active=true;void consultationRequest<Overview>('overview',{},owner).then(d=>{if(active)setData(d);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[owner]);
  async function run(fn:()=>Promise<void>){if(locked.current)return;locked.current=true;setBusy(true);setError('');setMessage('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'The request could not be completed.');}finally{locked.current=false;setBusy(false);}}
  async function mutate<T>(action:string,payload:Record<string,unknown>){const serialized=JSON.stringify(payload);let record=commands.current.get(action);if(!record||record.payload!==serialized){record={payload:serialized,id:crypto.randomUUID()};commands.current.set(action,record);}const result=await consultationRequest<T>(action,{...payload,command:record.id},owner);commands.current.delete(action);return result;}
  const name=(id:string)=>{const c=data?.clients.find(c=>c.id===id);return c?.profile.firstName?`${c.profile.firstName} ${c.profile.surname??''}`:c?.verified_email??'Client unavailable';};
  function selectInvitation(value:string){setInvitation(value);const i=data?.invitations.find(i=>i.id===value),a=data?.appointments.find(a=>a.invitation_id===value);setStart(a?localDubai(a.starts_at):'');setAppointmentMinutes(a?.appointment_minutes??i?.appointment_minutes??40);setPlannedRecording(a?.recording_minutes??i?.recording_minutes??30);setStatus(a?.status??'scheduled');setPayment(a?.payment_status??(i?.final_fils===0?'not_required':'unpaid'));if(a)setAssessmentDate(localDubai(a.starts_at).slice(0,10));}
  function openClientAssessment(clientId:string){
    if(!data||busy)return;
    const existing=data.assessments
      .filter(a=>a.client_id===clientId)
      .sort((a,b)=>b.assessed_on.localeCompare(a.assessed_on))[0];
    if(existing){
      router.push(`/admin/consultations/assessments/${existing.id}`);
      return;
    }
    const appointment=data.appointments.find(a=>
      a.client_id===clientId&&
      ['scheduled','in_progress'].includes(a.status)
    );
    if(appointment){
      void run(async()=>{
        const result=await mutate<{assessmentId:string}>(
          'create-assessment',{
            appointment:appointment.id,
            date:localDubai(appointment.starts_at).slice(0,10)
          }
        );
        router.push(`/admin/consultations/assessments/${result.assessmentId}`);
      });
      return;
    }
    const invite=data.invitations.find(i=>
      i.redeemed_by===clientId&&!i.revoked_at
    );
    if(invite)selectInvitation(invite.id);
    setTab('Appointments');
    setMessage('Select the appointment date and time, then save the appointment.');
  }

  async function resendInvitation(invitationId:string){
      if(!window.confirm(
        'Resend this invitation? The previous registration link will be replaced.'
      ))return;

      await run(async()=>{
        const result=await mutate<IssuedInvitation>(
          'resend-invitation',
          {invitation:invitationId}
        );
        setIssued(result);
        setMessage(invitationEmailMessage(result.emailDelivery?.status));
        await load();
      });
    }

    async function createAssessment(a:Appointment){const result=await mutate<{assessmentId:string}>('create-assessment',{appointment:a.id,date:assessmentDate});router.push(`/admin/consultations/assessments/${result.assessmentId}`);}
  return <main className={styles.workspace}><div className={styles.heading}><div><p className={styles.eyebrow}>Elite Pocket PT · Assessments</p><h1>Consultations</h1><p className={styles.muted}>Individual insight. Professionally reviewed results.</p></div><Link href="/consultations" className={styles.button}>View public service page</Link></div>
    <div className={styles.notice}>Consultation records use independent administrator authority. Invitations are emailed automatically and can also be shared privately. Review the final private PDF before releasing a report and sending its results email.</div>
    {error&&<p role="alert" className={styles.notice}>{error}</p>}{message&&<p role="status" className={styles.notice}>{message}</p>}
    <div className={styles.actions}><button className={styles.button} disabled={busy} onClick={()=>void run(load)}>Refresh records</button></div>
    <div className={styles.tabs} role="tablist" aria-label="Consultation management">{tabs.map(t=><button key={t} role="tab" aria-selected={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>
    {!data?<p role="status">{error?'Records unavailable. Retry above.':'Loading consultation records…'}</p>:<div role="tabpanel" aria-label={tab}>
      {tab==='Overview'&&<><div className={styles.three}><Metric label="Consultation clients" value={String(data.clients.length)} kind="Registered identities"/><Metric label="Scheduled appointments" value={String(data.appointments.filter(a=>a.status==='scheduled').length)} kind="Manually managed"/><Metric label="Approved reports" value={String(data.reports.length)} kind="Immutable assessment snapshots"/></div><section className={styles.panel}><h2>Prepare your consultations</h2><p className={styles.muted}>Create a complimentary invitation, share its private link with the intended client, then associate the redeemed invitation with an appointment. The client completes their profile and consent before assessment entry.</p><div className={styles.actions}><button className={styles.primary} onClick={()=>setTab('Invitations')}>Create complimentary invitation</button><button className={styles.button} onClick={()=>setTab('Appointments')}>Manage appointments</button></div><p className={styles.small}>Standard consultation: AED 499 · 40-minute appointment · 30-minute planned Calibre recording. Scientific assessment and professional interpretation only. Personalised nutrition and training are separate paid services.</p></section></>}
      {tab==='Clients'&&<><TextField label="Search consultation clients" value={search} onChange={setSearch}/><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Client</th><th>Verified email</th><th>Profile</th></tr></thead><tbody>{data.clients.filter(c=>`${c.profile.firstName??''} ${c.profile.surname??''} ${c.verified_email}`.toLowerCase().includes(search.toLowerCase())).map(c=><tr key={c.id}><td>{name(c.id)}</td><td>{c.verified_email}</td><td><button className={styles.button} onClick={()=>setSelectedClient(c.id)}>{c.profile_revision?'View profile':'Profile not completed'}</button>
    <button className={styles.primary}
      disabled={busy||!c.profile_revision}
      onClick={()=>openClientAssessment(c.id)}>
      Start / open assessment
    </button></td></tr>)}</tbody></table></div>{!data.clients.length&&<p className={styles.notice}>No invitations have been redeemed yet.</p>}{selectedClient&&data.clients.filter(c=>c.id===selectedClient).map(c=>
<ClientProfileCard key={c.id}
  profile={c.profile}
  email={c.verified_email}
  consents={c.consents}
  actions={<button className={styles.primary} disabled={busy}
    onClick={()=>openClientAssessment(c.id)}>
    Start / open assessment
  </button>}
/>)}</>}
      {tab==='Invitations'&&<><section className={styles.panel}><h2>Create a recipient-bound invitation</h2><div className={styles.fields}><TextField label="Recipient email" type="email" value={email} onChange={setEmail}/><TextField label="Expires at (Dubai time)" type="datetime-local" value={expiry} onChange={setExpiry}/><SelectField label="Invitation offer" value={mode} onChange={v=>setMode(v as PricingAdjustment['kind'])}>{['complimentary','standard','percentage','fixed','custom'].map(v=><option key={v} value={v}>{v}</option>)}</SelectField>{!['standard','complimentary'].includes(mode)&&<NumberField label={mode==='percentage'?'Discount (%)':mode==='custom'?'Agreed price (AED)':'Discount (AED)'} value={adjustment} onChange={setAdjustment}/>}</div><p className={styles.small}>One redemption by the matching verified email. The saved quote uses the current server price; standard starts at AED 499. Complimentary is AED 0, payment not required.</p><button className={styles.primary} disabled={busy||!email||!expiry} onClick={()=>void run(async()=>{const r=await mutate<IssuedInvitation>('invite',{email,expires:dubaiInstant(expiry),adjustment:mode,value:['standard','complimentary'].includes(mode)?0:mode==='percentage'?adjustment:Math.round((adjustment??0)*100)});setIssued(r);
    setMessage(invitationEmailMessage(r.emailDelivery?.status));
    await load();})}>{busy?'Working…':'Create & send invitation'}</button></section>
        {issued&&<section className={styles.panel}><h2>Invitation created · AED {display(issued.finalPriceFils/100,2)}</h2>{issued.token?<><TextField label="Private invitation link" value={`https://www.elitepocketpt.com/consultations/register#token=${issued.token}`}/><button className={styles.button} onClick={()=>void run(async()=>{await navigator.clipboard.writeText(`https://www.elitepocketpt.com/consultations/register#token=${issued.token}`);setMessage('Invitation link copied. Share it only with the named recipient.');})}>Copy private invitation link</button><p className={styles.small}>The invitation link can also be copied and shared privately via WhatsApp.</p></>:<p>The creation was acknowledged, but its one-time token is no longer available. Revoke this invitation and create a replacement.</p>}</section>}
        <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Recipient</th><th>Quote</th><th>State</th><th>Action</th></tr></thead><tbody>{data.invitations.map(i=><tr key={i.id}><td>{i.recipient_email}</td><td>AED {display(i.final_fils/100,2)}</td><td>{i.redeemed_by?'Redeemed':i.revoked_at?'Revoked':new Date(i.expires_at).getTime()<snapshotAt?'Expired':'Awaiting redemption'}</td><td><button className={styles.button} disabled={busy||!!i.revoked_at||!!i.redeemed_by} onClick={()=>void run(async()=>{await consultationRequest('revoke',{invitation:i.id},owner);if(issued?.invitationId===i.id)setIssued(null);await load();})}>Revoke</button>
    <button className={styles.button}
      disabled={busy||!!i.revoked_at||!!i.redeemed_by}
      onClick={()=>void resendInvitation(i.id)}>
      Resend email
    </button></td></tr>)}</tbody></table></div></>}
      {tab==='Appointments'&&<><section className={styles.panel}><h2>Individual appointment planning</h2><div className={styles.fields}><SelectField label="Redeemed invitation" value={invitation} onChange={selectInvitation}><option value="">Select a registered client</option>{data.invitations.filter(i=>i.redeemed_by).map(i=><option key={i.id} value={i.id}>{name(i.redeemed_by!)} · AED {display(i.final_fils/100,2)}</option>)}</SelectField><TextField label="Appointment (Dubai time)" type="datetime-local" value={start} onChange={setStart}/><NumberField label="Appointment duration (minutes)" value={appointmentMinutes} onChange={setAppointmentMinutes}/><NumberField label="Planned recording duration (minutes)" value={plannedRecording} onChange={setPlannedRecording}/><SelectField label="Appointment status" value={status} onChange={setStatus}>{['scheduled','in_progress','completed','cancelled','no_show'].map(v=><option key={v}>{v}</option>)}</SelectField><SelectField label="Payment status" value={payment} onChange={setPayment}>{(data.invitations.find(i=>i.id===invitation)?.final_fils===0?['not_required']:['unpaid','pending','paid','refunded']).map(v=><option key={v}>{v}</option>)}</SelectField></div><button className={styles.primary} disabled={busy||!invitation||!start||!appointmentMinutes||!plannedRecording} onClick={()=>void run(async()=>{await mutate('appointment',{invitation,expected:data.appointments.find(a=>a.invitation_id===invitation)?.revision??0,start:dubaiInstant(start),minutes:appointmentMinutes,recording:plannedRecording,status,payment});await load();setMessage('Appointment saved.');})}>Save appointment</button><p className={styles.small}>Actual recording duration and scientific evidence are recorded separately in the assessment.</p><TextField label="Assessment date for a new assessment" type="date" value={assessmentDate} onChange={setAssessmentDate}/></section>
        <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>Client</th><th>Dubai appointment</th><th>Status</th><th>Assessments</th></tr></thead><tbody>{data.appointments.map(a=><tr key={a.id}><td>{name(a.client_id)}</td><td><button className={styles.button} onClick={()=>selectInvitation(a.invitation_id)}>{localDubai(a.starts_at).replace('T',' ')}</button></td><td>{a.status} · {a.payment_status}</td><td>{data.assessments.filter(s=>s.appointment_id===a.id).map(s=><Link key={s.id} className={styles.button} href={`/admin/consultations/assessments/${s.id}`}>Open {s.assessed_on}</Link>)}<button className={styles.button} disabled={busy||!assessmentDate} onClick={()=>void run(()=>createAssessment(a))}>Create assessment</button></td></tr>)}</tbody></table></div></>}
      {tab==='Pricing'&&<section className={styles.panel}><h2>Pricing workbench</h2><div className={styles.fields}><NumberField label="New standard price (AED)" value={standard} onChange={setStandard}/><TextField label="Effective at (Dubai time)" type="datetime-local" value={effective} onChange={setEffective}/><NumberField label="Standard appointment minutes" value={minutes} onChange={setMinutes}/><NumberField label="Planned Calibre minutes" value={recording} onChange={setRecording}/></div><p className={styles.small}>Saving appends a price version. Existing invitation quotes and appointments remain unchanged. No payment is processed.</p><button className={styles.primary} disabled={busy||!standard||!effective||!minutes||!recording} onClick={()=>void run(async()=>{await mutate('price',{fils:Math.round(standard!*100),effective:dubaiInstant(effective),minutes,recording});setMessage('New price version saved. Subsequent invitations use it from its effective time.');})}>Save price version</button></section>}
      {tab==='Reports & delivery'&&<><section className={styles.panel}><h2>Controlled report approval</h2><p className={styles.muted}>Approve the reviewed assessment snapshot in its assessment editor. Approval does not release a report or send email.</p>{data.reports.map(r=><p key={r.id}><Link className={styles.button} href={`/admin/consultations/reports/${r.id}`}>{name(r.client_id)} · {r.withdrawn_at?'Withdrawn':r.released_at?'Released':'Approved · private'}</Link></p>)}{!data.reports.length&&<p>No approved report snapshots yet.</p>}</section><section className={styles.panel}><h2>Email delivery records</h2><p className={styles.small}>Open a report to review its PDF, release it, monitor delivery or safely retry a failed send.</p>{data.deliveries.map(d=><p key={d.id}><Link href={`/admin/consultations/reports/${d.report_id}`}>{d.status} · {d.attempt} attempts · Manage delivery</Link></p>)}{!data.deliveries.length&&<p>No delivery records.</p>}</section></>}
      {tab==='Conversions'&&<p className={styles.notice}>Subscription and coaching conversions remain separate. No consultation measurements or profile information are sent to marketing analytics.</p>}
    </div>}
  </main>;
}
