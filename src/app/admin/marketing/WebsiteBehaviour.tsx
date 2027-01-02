"use client";

import { useState, type ReactNode } from "react";
import { pageNames, pageJourney, sectionNames, webinar, type Device, type Journey, type Page } from "@/lib/marketing/behaviour";
import type { WebsiteReport } from "@/lib/marketing/behaviourReport";
import { lessons } from "../../vip-webinars/_components/blueprintCourse";
import { useReportSection } from "./useReportSection";
import s from "./WebsiteBehaviour.module.css";

const titles = {
  membership:"App membership purchase", vip:"VIP application", challenge:"Six-week purchase",
  analysis:"Analysis registration", webinar:"Masterclass registration", invitation:"VIP purchase",
};
const fields = {device:"Device",country:"Country",source:"Traffic source",campaign:"Campaign",ad:"Ad ID"};
const date = (offset:number) => new Date(Date.now()+14400000-offset*86400000).toISOString().slice(0,10);
const when = (time:string|null|undefined) => time ? new Date(time).toLocaleString("en-GB",{
  timeZone:"Asia/Dubai", day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",
}) : "Unavailable";
const percent = (n:number,d:number) => d ? Number((100*n/d).toFixed(1))+"%" : "—";
const pretty = (name:string) => name.replaceAll("-"," ").replace(/^./,v=>v.toUpperCase());
type Result = {state:"disabled"|"limit"} | {state:"history";coverageFrom:string}
  | {state:"ok";report:WebsiteReport;partial:boolean;coverageFrom:string};

function Table({columns,rows,empty="No recorded activity"}:{columns:string[];rows:ReactNode[][];empty?:string}) {
  return rows.length ? <div className={s.scroll} tabIndex={0}><table>
    <thead><tr>{columns.map(c=><th key={c} scope="col">{c}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{row.map((value,j)=>
      <td key={j}>{value}</td>)}</tr>)}</tbody>
  </table></div> : <p>{empty}</p>;
}

function ClickMap({report,device}:{report:WebsiteReport;device:Device}) {
  // Nearby cells can overlap at phone widths. Combine their counts for display only.
  const clusters: WebsiteReport["locations"] = [];
  for (const point of report.locations) {
    const neighbour = clusters.find(p => p.device === point.device && p.section === point.section
      && Math.abs(p.x - point.x) <= (point.device === "mobile" ? 3 : 1) && Math.abs(p.y - point.y) <= 5);
    if (neighbour) neighbour.hits += point.hits;
    else clusters.push({...point});
  }
  const points = clusters.filter(p => p.device === device);
  const sections = sectionNames.filter(name => points.some(p=>p.section===name));
  const max = Math.max(1,...clusters.map(p=>p.hits));
  return <figure data-map={device}>
    <figcaption>{pretty(device)} <span>{points.reduce((n,p)=>n+p.hits,0)} mapped clicks</span></figcaption>
    {!points.length && <p>No mapped clicks for this selection</p>}
    {sections.map(section=>{
      const inSection = points.filter(p=>p.section===section);
      return <div key={section} className={s.strip}>
        <span>{pretty(section)}</span>
        <div className={s.grid} style={{width:device==="mobile"?"54%":"100%"}}>
          {inSection.map(p=><span key={p.x+"/"+p.y} title={p.hits+" clicks"}
            style={{left:(p.x+.5)*5+"%",top:(p.y+.5)*5+"%",width:18+14*Math.sqrt(p.hits/max),
              background:p.hits/max>.67?"#ff763e":p.hits/max>.34?"#ffca47":"#86e6e0"}}>
            {p.hits}</span>)}
        </div>
      </div>;
    })}
  </figure>;
}

function Flow({labels,values,anonymous=false}:{labels:string[];values:(number|null)[];anonymous?:boolean}) {
  return <div className={s.flow}>{labels.map((name,i)=>{
    const value=values[i], previous=values[i-1], first=values[0] || 0;
    return <div key={name}>
      <span>{name}</span>
      <strong>{value ?? "—"}</strong>
      <div className={s.bar}><div style={{width:(value && first?value/first*100:0)+"%"}}/></div>
      <small>{value===null?"Verification unavailable":!i?(anonymous?"Page loads":"Distinct visitors"):previous && previous >= value ?
        percent(value,previous)+" advanced · "+(previous-value)+" lost ("+percent(previous-value,previous)+")":"Rate unavailable"}</small>
    </div>;
  })}</div>;
}

