import { journeys, lessonSection, videoKinds, type Batch, type Journey,
  type Signal, type pageNames } from "./behaviour";

export type Row = Omit<Batch, "test"> & {
  visitor: string; recorded: string; country: string; source: string; campaign: string; ad: string;
};
export type Outcome = Journey | "diary";
export type Fact = { visitor: string; kind: Outcome; at: string; ref?: string | null };
export type Source = { first: string | null; last: string | null; batches: Row[]; facts: Fact[] };
export type Filters = {
  page: keyof typeof pageNames; device: string; country: string; source: string; campaign: string; ad: string;
};
type Visit = Omit<Row,"events"> & { time: number; events: (Signal & { time: number })[] };
const dimensions = ["device","country","source","campaign","ad"] as const;
const unique = <T>(items: T[]) => new Set(items).size;
const byTime = (a: { time: number }, b: { time: number }) => a.time - b.time;

function group<T>(items: T[], key: (i: T) => string) {
  const groups = new Map<string,T[]>();
  for (const item of items) {
    const name = key(item);
    const values = groups.get(name) ?? [];
    values.push(item);
    groups.set(name, values);
  }
  return Array.from(groups, ([name, values]) => ({ name, values }));
}
function visitsOf(rows: Row[]): Visit[] {
  return group(rows, r => r.visitor + "/" + r.visit).flatMap(({values}) => {
    values.sort((a,b) => a.seq - b.seq);
    const first = values[0];
    if (first.seq !== 0 || first.events[0]?.kind !== "view") return [];
    const events = values.flatMap(b => b.events.map(e => ({
      ...e, time: Date.parse(b.recorded) - (e.ago ?? 0),
    })));
    return [{ ...first, events, time: events[0].time }];
  }).sort(byTime);
}

