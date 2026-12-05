"use client";
import {useEffect,useRef,useState} from 'react';
import {consultationPdf,registerConsultationCleanup} from '../../../lib/consultations/client';
import styles from '../../admin/consultations/Consultation.module.css';

export default function PrivatePdf({id,owner,reviewed}:{id:string;owner:string;reviewed?:(hash:string)=>void}){
  const [url,setUrl]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const current=useRef(''),epoch=useRef(0);
  useEffect(()=>{const lifecycle=epoch,object=current;const clear=()=>{lifecycle.current++;if(object.current)URL.revokeObjectURL(object.current);object.current='';setUrl('');};const unregister=registerConsultationCleanup(clear);return()=>{unregister();lifecycle.current++;if(object.current)URL.revokeObjectURL(object.current);};},[]);
  async function load(download:boolean){
    if(busy)return;setBusy(true);setError('');const version=epoch.current;
    try{const file=await consultationPdf(id,owner);if(version!==epoch.current)return;
      if(current.current)URL.revokeObjectURL(current.current);const value=URL.createObjectURL(file.blob);current.current=value;setUrl(value);reviewed?.(file.hash);
      if(download){const a=document.createElement('a');a.href=value;a.download='elite-pocket-pt-assessment.pdf';a.click();}
    }catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'PDF unavailable.');}finally{if(version===epoch.current)setBusy(false);}
  }
  return <section className={styles.panel} id="private-pdf"><h2>Your complete professional PDF</h2><div className={styles.actions}>
    <button className={styles.button} disabled={busy} onClick={()=>void load(false)}>Review final PDF</button>
    <button className={styles.primary} disabled={busy} onClick={()=>void load(true)}>Download complete PDF</button>
  </div>{error&&<p role="alert">{error}</p>}{url&&<><p className={styles.small}>Private PDF loaded and integrity checked. If your browser cannot display it below, use Download complete PDF.</p><iframe title="Complete professional assessment PDF" src={url} style={{width:'100%',height:700,border:0}}/></>}</section>;
}
