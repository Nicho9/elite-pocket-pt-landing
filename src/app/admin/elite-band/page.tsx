"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { bandOptions, type Stock, type BandOrder } from "@/lib/eliteBandPricing";
import { requestReport,useReport } from "../_components/useReport";
import { displayTime } from "@/lib/admin/dates";

const api="/api/admin/elite-band";
const input="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-base font-normal text-slate-900";
const button="min-h-11 rounded-xl bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-50";
const panel="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7";
const labels={hardware:"Hardware",delivery:"Delivery",fee:"Payment fee"};
export default function BandOrders(){
  const {data,error,retry}=useReport<Stock & {orders:BandOrder[]}>(api);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  async function submit(body:object) {
    setBusy(true);setNotice("");
    try {
      await requestReport(api,undefined,body);
      setNotice("Saved.");
    } catch {setNotice("Check the latest order status below. Review stock and country codes, or retry any pending email.");}
    finally {setBusy(false);retry();}
  }
  function form(e:FormEvent<HTMLFormElement>){e.preventDefault();return new FormData(e.currentTarget);}
  return <main className="min-h-screen bg-slate-50 px-4 py-9 text-slate-900 sm:px-8">
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-widest text-blue-700">Fulfilment</p><h1 className="mt-1 text-3xl font-bold">Elite Band orders</h1></div>
        <Link className="font-bold text-blue-700" href="/admin/finance">Revenue &amp; Costs →</Link>
      </div>
      <p aria-live="polite">{error||notice||(!data?"Loading orders…":"")}</p>
      {error && <button className={button} onClick={retry}>Refresh</button>}
      {data && <>
        <section className={panel}>
          <h2 className="text-xl font-bold">{data.available} available · {data.held} reserved · {data.enabled?"Sales open":"Paused"}</h2>
          <details className="mt-3"><summary className="cursor-pointer font-semibold text-blue-700">Manage stock and destinations</summary>
            <form className="mt-4 grid items-end gap-4 sm:grid-cols-2" onSubmit={e=>{
              const f=form(e);
              void submit({op:"configure",revision:data.revision,on_hand:Number(f.get("count")),enabled:f.has("open"),
                countries:String(f.get("countries")).trim().toUpperCase().split(/[,\s]+/)});
            }}>
              <label>Unsold stock, including reservations<input required type="number" min={data.held} max={10000} className={input} name="count" defaultValue={data.on_hand}/></label>
              <label>Country codes separated by commas, or * for all<input required className={input} name="countries" defaultValue={data.countries.join(", ")}/></label>
              <label><input type="checkbox" defaultChecked={data.enabled} name="open"/> Accept new orders</label>
              <button className={button} disabled={busy}>Save stock settings</button>
            </form>
          </details>
        </section>
        {!data.orders.length && <p>No paid orders yet.</p>}
        {data.orders.map(o=>{
          const key={id:o.id,revision:o.revision}, a=o.delivery.address;
          const waiting=o.state==="paid" && (!o.messages.customer || !o.messages.owner || (o.dispatched_at && !o.messages.dispatch));
          return <article className={panel+" space-y-5 break-words"} key={o.id}>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div><h2 className="text-xl font-bold">{bandOptions[o.sku].name}</h2><p className="text-sm text-slate-600">#{o.id.slice(0,8).toUpperCase()} · {displayTime(o.paid_at)}</p></div>
              <p className="rounded-full bg-slate-100 px-4 py-2 font-semibold capitalize">{o.state} · USD {(o.cents/100).toFixed(2)}</p>
            </div>
            <div className="grid gap-4 leading-6 sm:grid-cols-3">
              <div><b>Customer</b><p>{o.delivery.name}</p><p>{o.email}</p><p>{o.delivery.phone}</p></div>
              <div><b>Deliver to</b><p>{[a.line1,a.line2,a.city,a.state,a.postal_code,a.country].filter(Boolean).join(", ")}</p></div>
              <div><b>App membership</b><p>{o.sku==="member"?"Existing · unchanged":o.state!=="paid"?"Payment review":o.expires_at?"Prepaid until "+displayTime(o.expires_at):"Activation pending"}</p><p className="text-xs text-slate-500">{o.owner_id}</p></div>
            </div>
            {o.dispatched_at?<p className="font-semibold text-emerald-800">Dispatched {displayTime(o.dispatched_at)} {o.tracking && " · "+o.tracking}</p>:
              o.state==="paid" && o.owner_id?<form className="flex flex-wrap items-end gap-4" onSubmit={e=>{
                const f=form(e);
                if(window.confirm("Mark this band as dispatched and email the customer?")) void submit({...key,op:"dispatch",tracking:f.get("tracking")});
              }}><label className="flex-1 basis-56 font-medium">Tracking reference (optional)<input maxLength={100} className={input} name="tracking"/></label>
                <button className={button} disabled={busy}>Mark dispatched</button></form>:<p>Hold for review</p>}
            {waiting && <button disabled={busy} className={button} onClick={()=>submit({...key,op:"retry"})}>Retry activation and pending emails</button>}
            <details><summary className="cursor-pointer font-semibold text-blue-700">Actual costs in USD · {Object.keys(o.costs).length} of 3 recorded</summary>
              <p className="mt-3 text-sm">Use actual costs only. The $80 hardware estimate is excluded. These amounts appear once in Revenue &amp; Costs for the purchase month. Don’t enter them again in the register.</p>
              <form className="mt-4 grid items-end gap-3 sm:grid-cols-4" onSubmit={e=>{
                const f=form(e);
                const costs=Object.fromEntries(Array.from(f.entries()).filter(([,v])=>v!=="").map(([k,v])=>[k,Math.round(Number(v)*100)]));
                void submit({...key,op:"costs",costs});
              }}>
                {(Object.keys(labels) as (keyof typeof labels)[]).map(k=><label key={k}>{labels[k]}
                  <input className={input} type="number" min={0} max={100000} step="0.01" name={k} defaultValue={o.costs[k]==null?"":(o.costs[k]!/100).toFixed(2)}/></label>)}
                <button disabled={busy} className={button}>Save costs</button>
              </form>
            </details>
          </article>;
        })}
      </>}
    </div>
  </main>;
}
