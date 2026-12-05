"use client";
import {useState} from 'react';
import Link from 'next/link';
import {createBrowserSupabaseClient} from '../../../lib/supabaseClient';
import {TextField} from './Fields';
import styles from '../../admin/consultations/Consultation.module.css';
export default function ConsultationSignIn(){
  const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  return <section className={styles.panel}><h2>Sign in to your consultation</h2><p className={styles.muted}>Use your existing verified Elite Pocket PT account. Consultation access does not require or grant an app subscription.</p><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const {error}=await createBrowserSupabaseClient().auth.signInWithPassword({email:email.trim().toLowerCase(),password});if(error)throw error;setPassword('');}catch{setError('Sign-in failed. Check your verified email address and password.');}finally{setBusy(false);}}}>
    <div className={styles.fields}><TextField label="Email address" type="email" value={email} onChange={setEmail}/><TextField label="Password" type="password" value={password} onChange={setPassword}/></div><button className={styles.primary} disabled={busy||!email||!password}>{busy?'Signing in…':'Sign in'}</button>{error&&<p role="alert">{error}</p>}
  </form><p className={styles.small}><Link href="/login">Password recovery</Link> · Enter your email on the sign-in page and choose “Forgot password”.</p><p className={styles.small}>New consultation accounts are created from your personal invitation when registration is enabled. Contact Coach Mike if you need help. Existing-account registration is available after sign-in.</p></section>;
}
