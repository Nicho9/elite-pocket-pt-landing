import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");
const css = new Proxy({}, { get: (_, key) => String(key) });

// Exercise the real presentation and event handlers with isolated synthetic data.
// No credentials, production customers, database calls or browser sessions are used.
function load(file, imports, fetch, globals = {}) {
  const dashboard=file.endsWith("page.tsx");
  if(dashboard){
    const react=imports.react;
    imports["../../../lib/marketing/navigation"]={useMarketingNavigation(){
      const [navigation,updateNavigation]=react.useState({section:"overview"});
      return {navigation,updateNavigation};
    }};
    imports["./WebsiteBehaviour"]=()=>null;
    imports["./MarketingDirectorRecommendations"]=()=>null;
    imports["./AnalysisPanel"]={default:()=>null,analysisUrl:"/api/admin/marketing/analysis"};
    imports["./useReportSection"]=load(file.replace("page.tsx","useReportSection.tsx"),imports,fetch);
  }
  imports["./OrganicSocial"]=()=>null;
  imports["./PaidAdvertising"]=function PaidAdvertisingFixture(){return null;};
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const loaded = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loaded, exports: loaded.exports, AbortController, AbortSignal, URL, URLSearchParams, Request, Response, fetch, ...globals,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`);
      return imports[name];
    },
  });
  if(dashboard){const inner=()=>loaded.exports.default().props.children.type();return {default:inner};}
  if(file.endsWith("useReportSection.tsx"))return loaded.exports;
  return loaded.exports;
}

function driver(create) {
  const slots = [];
  let cursor = 0, effects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const hooks = {
    ...React,
    useState(initial) {
      const i = cursor++;
      slots[i] ??= { value: typeof initial === "function" ? initial() : initial };
      return [slots[i].value, value => { slots[i].value = typeof value === "function" ? value(slots[i].value) : value; }];
    },
    useRef(initial) { const i = cursor++; slots[i] ??= { current: initial }; return slots[i]; },
    useCallback(callback, deps) {
      const i = cursor++;
      if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: callback };
      return slots[i].value;
    },
    useEffect(callback, deps) {
      const i = cursor++;
      if (!slots[i] || !same(slots[i].deps, deps)) {
        const previous = slots[i]; slots[i] = { deps };
        effects.push(() => { previous?.cleanup?.(); slots[i].cleanup = callback(); });
      }
    },
  };
  const component = create(hooks);
  return {
    render(props = {}) { cursor = 0; effects = []; const tree = component(props); effects.forEach(fn => fn()); return tree; },
    async settle() { await new Promise(setImmediate); },
  };
}
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(n => nodes(n, predicate));
  if (!React.isValidElement(tree) || tree.props.hidden) return [];
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props.children, predicate)];
}
function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join(" ").replace(/\s+/g, " ");
  if (React.isValidElement(tree)) return tree.props.hidden ? "" : text(tree.props.children);
  return tree == null || typeof tree === "boolean" ? "" : String(tree);
}
const button = (tree, label) => {
  const button=nodes(tree,n=>n.type==="button"&&text(n).trim()===label)[0];
  if(button)return button;
  const select=nodes(tree,n=>n.type==="select"&&n.props["aria-label"]==="Acquisition report")[0];
  const option=nodes(select,n=>n.type==="option"&&text(n).trim()===(label==="Revenue"?"Payment attribution":label))[0];
  return option&&{props:{onClick:()=>select.props.onChange({target:{value:option.props.value}})}};
};
const token = async () => "synthetic-admin";

const time = "2026-12-10T08:00:00.000Z";
const campaignId = "10000000-0000-4000-8000-000000000001";
const funnelData = Object.fromEntries(["recorded_touchpoints", "observed_sessions", "unique_leads", "newsletter_leads", "webinar_leads", "apple_store_clicks", "google_play_clicks", "likely_app_registrations", "confirmed_paying_customers", "likely_paying_customers", "unattributed_paying_customers"].map(k => [k, 0]));
funnelData.schema_version = 1;
const acquisitionData = { schema_version: 1, individual_capture_configured: false, status: { enabled: false, acquisition_start_at: null }, campaigns: [{ campaign_id: campaignId, name: "Synthetic campaign", platform: "newsletter", recorded_touchpoints: 0, observed_sessions: 0 }], sources: [], recorded_touchpoints: 0, observed_sessions: 0, aggregate_campaign_requests: 0, aggregate_campaigns: [], archived_recorded_touchpoints: 0, archived_campaigns: [], archived_sources: [] };
const commercialData = { schema_version: 1, last_successful_sync: time, customer_metrics: [], campaign_metrics: [], monetary_metrics: [], archived_campaign_metrics: [], archived_values_refund_adjusted_after_expiry: false, unknown_monetary_values: 0, unknown_refund_status: 0 };
const payloads = { acquisition: acquisitionData, funnel: funnelData, commercial: commercialData, historical: { app_store_clicked: 0, google_play_clicked: 0, lead_registration_observations: 0, app_registered: 0 }, operations: { schema_version: 1, collection_enabled: false, commercial_sync_status: "disabled", last_successful_sync: null, unknown_payment_values: 0, unknown_refund_status: 0, checked_at: time }, scheduler: { schema_version: 1, jobs: [] } };
const names = { acquisition: "marketing_acquisition_report_v1", funnel: "marketing_acquisition_funnel_v1", commercial: "marketing_commercial_report_v1", historical: "marketing_historical_funnel_v1", operations: "marketing_operational_health_v1", scheduler: "marketing_scheduler_health_v1" };
function api({ fail, auth } = {}) {
  const calls = [];
  const route = load("app/api/admin/marketing/report/route.ts", {
    "../../newsletter/auth": { requireNewsletterAdmin: async () => auth ?? {} },
    "../../../../../lib/marketing/server": { createMarketingClient: () => ({ rpc(name, args) {
      calls.push({ name, args }); return { abortSignal: async () => {
        if (name === fail) throw new Error("Synthetic RPC outage");
        return { data: payloads[Object.keys(names).find(k => names[k] === name)], error: null };
      } };
    } }) },
  }, undefined, { process: { env: { MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED: "false" } } });
  return { calls, get: query => route.GET(new Request("http://local/api/admin/marketing/report" + query)) };
}

test("report sections call only existing read RPCs; Dubai inclusive dates become exclusive UTC boundaries", async () => {
  for (const [from, to, start, end] of [
    ["2026-12-10", "2026-12-10", "2026-12-09T20:00:00.000Z", "2026-12-10T20:00:00.000Z"],
    ["2024-02-29", "2024-02-29", "2024-02-28T20:00:00.000Z", "2024-02-29T20:00:00.000Z"],
    ["2026-12-31", "2027-01-01", "2026-12-30T20:00:00.000Z", "2027-01-01T20:00:00.000Z"],
  ]) {
    const a = api(); const response = await a.get(`?section=funnel&from=${from}&to=${to}&campaign=${campaignId}`);
    assert.equal(response.status, 200);assert.equal(a.calls.length, 1);assert.equal(a.calls[0].name, names.funnel);
    assert.deepEqual(JSON.parse(JSON.stringify(a.calls[0].args)), { p_from: start, p_to: end, p_campaign_id: campaignId });
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("vary"), "Authorization, Cookie");
    const r = await response.json(); assert.equal(r.data.observed_sessions, 0); assert.ok(Number.isFinite(Date.parse(r.retrieved_at)));
  }
  for (const section of Object.keys(names).filter(k => k !== "funnel")) {
    const a=api();const r=await (await a.get("?section="+section)).json();assert.equal(a.calls.length,1);assert.equal(a.calls[0].name,names[section]);assert.equal(a.calls[0].args,undefined);
    assert.equal(r.section,section);if(section==="acquisition")assert.equal(r.data.individual_capture_configured,false);
  }
});

test("unsupported filters, invalid dates/campaigns and administrator failures make no reporting calls", async () => {
  for (const query of ["?section=missing", "?section=commercial&from=2026-12-10", "?section=acquisition&campaign="+campaignId, "?section=funnel&from=2026-02-29", "?section=funnel&to=2026-02-30", "?section=funnel&from=2026-12-11&to=2026-12-10", "?section=funnel&campaign=invalid"]) {
    const a=api();assert.equal((await a.get(query)).status,400);assert.equal(a.calls.length,0);
  }
  const a=api({auth:{error:new Response(null,{status:403})}});assert.equal((await a.get("?section=commercial")).status,403);assert.equal(a.calls.length,0);
});

test("a failed acquisition RPC cannot block an independent commercial read; legacy default contract stays intact", async () => {
  const a=api({fail:names.acquisition});assert.equal((await a.get("?section=acquisition")).status,503);
  assert.equal((await a.get("?section=commercial")).status,200);
  const old=api();const body=await (await old.get("?from=2026-12-10")).json();
  assert.equal(body.schema_version,1);assert.equal(body.commercial.last_successful_sync,time);
  assert.equal(body.funnel.observed_sessions,0);assert.equal(body.commercial_attribution_status,"available");
  assert.deepEqual(body.historical_funnel,payloads.historical);assert.equal(body.section,undefined);assert.equal(body.retrieved_at,undefined);
  assert.equal(old.calls.length,6);assert.equal(old.calls.filter(c=>c.args!==undefined).length,1);
});

const business={as_of:time,accounts:{paying:2,registered:5,with_access:0,excluded:0},contacts:{unique_contacts:8,without_app_accounts:3},newsletter:{all_newsletter_contacts:7,lead_only:3,accepted:20},consultation_acquisition:{clients:2,subsequent_app_registrations:1,subsequent_registrations_currently_paying:0},acquisition_sources:[{source:"",registrations:1,paying_customers:0,accounts_with_access:0}],channel_performance:[]};
test("business refresh failures stay visible across summaries, preserve snapshot time and do not block unsupported measurements", async()=>{
  let fail=false;const d=driver(hooks=>load("app/admin/marketing/BusinessOverview.tsx",{react:hooks,"react/jsx-runtime":jsx,"./NewsletterReport":()=>null,"./ActivityReport":()=>null},async()=>fail?new Response(null,{status:503}):Response.json(business)).default);
  const props={getToken:token,revision:0,section:"overview",onNavigate:()=>{}};d.render(props);await d.settle();let tree=d.render(props);
  fail=true;button(tree,"Refresh business snapshot").props.onClick();d.render(props);await d.settle();
  for(const section of ["overview","customers","leads","acquisition"]){tree=d.render({...props,section});assert.match(text(tree),/previous business snapshot/);assert.match(text(tree),/10\/12\/2026, 12:00:00/);}
  assert.match(text(d.render({...props,section:"customers"})),/Accounts with app access 0/);
  tree=d.render({...props,section:"acquisition"});assert.match(text(tree),/Unknown 1 0/);
  tree=d.render({...props,section:"advertising"});assert.equal(tree.type.name,"PaidAdvertisingFixture");
  assert.equal(tree.props.getToken,token);
  assert.doesNotMatch(text(tree),/Loading business|reporting is currently unavailable/);
});

const client={auth:{getSession:async()=>({data:{session:{access_token:"synthetic-admin"}}})}};
function pageDriver(handler){
  const requests=[];
  const d=driver(hooks=>load("app/admin/marketing/page.tsx",{
    react:hooks,"react/jsx-runtime":jsx,"./BusinessOverview":()=>null,"./CustomerJourneys":()=>null,"./TrafficAnalytics":()=>null,"./ActivityReport":()=>null,
    "../_components/useAdminAccess":{useAdminAccess:options=>{assert.equal(options.preserveNewsletterEditor,true);return{status:"authorized",client};}},
    "../_components/ManagementState":()=>null,"../_components/Management.module.css":css,
  },async url=>{
    requests.push(url);const params=new URL(url,"http://local").searchParams,section=params.get("section");
    const custom=handler?.(section,params,url);if(custom)return custom;
    return Response.json(section?{schema_version:1,section,data:payloads[section],retrieved_at:time}:{campaigns:[],next_offset:null});
  }).default);
  return{d,requests,async open(name){let tree=d.render();button(tree,name).props.onClick();d.render();await d.settle();return d.render();}};
}
const trackingForm=tree=>nodes(tree,n=>n.type==="form"&&text(n).includes("Apply filters"))[0];
function dates(d,from,to){let tree=d.render();const fields=nodes(tree,n=>n.type==="input"&&n.props.type==="date");fields[0].props.onChange({target:{value:from}});fields[1].props.onChange({target:{value:to}});return d.render();}

test("tracking filter changes fetch only the funnel, preserve loaded scope on failure and ignore late aborted results",async()=>{
  let slowResolve;
  const p=pageDriver((section,params)=>{
    if(section!=="funnel")return;
    if(params.get("from")==="2026-12-10")return new Promise(resolve=>{slowResolve=resolve;});
    if(params.get("from")==="2026-12-11")return new Response(null,{status:503});
  });
  let tree=await p.open("Campaign management");const baseline=p.requests.length;
  assert.match(text(tree),/Observed sessions 0/);assert.match(text(tree),/Individual website session capture is not enabled/);
  tree=dates(p.d,"2026-12-10","2026-12-10");nodes(trackingForm(tree),n=>n.type==="select")[0].props.onChange({target:{value:campaignId}});tree=p.d.render();trackingForm(tree).props.onSubmit({preventDefault(){}});p.d.render();await p.d.settle();tree=p.d.render();
  assert.match(text(tree),/Requested filters have not loaded/);assert.match(text(tree),/Displayed tracking dates: Earliest retained date to Latest retained date/);
  assert.equal(p.requests.length,baseline+1);assert.match(p.requests.at(-1),/section=funnel&from=2026-12-10&to=2026-12-10&campaign=/);
  tree=dates(p.d,"2026-12-11","2026-12-11");trackingForm(tree).props.onSubmit({preventDefault(){}});p.d.render();await p.d.settle();tree=p.d.render();assert.match(text(tree),/Refresh unavailable. Showing previous tracking activity/);
  slowResolve(Response.json({schema_version:1,section:"funnel",data:{...funnelData,observed_sessions:999},retrieved_at:"2026-12-10T09:00:00Z"}));await p.d.settle();tree=p.d.render();
  assert.match(text(tree),/Observed sessions 0/);assert.doesNotMatch(text(tree),/999/);
  assert.match(text(tree),/10\/12\/2026, 12:00:00/);assert.equal(p.requests.length,baseline+2);
  button(tree,"Reset").props.onClick();p.d.render();await p.d.settle();tree=p.d.render();assert.doesNotMatch(text(tree),/Requested filters have not loaded/);
  assert.equal(nodes(tree,n=>n.type==="input"&&n.props.type==="date")[0].props.value,"");
});

test("commercial and monitoring sections load independently and refresh only their own interface section",async()=>{
  const p=pageDriver(section=>section==="acquisition"?new Response(null,{status:503}):undefined);
  let tree=await p.open("Revenue");assert.match(text(tree),/Last synchronised:.*12:00:00/);assert.match(text(tree),/No eligible purchase values recorded/);assert.match(text(tree),/Attributed revenue: Unavailable/);
  const before=p.requests.length;button(tree,"Refresh commercial report").props.onClick();p.d.render();await p.d.settle();assert.equal(p.requests.length,before+1);assert.equal(p.requests.at(-1),"/api/admin/marketing/report?section=commercial");
  tree=await p.open("Campaign management");assert.match(text(tree),/acquisition overview is temporarily unavailable/);assert.match(text(tree),/Marketing schedules not installed/);assert.match(text(tree),/Observed sessions 0/);
  const count=p.requests.length;button(tree,"Refresh schedule status").props.onClick();p.d.render();await p.d.settle();assert.equal(p.requests.length,count+1);assert.equal(p.requests.at(-1),"/api/admin/marketing/report?section=scheduler");
});

test("failed campaign-list pagination retains its previous page and retrieval timestamp without refreshing reports",async()=>{
  const campaigns=Array.from({length:100},(_,i)=>({link_id:String(i),name:"Synthetic link "+i,platform:"newsletter",tracking_code:campaignId,destination_path:"/",campaign_active:true,link_active:true}));
  const p=pageDriver((section,params)=>!section?(params.get("offset")==="100"?new Response(null,{status:503}):Response.json({campaigns})):undefined);
  let tree=await p.open("Campaign management");assert.match(text(tree),/Displayed list page 1/);const before=p.requests.length;
  button(tree,"Next").props.onClick();p.d.render();await p.d.settle();tree=p.d.render();assert.match(text(tree),/Campaign list refresh unavailable/);assert.match(text(tree),/Displayed list page 1/);assert.match(text(tree),/Synthetic link 0/);assert.equal(button(tree,"Next").props.disabled,true);assert.equal(p.requests.length,before+1);
});

test("journey failure state and unchanged retrieval timestamp remain visible inside an open customer profile",async()=>{
  let fail=false;const customer={user_id:"synthetic",name:"Synthetic review customer",discovery_source:"unknown",original_discovery_source:"unknown",primary_acquisition:null,registered_at:time,first_purchase:null,currently_paying:true,assisted_channels:[],interactions:[],commercial_history:[]};
  const d=driver(hooks=>load("app/admin/marketing/CustomerJourneys.tsx",{react:hooks,"react/jsx-runtime":jsx},async()=>fail?new Response(null,{status:503}):Response.json({customers:[customer]})).default);
  const props={getToken:token};d.render(props);await d.settle();let tree=d.render(props);const stamp=text(tree).match(/Journeys retrieved (.*?) Dubai time/)[1];
  nodes(tree,n=>n.type==="button"&&text(n).includes(customer.name))[0].props.onClick();tree=d.render(props);assert.match(text(tree),/Primary conversion attribution Unknown/);
  fail=true;button(tree,"Refresh journeys").props.onClick();d.render(props);await d.settle();tree=d.render(props);assert.match(text(tree),/current paying status and corrections have not been reloaded/);assert.ok(text(tree).includes(stamp));assert.match(text(tree),/Customer timeline/);
});

const newsletterPresentation=load("lib/marketing/newsletterPresentation.ts",{});
test("newsletter undated coverage remains explicit; failed destination refresh preserves data and its own timestamp",async()=>{
  let fail=false;const requests=[];const campaigns=[{id:campaignId,subject:"Synthetic dated campaign",sent_date:"2026-12-09T20:30:00Z",legacy:false,analytics:{sent:3,accepted:3,delivered:0,failed:0,opened:0,clicked:0,openEvents:0,clickEvents:0}},{id:"10000000-0000-4000-8000-000000000002",subject:"Synthetic undated campaign",sent_date:null,legacy:true,analytics:{sent:2,failed:0,opened:0,clicked:0,openEvents:0,clickEvents:0}}];
  const d=driver(hooks=>load("app/admin/marketing/NewsletterReport.tsx",{react:hooks,"react/jsx-runtime":jsx,"../../../lib/marketing/newsletterPresentation":newsletterPresentation},async url=>{requests.push(url);return url.includes("?")?(fail?new Response(null,{status:503}):Response.json({legacy:false,destinations:[{id:"synthetic",destination:"example.invalid",category:"website",events:3,unique_clickers:1}]})):Response.json({campaigns});}).default);
  const props={getToken:token,revision:0,audience:7,audienceState:{failed:true,loading:false,asOf:time,refresh(){}}};d.render(props);await d.settle();let tree=d.render(props);
  assert.match(text(tree),/1 undated historical campaigns included/);assert.match(text(tree),/Showing the previous audience snapshot/);assert.match(text(tree),/Selected campaigns 2/);
  const inputs=nodes(tree,n=>n.type==="input");inputs[0].props.onChange({target:{value:"2026-12-10"}});inputs[1].props.onChange({target:{value:"2026-12-10"}});tree=d.render(props);assert.match(text(tree),/Selected campaigns 2/);
  nodes(tree,n=>n.type==="select")[1].props.onChange({target:{value:"dated"}});tree=d.render(props);assert.match(text(tree),/1 undated historical campaigns are excluded/);assert.match(text(tree),/Selected campaigns 1/);
  nodes(tree,n=>n.type==="select")[0].props.onChange({target:{value:campaignId}});d.render(props);await d.settle();tree=d.render(props);const stamp=text(tree).match(/Destination report retrieved (.*?) Dubai time/)[1];const count=requests.length;
  fail=true;button(tree,"Refresh destinations").props.onClick();d.render(props);await d.settle();tree=d.render(props);assert.match(text(tree),/Showing previous destination results/);assert.match(text(tree),/example.invalid website 3 1/);assert.ok(text(tree).includes(stamp));assert.equal(requests.length,count+1);assert.ok(requests.at(-1).includes("?campaign="));
});

test("catalogue fallback after successful webinar reporting preserves the prior metrics and as-of timestamp",async()=>{
  let fallback=false;const d=driver(hooks=>load("app/admin/marketing/ActivityReport.tsx",{"next/link":"a",react:hooks,"react/jsx-runtime":jsx},async()=>Response.json(fallback?{schema_version:1,available:false,as_of:null,webinars:[{id:"w",title:"Synthetic webinar",slug:"example",access_tier:"free",is_published:true}]}:{schema_version:1,available:true,as_of:time,webinars:[{id:"w",title:"Synthetic webinar",slug:"example",access_tier:"free",is_published:true,recorded_registrations:null,server_participants:0,server_completions:0}]})).default);
  const props={getToken:token,section:"webinars",revision:0};d.render(props);await d.settle();let tree=d.render(props);fallback=true;button(tree,"Refresh activity").props.onClick();d.render(props);await d.settle();tree=d.render(props);
  const content=renderToStaticMarkup(tree).replace(/<[^>]*>/g," ").replace(/\s+/g," ");
  assert.match(content,/Refresh unavailable. Showing previous results/);assert.match(content,/Accounts with server-recorded participation 0/);assert.match(content,/Recorded registrations Unavailable/);assert.match(content,/10\/12\/2026, 12:00:00/);
});
