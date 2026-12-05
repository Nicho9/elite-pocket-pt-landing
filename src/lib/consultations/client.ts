import {createBrowserSupabaseClient} from '../supabaseClient';
export class ConsultationError extends Error {
  constructor(message:string,public code:string,public status:number,public details?:{serverRevision?:number;recoverableRevisionId?:string}){super(message);}
}
/** Health values remain in request bodies and memory, never URL parameters/browser storage. */
export async function consultationRequest<T>(action:string,body:Record<string,unknown>={},owner?:string):Promise<T>{
  const client=createBrowserSupabaseClient();const {data,error}=await client.auth.getSession();
  if(error)throw new ConsultationError('Your session could not be rechecked. Keep this page open and retry.','CONSULTATION_SESSION_UNAVAILABLE',503);
  if(!data.session)throw new ConsultationError('Sign in to continue.','CONSULTATION_AUTH_REQUIRED',401);
  if(owner && data.session.user.id!==owner)throw new ConsultationError('The signed-in account changed.','CONSULTATION_AUTH_REQUIRED',401);
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),['approve','prepare-pdf','release','delivery','process-deliveries'].includes(action)?60000:20000);
  try{
    const result=await fetch(`/api/consultations/${action}`,{method:'POST',cache:'no-store',credentials:'same-origin',signal:controller.signal,headers:{Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const value=await result.json();
    if(!result.ok)throw new ConsultationError(value.error?.message??'The consultation request failed.',value.error?.code??'CONSULTATION_UNAVAILABLE',result.status,value.error?.details);
    return value.data as T;
  }finally{clearTimeout(timeout);}
}

export async function consultationPdf(report:string,owner:string){
  const {data,error}=await createBrowserSupabaseClient().auth.getSession();
  if(error)throw new ConsultationError('Your session could not be rechecked. Please retry.','CONSULTATION_SESSION_UNAVAILABLE',503);
  if(!data.session||data.session.user.id!==owner)throw new ConsultationError('Sign in to continue.','CONSULTATION_AUTH_REQUIRED',401);
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
  try{
    const response=await fetch('/api/consultations/pdf-download',{method:'POST',cache:'no-store',signal:controller.signal,headers:{Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({report})});
    if(!response.ok){const result=await response.json();throw new ConsultationError(result.error?.message??'The private PDF is unavailable.',result.error?.code??'CONSULTATION_UNAVAILABLE',response.status);}
    const bytes=await response.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(hash!==response.headers.get('X-Consultation-Pdf-Sha256'))throw new Error('The downloaded PDF failed its integrity check.');
    return {blob:new Blob([bytes],{type:'application/pdf'}),hash};
  }finally{clearTimeout(timeout);}
}

const cleanup=new Set<()=>void>();
export function registerConsultationCleanup(fn:()=>void){cleanup.add(fn);return()=>{cleanup.delete(fn);};}
export function clearConsultationMemory(){cleanup.forEach(fn=>fn());}
