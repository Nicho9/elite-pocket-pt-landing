'use client';
import { useEffect,useState } from 'react';
import { createBrowserSupabaseClient } from '@/lib/supabaseClient';
import { membershipFilters,commercialFilters,statusFilters,type AudienceDirectory } from '@/lib/newsletterAudience';
export default function SavedAudienceDetails({audience}:{audience:string}) {
  const [result,setResult]=useState<{audience:string;data?:AudienceDirectory;error?:string}|null>(null);
  useEffect(()=>{
    const abort=new AbortController();if(!audience.startsWith('segment:'))return;
    async function read(){try{
      const {data,error}=await createBrowserSupabaseClient().auth.getSession();if(error || !data.session)throw new Error();
      const res=await fetch(`/api/admin/newsletter/audience?audience=${encodeURIComponent(audience)}`,{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:'no-store',signal:abort.signal});
      const body=await res.json();if(!res.ok || !body.success)throw new Error();
      if(!abort.signal.aborted)setResult({audience,data:body.directory});
    }catch{if(!abort.signal.aborted)setResult({audience,error:'Saved audience details unavailable. Review must succeed before campaign approval.'});}}
    void read();return()=>abort.abort();
  },[audience]);
  if(!audience.startsWith('segment:'))return null;
  const current=result?.audience===audience?result:null;
  const options=[...membershipFilters,...commercialFilters,...statusFilters];
  return <aside aria-label="Saved audience selection" className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm">
    <p className="font-semibold">Saved audience selection</p>
    {current?.error?<p role="alert">{current.error}</p>:current?.data?<>
      <p className="mt-1">{Object.entries(current.data.filters).filter(([k,v])=>v && !['registeredFrom','registeredThrough'].includes(k)).map(([k,v])=>`${k}: ${options.find(([id])=>id===v)?.[1] || v}`).join(' · ') || (current.data.filters.registeredFrom?'All other newsletter filters':'All newsletter contacts')}</p>
      {current.data.filters.registeredFrom && <p className="mt-1">Registration: {current.data.filters.registeredFrom} to {current.data.filters.registeredThrough}, inclusive (Asia/Dubai).</p>}
      <p className="mt-2">{current.data.eligibleCount} currently eligible. All filters apply together; the full recipient list is checked again at approval.</p>
    </>:<p>Loading saved filters…</p>}
  </aside>;
}
