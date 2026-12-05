"use client";
import Link from 'next/link';
import {useConsultationAccess} from '../../../../consultations/_components/useConsultationAccess';
import ConsultationSignIn from '../../../../consultations/_components/ConsultationSignIn';
import SavedReport from '../../../../consultations/_components/SavedReport';
import styles from '../../../../consultations/Consultations.module.css';
export default function ClientReport({id,pdf}:{id:string;pdf:boolean}){
  const access=useConsultationAccess();
  return <main className={styles.page}><div className={styles.container}><header className={styles.header}><Link href="/account/consultations" className={styles.brand}>Your consultation dashboard</Link><Link href="/consultations/register">Your profile &amp; consent</Link></header><section className={styles.section}><h1>{pdf?'Your complete professional PDF':'Your private assessment'}</h1>{pdf&&<p>Sign in to the account associated with this consultation, then choose Download complete PDF.</p>}
    {access.status==='signed-out'?<ConsultationSignIn/>:access.status==='authorized'?<SavedReport key={`${access.owner}:${id}`} id={id} owner={access.owner}/>:<><p role="status">{access.error||'Checking your account…'}</p><button className={styles.secondary} onClick={access.retry}>Retry</button></>}
  </section></div></main>;
}