function Breakdown({report:r,page}:{report:WebsiteReport;page:string}) {
  const [target,setTarget] = useState<Journey>(pageJourney(page as Page) ?? "membership");
  const f = r.funnels.find(row=>row.journey===target)!;
  const steps = r.steps.find(row=>row.journey===target)!;
  const paired = ({visitors,total}:{visitors:number;total:number}) => visitors+" / "+total;
  return <>
    <div className={s.stats}>
      {[["Visits",r.total],["Identifiable visitors",r.visitors],["Control clicks",r.clicks],
        ["Ad ID known",percent(r.attributed,r.total)],["Ad ID unknown",r.total-r.attributed]].map(([label,value])=>
        <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </div>
    <section>
      <div className={s.line}><h3>Conversion funnel</h3>
        <select aria-label="Conversion outcome" value={target} onChange={e=>setTarget(e.target.value as Journey)}>
          {r.funnels.map(row=><option key={row.journey} value={row.journey}>{titles[row.journey]}</option>)}
        </select>
      </div>
      {r.anonymous>0 && <>
        <h4>Anonymous visits · same page</h4>
        <Flow anonymous labels={["Page loads","CTA clicked","Form or checkout started"]}
          values={[r.anonymous,steps.cta,steps.start]}/>
        {steps.inline>0 && <Flow anonymous labels={["Page loads","Form started","CTA clicked"]}
          values={[r.anonymous,steps.inline,steps.inlineSubmit]}/>}
        <p>One count per step per page load. Following a link ends this path. Registrations and purchases cannot be matched to anonymous visits.</p>
      </>}
      <h4>Consented visitors · across pages</h4>
      <Flow labels={["Selected page","CTA clicked","Form or checkout started","Verified outcome"]}
        values={[r.visitors,f.cta,f.start,f.unavailable?null:f.verified]}/>
      {f.inline>0 && <>
        <h4>Form started before the CTA</h4>
        <Flow labels={["Selected page","Form started","CTA clicked","Verified outcome"]}
          values={[r.visitors,f.inline,f.inlineSubmit,f.unavailable?null:f.inlineVerified]}/>
      </>}
      <p>Each path counts a browser once per step. Rates use the previous step. A returning visitor can take both paths.
        Starts count the first form input or an explicit checkout start. Stripe clicks count attempts, including incomplete forms.</p>
      <div className={s.outcomes}>
        {r.funnels.map(row=><button type="button" key={row.journey} onClick={()=>setTarget(row.journey)} aria-pressed={target===row.journey}>
          {titles[row.journey]} <b>{row.unavailable?"Unavailable":row.anyVerified}</b>
        </button>)}
        <div>Completed diaries <b>{r.funnels.find(row=>row.journey==="analysis")?.diary}</b></div>
      </div>
      <p>Verified visitors include those missing an intermediate step. A checkout return or store click alone never confirms payment.</p>
      <p>For records independent of tracking choices, see <a href="?section=webinars">Webinars</a> for registrations and saved progress,
        {" "}<a href="?section=overview">Overview</a> for subscriptions and <a href="?section=revenue">Revenue</a> for payments.</p>
    </section>
    <section>
      <h3>Click maps</h3>
      <p>Each band represents a section with clicks. Dots group nearby clicks on a 20 × 20 grid within that section. Forms, private controls and keyboard clicks have no plotted position.</p>
      <div className={s.maps}><ClickMap report={r} device="mobile"/><ClickMap report={r} device="desktop"/></div>
      <h4>Store and payment clicks</h4>
      <Table columns={["Destination","Visitors","Clicks"]} rows={r.outbound.map((item,i)=>
        [["Apple App Store","Google Play","Stripe"][i],item.visitors,item.total])}/>
    </section>
    {page===webinar && <section>
      <h3>Lesson engagement</h3>
      <p>Visitors / events. Watched requires the entire lesson video. Completion requires a successful progress save. Repeat submissions count after the first in this window.</p>
      <Table columns={["Lesson","Opened","Watched","Quiz opened","Submitted","Passed","Completed","Repeats"]}
        rows={r.lessons.map((row,i)=>[(i+1)+" · "+lessons[i].label,...row.map((c,j)=>
          i>=5 && [2,3,4,6].includes(j) && !c.total?"No quiz":paired(c))])}/>
    </section>}
    <section>
      <h3>Video playback</h3>
      <p>Visitors / events. Milestones use unique media time played in each player. Skipping ahead or replaying the same segment adds no extra coverage.</p>
      <Table columns={["Section / player · position","Manual","Autoplay","25%","50%","75%","Complete","Errors"]}
        rows={r.videos.map(v=>[pretty(v.name),...v.counts.map(paired)])} empty="No video events recorded"/>
    </section>
    <div className={s.split}>
      <section>
        <h3>Scroll depth and exits</h3>
        <p>Furthest viewport edge reached, including jumps to pricing.</p>
        {[25,50,75,100].map((level,i)=><div key={level} className={s.depth}>
          <b>{level}%</b><div className={s.bar}><div style={{width:percent(r.depth[i],r.total)}}/></div>
          <span>{r.depth[i]} visits</span></div>)}
        <Table columns={["Section","Visitors","Views","Exits"]} rows={r.sections.map(item=>
          [pretty(item.name),item.visitors,item.total,item.exits])}/>
      </section>
      <section>
        <h3>Buttons and links</h3>
        <p>Position distinguishes controls within each section.</p>
        <Table columns={["Section / control · position","Visitors","Clicks"]} rows={r.controls.map(item=>
          [pretty(item.name),item.visitors,item.total])}/>
      </section>
    </div>
    <section>
      <h3>Traffic and attribution</h3>
      <p>Anonymous UAE visits use recognised campaign and ad IDs from the landing link. UK anonymous counts exclude advertising tags.
        {" "}{r.matched} of {r.total} visits matched an EPPT touchpoint. {r.total-r.sourced} have unknown source.
        {page==="/" || page==="pricing" ? " "+r.pricingEntries+" direct pricing entries." : ""} Exit observed for {r.exits} visits.</p>
      <Table columns={["Source","Campaign","Ad ID","Visitors","Visits"]}
        rows={r.attribution.map(a=>[a.source,a.campaign,a.ad,a.visitors,a.total])}/>
    </section>
  </>;
}

export default function WebsiteBehaviour({getToken}:{getToken:()=>Promise<string>}) {
  const initial = { page:"/",from:date(6),to:date(0),device:"",country:"",source:"",campaign:"",ad:"" };
  const [draft,setDraft] = useState(initial);
  const [applied,setApplied] = useState(initial);
  const state = useReportSection<Result>("/api/admin/marketing/behaviour?"+new URLSearchParams(applied),getToken,true);
  const result = state.selectionChanged ? null : state.data;
  const report = result?.state==="ok" ? result.report : null;
  return <div className={s.report}>
    <div className={s.line}><h2>Website behaviour &amp; funnels</h2>
      <button type="button" onClick={state.refresh}>Refresh</button></div>
    <form onSubmit={e=>{e.preventDefault();setApplied(draft);}}>
      <label className={s.page}>Page<select aria-label="Page" value={draft.page} onChange={e=>setDraft({...initial,from:draft.from,to:draft.to,page:e.target.value})}>
        {Object.entries(pageNames).map(([path,name])=><option key={path} value={path}>{name}</option>)}
      </select></label>
      {(["from","to"] as const).map(key=><label key={key}>{pretty(key)} · Dubai
        <input type="date" required value={draft[key]} min={key==="to"?draft.from:undefined} max={key==="from"?draft.to:date(0)}
          onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}
      {(Object.keys(fields) as (keyof typeof fields)[]).map(key=><label key={key}>{fields[key]}
        <select aria-label={fields[key]} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}>
          <option value="">All</option>
          {[...new Set([...(key==="device"?["mobile","desktop"]:report?.options[key]??[]),draft[key]])].filter(Boolean).map(value=>
            <option key={value} value={value}>{value==="ZZ"?"Unknown":value}</option>)}
        </select></label>)}
      <button type="submit">Apply filters</button>
    </form>
    {state.failed && <p role="alert">Report unavailable. {result?"Showing the last successful result.":"No counts available."}</p>}
    {state.loading && <p role="status">Loading website activity…</p>}
    {result && <h3>{pageNames[applied.page as keyof typeof pageNames]} · {applied.from} – {applied.to}</h3>}
    {result?.state==="disabled" && <p>Website behaviour tracking is off. Counts are unavailable.</p>}
    {result?.state==="history" && <p>This period predates available tracking. Coverage starts {when(result.coverageFrom)} Dubai.</p>}
    {result?.state==="limit" && <p>Too many events to report accurately. Choose a shorter date range.</p>}
    {result?.state==="ok" && <>
      <p>{!state.failed && "Tracking enabled · "}{result.partial?"Partial coverage from "+when(result.coverageFrom)+" Dubai":"Within retained coverage"}
        {result.report.last && " · Last consented activity "+when(result.report.last)+" Dubai"} · Updated {when(state.retrievedAt)} Dubai</p>
      {result.report.total===0 && <p>No visits recorded for this selection.</p>}
      <p>{result.report.anonymous} anonymous visits included. Visits and event totals include eligible public page counts from 2 January 2027.
        Visitor columns count only identifiable, consented browsers over 30 days. See <a href="?section=traffic">Website traffic</a> for aggregate audience statistics.</p>
      <Breakdown key={applied.page} report={result.report} page={applied.page}/>
    </>}
  </div>;
}
