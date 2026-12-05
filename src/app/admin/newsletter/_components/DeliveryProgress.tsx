'use client';
import { useEffect, useMemo, useState } from 'react';
import { createBrowserSupabaseClient } from '@/lib/supabaseClient';
type Report = {
  campaign: { id: string; status: string; kind?: string }; legacy: boolean;
  analytics: Record<string, number>; limitations: string; pageSize: number;
  destinations?: { id: string; destination: string; category: string; events: number; unique_clickers: number }[];
  recipientAnalytics: { emailLogId: string; email: string; status: string; openCount: number; clickCount: number }[];
};
const metrics = [['eligible','Eligible at approval'],['queued','Initially queued'],['pending','Pending'],['processing','Processing'],['retrying','Waiting to retry'],['uncertain','Needs delivery review'],['accepted','Provider accepted'],['delivered','Confirmed delivered'],['deferred','Delivery deferred'],['failed','Failed'],['bounced','Bounced'],['complained','Complaints'],['suppressed','Suppressed'],['unsubscribed','Unsubscribed'],['cancelled','Cancelled before submission'],['opened','Unique recorded openers'],['openEvents','Recorded open events'],['clicked','Unique recorded clickers'],['clickEvents','Recorded click events']] as const;
export default function DeliveryProgress({ draftId }: { draftId: string }) {
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);
  const [report, setReport] = useState<Report | null>(null), [error, setError] = useState(''), [offset, setOffset] = useState(0), [kind, setKind] = useState('production'), [refresh, setRefresh] = useState(0), [busy,setBusy] = useState(false);
  useEffect(() => {
    let active = true, timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const { data, error } = await supabase.auth.getSession(); if (error || !data.session) throw new Error('Sign in again to view delivery results.');
        const response = await fetch(`/api/admin/newsletter/campaigns/${encodeURIComponent(draftId)}/analytics?kind=${kind}&offset=${offset}`, { headers: { Authorization: `Bearer ${data.session.access_token}` }, cache: 'no-store' });
        const body = await response.json(); if (!response.ok || !body.success) throw new Error('Delivery results are unavailable. Counts are not assumed to be zero.');
        if (active) { setReport(body); setError(''); }
      } catch (e) { if (active) { setError(e instanceof Error ? e.message : 'Delivery results unavailable.'); setReport(null); } }
      finally { if (active) timer = setTimeout(load, 5000); }
    }
    void load(); return () => { active = false; clearTimeout(timer); };
  }, [draftId, supabase, offset, kind, refresh]);
  async function control(operation: string) {
    if (!report || !window.confirm(operation === 'cancel' ? 'Cancel all emails not yet submitted? Emails already submitted cannot be recalled. Uncertain deliveries remain protected for review.' : `${operation === 'pause' ? 'Pause' : 'Resume'} this campaign? Requests already submitted may finish.`)) return;
    setBusy(true);
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch(`/api/admin/newsletter/campaigns/${report.campaign.id}/control`, { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type':'application/json' }, body: JSON.stringify({ operation }) });
      if (!response.ok) throw new Error('Could not confirm the campaign change. Refresh before retrying.'); setRefresh(x=>x+1);
    } catch (e) { setError(e instanceof Error ? e.message : 'Campaign control unavailable.'); } finally { setBusy(false); }
  }
  return <section aria-label="Automatic newsletter delivery" className="rounded-3xl border border-[#E5E7EB] bg-white p-5 lg:col-span-2">
    <h2 className="text-xl font-bold">Delivery and engagement</h2>
    <p className="mt-2 text-sm text-gray-600">Delivery continues automatically when this page is closed. Provider acceptance is different from confirmed delivery.</p>
    <label className="mt-3 block text-sm">Results <select value={kind} onChange={e=>{setKind(e.target.value);setOffset(0);}} className="ml-2 rounded border p-2"><option value="production">Production campaign</option><option value="test">Latest isolated test</option></select></label>
    {error && <p role="alert" className="my-4 text-red-700">{error}</p>}
    {!report && !error && <p>Loading delivery results…</p>}
    {report && <>
      <p className="my-3 font-semibold">{report.legacy ? 'Historical campaign' : `Campaign ${report.campaign.status}`}</p>
      {!report.legacy && <><p>{report.analytics.completionPercent}% submission processing complete</p><progress className="w-full" max={100} value={report.analytics.completionPercent} /><p className="text-xs text-gray-600">Completed submission outcomes ÷ initially queued recipients. Uncertain outcomes remain incomplete.</p>
        {['queued','paused'].includes(report.campaign.status) && <div className="my-3 flex gap-3"><button disabled={busy} onClick={()=>control(report.campaign.status==='paused'?'resume':'pause')} className="rounded border px-4 py-2">{report.campaign.status==='paused'?'Resume':'Pause'}</button><button disabled={busy} onClick={()=>control('cancel')} className="rounded border px-4 py-2">Cancel unsent</button></div>}
      </>}
      <div className="my-4 grid grid-cols-2 gap-3 md:grid-cols-4">{(report.legacy ? [['total','Historical queued'],['sent','Legacy accepted'],['failed','Failed'],['opened','Recorded openers'],['clicked','Recorded clickers'],['openEvents','Recorded open events'],['clickEvents','Recorded click events']] : metrics).map(([key,label])=><div key={key} className="rounded-xl bg-gray-50 p-3"><p className="text-xs text-gray-600">{label}</p><p className="text-xl font-bold">{report.analytics[key] === undefined ? 'Unavailable' : report.analytics[key].toLocaleString()}</p></div>)}</div>
      <p className="text-sm text-gray-600">{report.limitations}</p>
      {!!report.destinations?.length && <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><caption className="text-left font-bold">Destination performance (recorded events)</caption><thead><tr><th>Destination</th><th>Category</th><th>Unique clickers</th><th>Total clicks</th></tr></thead><tbody>{report.destinations.map(l=><tr key={l.id}><td className="max-w-md break-all py-2">{l.destination}</td><td>{l.category}</td><td>{l.unique_clickers}</td><td>{l.events}</td></tr>)}</tbody></table></div>}
      {!!report.recipientAnalytics.length && <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><caption className="text-left font-bold">Recipients {offset+1}–{offset+report.recipientAnalytics.length} of {report.analytics.total}</caption><thead><tr><th>Email</th><th>Submission status</th><th>Recorded opens</th><th>Recorded clicks</th></tr></thead><tbody>{report.recipientAnalytics.map(r=><tr key={r.emailLogId}><td className="py-2">{r.email}</td><td>{r.status}</td><td>{r.openCount}</td><td>{r.clickCount}</td></tr>)}</tbody></table><div className="mt-3 flex gap-4"><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-100))}>Previous recipients</button><button disabled={offset+report.recipientAnalytics.length>=report.analytics.total} onClick={()=>setOffset(offset+100)}>Next recipients</button></div></div>}
    </>}
  </section>;
}
