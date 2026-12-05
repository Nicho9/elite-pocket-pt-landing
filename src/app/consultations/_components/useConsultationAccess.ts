"use client";
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {createBrowserSupabaseClient} from '../../../lib/supabaseClient';
import {clearConsultationMemory,consultationRequest} from '../../../lib/consultations/client';

type Access={status:'checking'|'authorized'|'signed-out'|'denied'|'error';owner:string;email:string;client:SupabaseClient|null;error:string};
const empty:Access={status:'checking',owner:'',email:'',client:null,error:''};
export function useConsultationAccess(admin=false){
  const [state,setState]=useState<Access>(empty),[attempt,setAttempt]=useState(0);
  useEffect(()=>{let active=true,version=0,owner='',timer:ReturnType<typeof setTimeout>|undefined;const client=createBrowserSupabaseClient();
    const publish=(s:Access)=>{if(active)setState(s);};
    async function verify(){const sequence=++version;
      try{const {data,error}=await client.auth.getSession();if(!active||sequence!==version)return;if(error)throw error;
        if(!data.session){if(owner)clearConsultationMemory();owner='';publish({...empty,status:'signed-out'});return;}
        const user=data.session.user;if(owner && owner!==user.id){clearConsultationMemory();publish(empty);}owner=user.id;
        // Revalidation leaves a mounted same-owner editor intact while the server checks access.
        await consultationRequest(admin?'overview':'me',{},owner);
        if(active && sequence===version)publish({status:'authorized',owner:user.id,email:user.email??'',client,error:''});
      }catch(e){if(!active||sequence!==version)return;const status=(e as {status?:number}).status;
        if(status===401||status===403){clearConsultationMemory();publish({...empty,status:status===401?'signed-out':'denied',error:e instanceof Error?e.message:'Access unavailable.'});}
        else setState(s=>s.status==='authorized'?{...s,error:'Access could not be rechecked. Server saves still require authorization.'}:{...empty,status:'error',error:'Consultation access could not be verified. Please retry.'});
      }
    }
    const {data:listener}=client.auth.onAuthStateChange((event,session)=>{if(!active||event==='INITIAL_SESSION')return;
      if(!session){version++;clearConsultationMemory();owner='';publish({...empty,status:'signed-out'});return;}
      if(owner && owner!==session.user.id){version++;clearConsultationMemory();publish(empty);}
      clearTimeout(timer);timer=setTimeout(()=>void verify(),0);
    });
    void verify();return()=>{active=false;version++;clearTimeout(timer);listener.subscription.unsubscribe();};
  },[admin,attempt]);
  return {...state,retry:()=>setAttempt(v=>v+1)};
}
