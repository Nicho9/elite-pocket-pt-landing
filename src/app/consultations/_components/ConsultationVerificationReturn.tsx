"use client";

import {useEffect,useState} from 'react';
import {createBrowserSupabaseClient} from '../../../lib/supabaseClient';
import ConsultationSignIn from './ConsultationSignIn';

export default function ConsultationVerificationReturn(){
  const [status,setStatus]=useState<'checking'|'signin'|'error'>('checking');
  const [attempt,setAttempt]=useState(0);

  useEffect(()=>{
    let active=true;
    const client=createBrowserSupabaseClient();

    async function resume(){
      try{
        const {data,error}=await client.auth.getSession();
        if(!active)return;
        if(error)throw error;

        window.history.replaceState(null,'',window.location.pathname);

        if(!data.session){
          setStatus('signin');
          return;
        }

        const result=await client.rpc('consultation_resume_registration_v1');
        if(!active)return;
        if(result.error)throw result.error;

        window.location.replace('/consultations/register');
      }catch{
        if(active)setStatus('error');
      }
    }

    const {data:listener}=client.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_IN'&&session){
        setTimeout(()=>{if(active)void resume();},0);
      }
    });

    void resume();

    return ()=>{
      active=false;
      listener.subscription.unsubscribe();
    };
  },[attempt]);

  if(status==='signin')return <>
    <p>Sign in to continue your registration.</p>
    <ConsultationSignIn/>
  </>;

  if(status==='error')return <>
    <p role="alert">We could not continue your registration. Please try again.</p>
    <button onClick={()=>{
      setStatus('checking');
      setAttempt(n=>n+1);
    }}>Try again</button>
  </>;

  return <p role="status">Preparing your consultation registration…</p>;
}
