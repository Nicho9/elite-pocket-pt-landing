"use client";
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useConsultationAccess} from '../../consultations/_components/useConsultationAccess';
import ConsultationSignIn from '../../consultations/_components/ConsultationSignIn';
import SavedReport from '../../consultations/_components/SavedReport';
import {consultationRequest} from '../../../lib/consultations/client';
import styles from '../../consultations/Consultations.module.css';
type History={reportId:string;assessedOn:string;releasedAt:string;replacesReportId:string|null};
export default function ClientDashboard(){const access=useConsultationAccess();return <main className={styles.page}><div className={styles.container}><header className={styles.header}><Link href="/consultations" className={styles.brand}>Elite Pocket PT · Consultations</Link><Link href="/consultations/register">Your profile &amp; consent</Link></header><section className={styles.section}><h1 style={{fontSize:'2.5rem',marginBottom:24}}>Your consultation results</h1>{access.status==='signed-out'?<ConsultationSignIn/>:access.status==='authorized'?<Results key={access.owner} owner={access.owner}/>:<><p role="status">{access.error||'Checking your consultation account…'}</p><button className={styles.secondary} onClick={access.retry}>Retry</button></>}</section></div></main>;}
function Results({owner}:{owner:string}){const [reports,setReports]=useState<History[]|null>(null),[selected,setSelected]=useState(''),[error,setError]=useState('');
  useEffect(()=>{let active=true;void consultationRequest<History[]>('reports',{},owner).then(r=>{if(active)setReports(r);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[owner]);
  return <>{error&&<p role="alert">{error}</p>}{reports===null?<p role="status">Loading your private reports…</p>:reports.length?<><div className={styles.actions}>{reports.map(r=><button className={styles.secondary} key={r.reportId} onClick={()=>setSelected(r.reportId)}>{r.assessedOn}{r.replacesReportId?' · corrected report':''}</button>)}</div>{selected&&<SavedReport key={selected} id={selected} owner={owner}/>}</>:<div className={styles.accessCard}><h2>No released assessment reports yet</h2><p className={styles.lead}>Your reports appear here after professional approval and release. Your profile and consent choices can be completed now.</p><Link className={styles.secondary} href="/consultations/register">Complete your consultation profile</Link></div>}</>;
}
