"use client";
import {useState} from 'react';
import {TextField} from './Fields';
import styles from '../../admin/consultations/Consultation.module.css';

export default function ConsultationCreateAccount({token}:{token:string}){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  async function submit(resend=false){
    if(busy)return;setBusy(true);setError('');setMessage('');
    try{
      const response=await fetch('/api/consultations/register-account',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(25000),body:JSON.stringify({token,email,...(resend?{}:{password})})});
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Registration is unavailable.');
      setMessage(data.message);
    }catch(e){setError(e instanceof Error&&e.name!=='TimeoutError'?e.message:'The response was interrupted. Wait one minute, then retry verification from this invitation.');}
    finally{setPassword('');setBusy(false);}
  }
  return <section className={styles.panel}><h2>Create your account</h2><p className={styles.muted}>Enter your email address and choose a password.</p>
    <form onSubmit={e=>{e.preventDefault();void submit();}}><div className={styles.fields}><TextField label="Email address" type="email" value={email} onChange={setEmail}/><TextField label="Password" type="password" value={password} onChange={setPassword}/></div><p className={styles.small}>Use at least 8 characters.</p><button className={styles.primary} disabled={busy||!email||password.length<8}>{busy?'Please wait…':'Create account'}</button></form>
    <button className={styles.button} disabled={busy||!email} onClick={()=>void submit(true)}>Resend verification email</button>
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
