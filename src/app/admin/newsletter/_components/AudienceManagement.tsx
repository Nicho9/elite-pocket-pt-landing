'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabaseClient';
import { audienceSortOptions, commercialFilters, formatRegistrationDate, membershipFilters, registrationDateError, registrationDateOptions, registrationDatePreset, statusFilters, type AudienceDirectory, type AudienceFilters, type AudienceSort, type RegistrationDateFilter } from '@/lib/newsletterAudience';
const inputStyle='mt-1 w-full rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0B1220]';
const label = (id: string, options: ReadonlyArray<readonly [string,string]>) => options.find(([key])=>key===id)?.[1] || id.replaceAll('_',' ');
export default function AudienceManagement() {
  const client=useMemo(()=>createBrowserSupabaseClient(),[]), router=useRouter();
  const [filters,setFilters]=useState<AudienceFilters>({}),[offset,setOffset]=useState(0);
  const [sort,setSort]=useState<AudienceSort>('date_newest'),[dateFilter,setDateFilter]=useState<RegistrationDateFilter>('all_time');
  const [snapshot,setSnapshot]=useState<{key:string;data:AudienceDirectory}|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [sources,setSources]=useState<string[]>([]);
  const serialized=JSON.stringify(filters);
  const dateError=dateFilter==='custom'?registrationDateError(filters.registeredFrom || '',filters.registeredThrough || ''):'';
  const queryKey=serialized+'|'+sort+'|'+offset;
  const directory=!dateError && snapshot?.key===queryKey?snapshot.data:null;
  useEffect(()=>{
    if(dateError)return;
    const abort=new AbortController();
    const timer=setTimeout(async()=>{
      setError('');
      try {
        const {data,error}=await client.auth.getSession(); if(error || !data.session) throw new Error('Sign in again to manage your audience.');
        const response=await fetch(`/api/admin/newsletter/audience?filters=${encodeURIComponent(serialized)}&sort=${sort}&offset=${offset}`,{headers:{Authorization:`Bearer ${data.session.access_token}`},cache:'no-store',signal:abort.signal});
        const body=await response.json(); if(!response.ok || !body.success || body.directory?.schemaVersion!==1) throw new Error(body.error || 'Audience information is unavailable.');
        if(!abort.signal.aborted) {setSnapshot({key:serialized+'|'+sort+'|'+offset,data:body.directory});setSources(body.directory.sources);}
      }catch(e){if(!abort.signal.aborted)setError(e instanceof Error ? e.message : 'Audience information is unavailable.');}
    },200);
    return()=>{clearTimeout(timer);abort.abort();};
  },[client,serialized,sort,offset,dateError]);
  function resetPage(){setSnapshot(null);setOffset(0);setError('');}
  function change(key:keyof AudienceFilters,value:string){resetPage();setFilters(f=>({...f,[key]:value}));}
  function changeDateFilter(value:RegistrationDateFilter){
    resetPage();setDateFilter(value);
    setFilters(f=>{
      const next={...f};delete next.registeredFrom;delete next.registeredThrough;
      return {...next,...(value==='custom'?{registeredFrom:'',registeredThrough:''}:registrationDatePreset(value))};
    });
  }
  async function createCampaign(){
    if(!directory?.eligibleCount || busy)return; setBusy(true);setError('');
    try{
      const {data,error}=await client.auth.getSession();if(error || !data.session)throw new Error('Sign in again before creating a campaign.');
      const response=await fetch('/api/admin/newsletter/audience',{method:'POST',headers:{Authorization:`Bearer ${data.session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({filters})});
      const body=await response.json();if(!response.ok || !body.success)throw new Error(body.error || 'Could not save this audience.');
      router.push(`/admin/newsletter/new?composition=${crypto.randomUUID()}&audience=${encodeURIComponent(body.audience)}`);
    }catch(e){setError(e instanceof Error ? e.message : 'Could not create the campaign.');}finally{setBusy(false);}
  }
  return <section aria-label="Audience Management" className="mt-8 rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-[0_18px_44px_rgba(15,23,42,0.08)]">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-bold text-[#0B1220]">Audience Management</h2><p className="mt-2 max-w-3xl text-sm text-[#6B7280]">Your complete newsletter contact directory. App membership and verified payments are separate classifications.</p></div>
    <button disabled={!directory?.eligibleCount || busy} onClick={createCampaign} className="rounded-xl bg-[#1157D8] px-5 py-3 text-sm font-bold text-white disabled:opacity-40">{busy?'Preparing…':'Create campaign for this audience'}</button></div>
    <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className="text-sm font-semibold">Search name or email<input type="search" value={filters.search || ''} maxLength={150} onChange={e=>change('search',e.target.value)} className={inputStyle}/></label>
      <label className="text-sm font-semibold">Acquisition source<select aria-label="Acquisition source" className={inputStyle} value={filters.source || ''} onChange={e=>change('source',e.target.value)}><option value="">All sources</option>{sources.map(s=><option key={s} value={s}>{s}</option>)}</select></label>
      <label className="text-sm font-semibold">App membership<select aria-label="App membership" className={inputStyle} value={filters.membership || ''} onChange={e=>change('membership',e.target.value)}><option value="">All memberships</option>{membershipFilters.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label className="text-sm font-semibold">Verified commercial status<select aria-label="Verified commercial status" disabled={directory?.commercialAvailable===false} className={inputStyle} value={filters.commercial || ''} onChange={e=>change('commercial',e.target.value)}><option value="">All payment classifications</option>{commercialFilters.map(([id,name])=><option key={id} value={id}>{name}</option>)}<option disabled>Unpaid registered — not established by the current contract</option></select></label>
      <label className="text-sm font-semibold">Newsletter status<select aria-label="Newsletter status" className={inputStyle} value={filters.status || ''} onChange={e=>change('status',e.target.value)}><option value="">All newsletter statuses</option>{statusFilters.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label className="min-w-0 text-sm font-semibold">Sort by<select aria-label="Sort by" className={inputStyle} value={sort} onChange={e=>{resetPage();setSort(e.target.value as AudienceSort);}}>{audienceSortOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      <label className="min-w-0 text-sm font-semibold">Registration date<select aria-label="Registration date" aria-describedby="registration-date-help" className={inputStyle} value={dateFilter} onChange={e=>changeDateFilter(e.target.value as RegistrationDateFilter)}>{registrationDateOptions.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      {dateFilter==='custom' && <>
        <label className="min-w-0 text-sm font-semibold">Start date<input type="date" min="0001-01-01" max={filters.registeredThrough || '9999-12-31'} value={filters.registeredFrom || ''} onChange={e=>change('registeredFrom',e.target.value)} aria-describedby="registration-date-help registration-date-error" aria-invalid={Boolean(dateError)} className={inputStyle}/></label>
        <label className="min-w-0 text-sm font-semibold">End date<input type="date" min={filters.registeredFrom || '0001-01-01'} max="9999-12-31" value={filters.registeredThrough || ''} onChange={e=>change('registeredThrough',e.target.value)} aria-describedby="registration-date-help registration-date-error" aria-invalid={Boolean(dateError)} className={inputStyle}/></label>
      </>}
      <div className="flex items-end"><button className="rounded-xl border px-4 py-2 text-sm font-semibold" onClick={()=>{if(serialized==='{}' && sort==='date_newest' && offset===0)return;resetPage();setFilters({});setDateFilter('all_time');setSort('date_newest');}}>Clear filters</button></div>
    </div>
    <p id="registration-date-help" className="mt-3 text-xs leading-5 text-[#6B7280]">Registration dates use Asia/Dubai calendar days, including both selected dates. Last 7 and 30 days include today. Contacts without a registration date appear only in All time; missing names or dates sort last.</p>
    {dateFilter!=='all_time' && !dateError && <p className="mt-2 text-xs text-[#6B7280]">Selected registration dates: {filters.registeredFrom} to {filters.registeredThrough} (Asia/Dubai). These dates are retained when creating a campaign.</p>}
    {dateFilter==='custom' && <p id="registration-date-error" role={dateError?'alert':undefined} className="mt-2 text-sm text-red-700">{dateError}</p>}
    <p className="mt-4 text-xs leading-5 text-[#6B7280]">All selected filters apply together. Only subscribed, unsuppressed contacts are eligible for ordinary marketing; administrators and explicitly designated internal test accounts are excluded. Renewal cancellation can coexist with a current paid period. Missing payment evidence does not establish that a customer is unpaid.</p>
    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error} Counts are unavailable, not zero.</p>}
    {!directory && !error && !dateError && <p role="status" className="py-6 text-sm">Loading audience…</p>}
    {directory && <>
      {!directory.commercialAvailable && <p role="alert" className="mt-4 text-sm text-amber-800">Verified payment reporting is unavailable. Commercial filters are disabled.</p>}
      <div aria-live="polite" className="my-5 flex flex-wrap gap-5 text-sm"><span><strong>{directory.totalActive.toLocaleString()}</strong> active newsletter contacts</span><span><strong>{directory.filteredCount.toLocaleString()}</strong> matching contacts</span><span><strong>{directory.eligibleCount.toLocaleString()}</strong> eligible recipients in this selection</span></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm"><caption className="sr-only">Newsletter contact directory</caption><thead className="bg-[#F8FAFC] text-xs uppercase text-[#6B7280]"><tr>{['Contact','Acquisition / registration','Newsletter status','App membership','Verified commercial status'].map(h=><th key={h} className="p-3">{h}</th>)}</tr></thead><tbody className="divide-y divide-[#E5E7EB]">{directory.rows.map(r=><tr key={r.email}>
        <td className="p-3"><p className="font-semibold">{r.name?.trim() || 'Name not recorded'}</p><p className="mt-1 text-[#6B7280]">{r.email}</p></td>
        <td className="p-3"><p>{r.newsletterSources.join(', ') || 'Source not recorded'}</p><p className="mt-1 text-xs text-[#6B7280]">{formatRegistrationDate(r.registeredAt)}</p></td>
        <td className="p-3">{r.newsletterActive?'Subscribed':'Unsubscribed'}{r.suppressed?' · Suppressed':''}{r.internal?' · Internal':''}<p className="mt-1 text-xs text-[#6B7280]">{r.eligible?'Eligible for marketing':'Excluded from marketing'}</p></td>
        <td className="p-3">{label(r.audienceSegment,membershipFilters)}{r.designations.length>0 && <p className="mt-1 text-xs">{r.designations.map(d=>label(d,membershipFilters)).join(', ')}</p>}</td>
        <td className="p-3">{!r.commercialAvailable?'Unavailable':r.commercial.length?r.commercial.map(c=>label(c,commercialFilters)).join(' · '):r.hasAppAccount?'Unverified':'No verified app subscription'}</td>
      </tr>)}</tbody></table></div>
      {!directory.rows.length && <p className="py-6 text-sm text-[#6B7280]">No contacts match these filters.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"><p>{directory.filteredCount?`${offset+1}–${Math.min(offset+directory.rows.length,directory.filteredCount)} of ${directory.filteredCount}`:'0 matching contacts'}</p><div className="flex gap-4"><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-directory.pageSize))} className="rounded border px-4 py-2 disabled:opacity-40">Previous</button><button disabled={offset+directory.pageSize>=directory.filteredCount} onClick={()=>setOffset(offset+directory.pageSize)} className="rounded border px-4 py-2 disabled:opacity-40">Next</button></div></div>
    </>}
  </section>;
}
