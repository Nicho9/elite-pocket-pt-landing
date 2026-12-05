"use client";
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {consentChoices,emptyProfile} from '../../../lib/consultations/database';
import type {RegistrationInput,RegistrationResult} from '../../../lib/consultations/registration';
import ProfileForm from './ProfileForm';
import {TextField} from './Fields';
import styles from '../../admin/consultations/Consultation.module.css';

function subscribeToInvitation(change:()=>void){window.addEventListener('hashchange',change);return()=>window.removeEventListener('hashchange',change);}
function invitationToken(){const value=new URLSearchParams(window.location.hash.slice(1)).get('token');return value&&/^[\da-f]{64}$/.test(value)?value:'';}
const serverInvitation=()=>null;

export default function RegistrationWorkflow(){
  const token=useSyncExternalStore(subscribeToInvitation,invitationToken,serverInvitation),[email,setEmail]=useState('');
  const [profile,setProfile]=useState(emptyProfile),[consents,setConsents]=useState([false,false,false,false,false]);
  const [busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false),[error,setError]=useState(''),[result,setResult]=useState<RegistrationResult|null>(null);
  const pending=useRef<RegistrationInput|null>(null),command=useRef(''),storageKey=useRef('');
  useEffect(()=>{const unload=(e:BeforeUnloadEvent)=>{if(!result&&(profile.firstName||pending.current)){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',unload);return()=>window.removeEventListener('beforeunload',unload);},[profile.firstName,result]);
  async function submit(){
    if(busy||!token)return;setBusy(true);setError('');
    try{
      if(!command.current){
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
        storageKey.current='consultation-command:'+Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
        // Only a command UUID is retained across reloads, never questionnaire data.
        let prior:string|null=null;try{prior=sessionStorage.getItem(storageKey.current);}catch{}
        command.current=prior&&/^[\da-f-]{36}$/.test(prior)?prior:crypto.randomUUID();
        try{sessionStorage.setItem(storageKey.current,command.current);}catch{}
      }
      pending.current??={command:command.current,token,email,profile:structuredClone(profile),consents:Object.fromEntries(consentChoices.slice(0,5).map((c,i)=>[c.purpose,consents[i]]))};
      const response=await fetch('/api/consultations/register',{method:'POST',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending.current)});
      const body=await response.json();
      if(!response.ok){if(response.status>=400&&response.status<500){pending.current=null;setUncertain(false);}throw new Error(body.error||'Registration could not be confirmed.');}
      if(body.data?.state!=='registered')throw new Error('Registration could not be confirmed. Retry the same submission.');
      setResult(body.data);pending.current=null;setUncertain(false);setProfile(emptyProfile());setEmail('');
      try{sessionStorage.removeItem(storageKey.current);}catch{}
      window.history.replaceState(window.history.state,'',window.location.pathname);
    }catch(e){setUncertain(!!pending.current);setError(e instanceof Error?e.message:'Registration could not be confirmed. Retry the same submission.');}finally{setBusy(false);}
  }
  if(result)return <section className={styles.panel}><h2>You’re registered</h2><p>Thank you. Coach Mike will be in touch about your consultation. After he approves and releases your assessment, your professional PDF will arrive as an email attachment.</p><p>Your consultation: {result.finalPriceFils===0?'Complimentary':`AED ${(result.finalPriceFils/100).toFixed(2)}`}.</p><p>{result.marketingRequested?'Your optional newsletter choice has been saved.':'You have not requested newsletter enrolment with this registration.'}</p><p>No account or password is needed.</p></section>;
  if(token===null)return <p role="status">Opening your invitation…</p>;
  if(!token)return <section className={styles.panel}><p>Open the personal invitation in your email to complete your registration.</p><a href="mailto:mike@elitepocketpt.com?subject=Consultation%20invitation">Contact Coach Mike</a></section>;
  return <><section className={styles.panel}><h2>Your consultation</h2><p>Complete your questionnaire and consent choices below. Your approved assessment PDF will be emailed to this address as an attachment. No account or password is needed.</p><TextField label="Email address that received your invitation" type="email" value={email} onChange={setEmail} disabled={busy||uncertain}/></section>
    <ProfileForm consents={consents} onConsent={(i,value)=>setConsents(old=>old.map((v,n)=>n===i?value:v))} live={{profile,email,enabled:true,busy:busy||uncertain,onChange:change=>setProfile(old=>({...old,...change})),saveProfile:()=>void submit(),saveConsents:()=>void submit()}}/>
    {error&&<p className={styles.notice} role="alert">{error}</p>}
    {uncertain&&<button className={styles.primary} disabled={busy} onClick={()=>void submit()}>Retry same registration</button>}
  </>;
}