type Daily = Pick<Row, typeof dimensions[number]> & {metric:string; n:number};
export function websiteReport(source: Source, filters: Filters, unavailable: Journey[] = [], daily: Daily[] = []) {
  if (source.batches.length > 20000) throw Error("Choose a shorter reporting window");
  const visits = visitsOf(source.batches);
  const pricing = filters.page === "pricing";
  const all = visits.filter(v => pricing ? v.page === "/" && v.events.some(e =>
    e.kind === "section" && e.section === "pricing") : v.page === filters.page);
  const options = Object.fromEntries(dimensions.map(key => [key, [...new Set(all.map(v => v[key]))].sort()])) as Record<typeof dimensions[number], string[]>;
  const selected = all.filter(v => dimensions.every(key => !filters[key] || filters[key] === v[key]));
  const metrics = selected.flatMap(v => v.events.map(e => ({ ...e, visitor: v.visitor, visit: v.visit, device: v.device })));
  const count = (list: {visitor:string}[]) => ({ visitors: unique(list.map(e => e.visitor)), total: list.length });
  const clicks = metrics.filter(e => e.kind === "click");
  const locations = group(clicks.filter(e => e.x != null), e => [e.device,e.section,e.x,e.y].join("/"))
    .map(({values}) => {
      const {device,section,x,y} = values[0];
      return { device,section,x:x!,y:y!,hits:values.length };
    });
  const label = (e: Signal) => e.section + " / " + e.control + " · " + e.slot;
  const controls = group(clicks, label).map(({ name,values }) => ({name,...count(values)}))
    .sort((a,b) => b.total - a.total);
  const sections = group(metrics.filter(e => e.kind === "section" || e.kind === "exit"), e => e.section)
    .map(({name,values}) => ({ name, ...count(values.filter(e => e.kind === "section")),
      exits: unique(values.filter(e => e.kind === "exit").map(e => e.visit)) }));
  const video = metrics.filter(e => (videoKinds as readonly string[]).includes(e.kind));
  const videos = group(video, label).map(({name,values}) => ({
    name, counts: videoKinds.map(k => count(values.filter(e => e.kind === k))),
  }));
  const lessons = Array.from({length:7}, (_,i) => {
    const events = metrics.filter(e => e.section === lessonSection(i+1));
    const tally = (kind: Signal["kind"]) => count(events.filter(e => e.kind === kind));
    const attempts = group(events.filter(e => e.kind === "submitted"), e => e.visitor);
    return [tally("opened"), count(events.filter(e => e.control === "lesson-video" && e.kind === "complete")),
      tally("quizOpen"), tally("submitted"), tally("passed"), tally("completed"),
      count(attempts.flatMap(a => a.values.slice(1)))];
  });
  const attribution = group(selected, v => JSON.stringify([v.source,v.campaign,v.ad]))
    .map(({values}) => {
      const {source,campaign,ad} = values[0];
      return {source,campaign,ad,...count(values)};
    }).sort((a,b) => b.total - a.total);

  // Group across subsequent pages, anchored to the selected visit's acquisition.
  // Inline forms can start before the submit CTA. Show that order separately.
  const byVisitor = new Map(group(visits, v => v.visitor).map(g => [g.name,g.values]));
  const receipts = new Map(group(source.facts, f => f.visitor).map(g => [g.name,g.values]));
  const anchors = new Set(selected);
  const paths = group(selected, v => v.visitor).map(({name}) => {
    const history = byVisitor.get(name)!;
    const windows = history.flatMap((v,index) => {
      if (!anchors.has(v)) return [];
      const offset = pricing ? v.events.find(e => e.kind === "section" && e.section === "pricing")!.time : v.time;
      const end = history.slice(index+1).find(next => next.touch && next.touch !== v.touch)?.time ?? Infinity;
      const activity = history.slice(index).filter(next => next.time < end)
        .flatMap(next => next.events).filter(e => e.time >= offset && e.time < end).sort(byTime);
      const outcomes = (receipts.get(name) ?? []).filter(f => Date.parse(f.at) >= offset && Date.parse(f.at) < end);
      return [{activity,outcomes}];
    });
    return windows;
  });
  const funnels = journeys.map(journey => {
    let cta = 0, start = 0, verified = 0, inline = 0, inlineSubmit = 0, inlineVerified = 0;
    let anyVerified = 0, diary = 0, completed = 0;
    for (const windows of paths) {
      const steps = windows.map(({activity,outcomes}) => {
        const relevant = activity.filter(e => e.journey === journey);
        const hit = relevant.findIndex(e => e.kind === "click");
        const form = relevant.findIndex(e => e.kind === "start");
        const direct = form >= 0 && (hit < 0 || form < hit);
        const outcome = outcomes.filter(f => f.kind === journey);
        const last = relevant[direct ? hit : form];
        const converted = last && outcome.some(f => Date.parse(f.at) >= last.time);
        const finished = journey === "analysis" && outcomes.some(f => f.kind === "diary");
        return {hit: hit >= 0, form: form >= 0, direct, converted, finished, any: !!outcome.length};
      });
      if (steps.some(s => s.hit && !s.direct)) cta++;
      if (steps.some(s => s.hit && s.form && !s.direct)) start++;
      if (steps.some(s => s.hit && s.form && !s.direct && s.converted)) verified++;
      if (steps.some(s => s.direct)) inline++;
      if (steps.some(s => s.direct && s.hit)) inlineSubmit++;
      if (steps.some(s => s.direct && s.hit && s.converted)) inlineVerified++;
      if (steps.some(s => s.any)) anyVerified++;
      if (steps.some(s => s.finished)) diary++;
      if (steps.some(s => s.finished && s.converted && s.form && s.hit)) completed++;
    }
    return { journey, cta, start, verified, inline, inlineSubmit, inlineVerified,
      anyVerified, diary, completed, unavailable: unavailable.includes(journey) };
  });
  const report = {
    anonymous:0,
    steps:journeys.map(journey => ({journey,cta:0,start:0,inline:0,inlineSubmit:0})),
    first:source.first, last:source.last, options, ...count(selected), sections, controls,
    clicks:clicks.length, locations, videos, lessons, attribution, funnels,
    pricingEntries:selected.filter(v => v.events.some(e => e.kind === "pricingEntry")).length,
    attributed:selected.filter(v => v.ad !== "unknown").length,
    sourced:selected.filter(v => v.source !== "unknown").length,
    matched:selected.filter(v => v.touch).length,
    exits:unique(metrics.filter(e => e.kind === "exit").map(e => e.visit)),
    depth:[25,50,75,100].map(limit => selected.filter(v =>
      v.events.some(e => e.kind === "depth" && e.depth! >= limit)).length),
    outbound:["apple","google","stripe"].map(id => ({ id, ...count(clicks.filter(e => e.control === id)) })),
  };

  // Mix additive counts only. No invented visitors, identity joins or conversion credit.
  for (const k of dimensions) options[k] = [...new Set([...options[k], ...daily.map(d=>d[k])])].sort();
  const totals = new Map<string,number>();
  const tags = new Map(attribution.map(a=>[JSON.stringify([a.source,a.campaign,a.ad]),a]));
  const points = new Map(locations.map(p=>[[p.device,p.section,p.x,p.y].join("/"),p]));
  for (const row of daily) {
    if (!dimensions.every(k=>!filters[k] || row[k]===filters[k])) continue;
    const {metric,n,device,source,campaign,ad} = row;
    if (!Number.isSafeInteger(n) || n<1) throw Error("Invalid daily total");
    if (metric==="view") {
      report.anonymous+=n;
      report.total+=n;
      if (ad!=="unknown") report.attributed+=n;
      if (source!=="unknown") report.sourced+=n;
      const id=JSON.stringify([source,campaign,ad]);
      const a=tags.get(id) ?? {source,campaign,ad,visitors:0,total:0};
      a.total+=n;
      tags.set(id,a);
    } else if (metric.startsWith("point/")) {
      const [,section,x,y]=metric.split("/");
      const id=[device,section,x,y].join("/");
      const p=points.get(id) ?? {device,section:section as Signal["section"],x:+x,y:+y,hits:0};
      p.hits+=n;
      points.set(id,p);
    } else totals.set(metric,(totals.get(metric) ?? 0)+n);
  }
  report.attribution=[...tags.values()].sort((a,b)=>b.total-a.total);
  report.locations=[...points.values()];
  const add = (key:string) => totals.get(key) ?? 0;
  report.pricingEntries+=add("pricingEntry");
  report.depth=report.depth.map((n,i)=>n+add("depth/"+((i+1)*25)));
  for (const step of report.steps) for (const key of ["cta","start","inline","inlineSubmit"] as const)
    step[key]=add(key+"/"+step.journey);
  for (const [key,n] of totals) {
    const [kind,section,control,slot,event]=key.split("/");
    const name=section+" / "+control+" · "+slot;
    if (kind==="section" || kind==="exit") {
      let item=sections.find(s=>s.name===section);
      if (!item) sections.push(item={name:section,visitors:0,total:0,exits:0});
      if (kind==="section") item.total+=n;
      else { item.exits+=n; report.exits+=n; }
    } else if (kind==="click") {
      let item=controls.find(c=>c.name===name);
      if (!item) controls.push(item={name,total:0,visitors:0});
      item.total+=n;
      report.clicks+=n;
      const store=report.outbound.find(s=>s.id===control);
      if (store) store.total+=n;
    } else if (kind==="video") {
      let item=videos.find(v=>v.name===name);
      if (!item) videos.push(item={name,counts:videoKinds.map(()=>({visitors:0,total:0}))});
      item.counts[videoKinds.findIndex(k=>k===event)].total+=n;
    }
  }
  controls.sort((a,b)=>b.total-a.total);
  return report;
}
export type WebsiteReport = ReturnType<typeof websiteReport>;
