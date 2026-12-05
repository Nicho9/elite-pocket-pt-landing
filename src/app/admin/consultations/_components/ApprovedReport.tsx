"use client";
import Link from 'next/link';
import {useConsultationAccess} from '../../../consultations/_components/useConsultationAccess';
import ReportDeliveryReview from './ReportDeliveryReview';
import styles from '../Consultation.module.css';
export default function ApprovedReport({id}:{id:string}){const access=useConsultationAccess(true);return <main className={styles.workspace}><Link href="/admin/consultations" className={styles.button}>Consultation overview</Link>{access.status==='authorized'?<ReportDeliveryReview key={`${access.owner}:${id}`} id={id} owner={access.owner}/>:<p>{access.error||'Checking consultation authority…'}</p>}</main>;}
