"use client";
import {useEffect,useState} from 'react';
import {consultationRequest} from '../../../lib/consultations/client';
import type {ReportResponse} from '../../../lib/consultations/database';
import ReportView from './ReportView';
import PrivatePdf from './PrivatePdf';
import styles from '../../admin/consultations/Consultation.module.css';
export default function SavedReport({id,owner}:{id:string;owner:string}){
  const [report,setReport]=useState<ReportResponse|null>(null),[error,setError]=useState('');
  useEffect(()=>{let active=true;void consultationRequest<ReportResponse>('report',{report:id},owner).then(r=>{if(active)setReport(r);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[id,owner]);
  if(!report)return <p role="status">{error||'Loading the approved report…'}</p>;
  return <><p className={styles.notice}>{report.withdrawnAt?'Withdrawn report':report.releasedAt?'Released report':'Approved snapshot · private · not released'}</p>{report.artifact&&!report.withdrawnAt&&<PrivatePdf id={id} owner={owner}/>}<ReportView report={report.snapshot}/></>;
}
