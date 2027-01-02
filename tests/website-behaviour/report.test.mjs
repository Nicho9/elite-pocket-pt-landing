import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import {z} from "zod";
import {load as loadRoute} from "../helpers/marketing-director-harness.mjs";

function load(name,deps={},env={}) {
  const code=readFileSync("src/lib/marketing/"+name+".ts","utf8");
  const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const result={};
  new Function("exports","require","process",js)(result,id=>{
    if(!Object.hasOwn(deps,id)) throw Error("Unexpected dependency "+id);
    return deps[id];
  },{env});
  return result;
}
const behaviour=load("behaviour");
const landing=load("landing");
const {websiteReport}=load("behaviourReport",{"./behaviour":behaviour});
const daily=load("dailyCounts",{"./behaviour":behaviour,"./landing":landing});
const {playedSeconds}=load("observeWebsite",{"./behaviour":behaviour,"./landing":landing,"./dailyCounts":daily});
const when=i=>new Date(Date.UTC(2027,0,1,12,0,i)).toISOString();
const visitor="visit-a";
const page="/";
const filter={page};
const batch=(visit,n,events=[],fields={})=>({
  visitor,visit,page,seq:0,recorded:when(n),country:"AE",device:"desktop",
  source:"meta",campaign:"1",ad:"9",touch:"a",
  events:[{kind:"view",section:"page"},...events],...fields,
});
const click=(journey,section="hero")=>({kind:"click",section,journey,control:journey,slot:1});
const start=journey=>({kind:"start",section:"registration",journey});
const fact=(kind,n=5)=>({visitor,kind,at:when(n)});
const payment={id:"order",offer:"challenge",state:"paid",paid_at:when(7),session:"cs_live_stripe",payment:"pi_test",cents:9900};
const receipt={...fact("challenge"),ref:"order"};
const setup=(order=payment,session,paid=when(7))=>load("websiteOutcomes",{
  "server-only":{},"../commercial/stripe":{liveMode:()=>true},
  "../vipCoaching/intakeServer":{rpc:async(action,{id})=>{
    assert.equal(action,"order");assert.equal(id,"order");return order;
  }},
  stripe:{default:class {checkout={sessions:{retrieve:async()=>session}}}},
  "./server":{createMarketingClient:()=>({rpc:(name,args)=>{
    assert.equal(name,"marketing_website_paid_v1");
    assert.deepEqual(args,{sub:"sub_exact",member:"buyer",price:"price_eppt"});
    return {abortSignal:async()=>({data:paid})};
  }})}
},{STRIPE_SECRET_KEY:"synthetic",STRIPE_FULL_APP_PRICE_ID:"price_eppt"});
const hi=Date.parse(when(10));

// Exercise the admin handler independently of today's date and any live records.
async function dashboard(day,{now="2027-01-02T06:00:00Z",enabled=true,error=null,
  data={first:null,last:null,batches:[],facts:[]}}={}) {
  const {GET}=loadRoute("app/api/admin/marketing/behaviour/route.ts",{
    zod:{z}, "../../newsletter/auth":{requireNewsletterAdmin:async()=>({})},
    "@/lib/marketing/behaviourServer":{behaviourEnabled:()=>enabled},
    "@/lib/marketing/server":{createMarketingClient:()=>({rpc:name=>({abortSignal:async()=>({data:name==="marketing_website_totals_v1"?[]:data,error})})})},
    "@/lib/marketing/behaviourReport":{websiteReport},
    "@/lib/marketing/behaviour":behaviour,
    "@/lib/marketing/websiteOutcomes":{verifiedFacts:async facts=>({facts,unavailable:[]})},
  },undefined,{Date:class extends Date {static now(){return Date.parse(now)}}});
  const res=await GET(new Request("https://eppt.invalid/?page=/&from="+day+"&to="+day));
  return {status:res.status,...(await res.json()).data};
}
test("Dubai launch day returns zero visits before any eligible batch and after withdrawal",async()=>{
  const r=await dashboard("2027-01-02");
  assert.equal(r.state,"ok");
  assert.equal(r.coverageFrom,"2027-01-02T05:15:37.139Z");
  assert.equal(r.partial,true);
  assert.deepEqual([r.report.total,r.report.visitors,r.report.clicks,r.report.last],[0,0,0,null]);
  assert.equal((await dashboard("2027-01-01")).state,"history");
});
test("a later first visit does not hide an earlier covered day and retained activity still counts",async()=>{
  const now="2027-01-05T08:00:00Z",first="2027-01-04T09:00:00Z";
  const r=await dashboard("2027-01-03",{now,data:{first,last:first,batches:[],facts:[]}});
  assert.equal(r.state,"ok");
  assert.equal(r.partial,false);
  assert.equal(r.report.total,0);
  const row=batch("visit",1,[click("membership")],{recorded:first});
  const active=await dashboard("2027-01-04",{now,data:{first,last:first,batches:[row],facts:[]}});
  assert.deepEqual([active.report.total,active.report.visitors,active.report.clicks],[1,1,1]);
});
test("retention cutoff, disabled collection and database failures stay distinct from zero",async()=>{
  const now="2027-02-10T03:00:00Z";
  assert.equal((await dashboard("2027-01-10",{now})).state,"history");
  const partial=await dashboard("2027-01-11",{now});
  assert.equal(partial.partial,true);
  assert.equal(partial.coverageFrom,"2027-01-11T03:00:00.000Z");
  assert.equal((await dashboard("2027-01-02",{enabled:false})).state,"disabled");
  assert.equal((await dashboard("2027-01-02",{error:"offline"})).status,503);
});

test("no silent escalation from a browser choice, private mode or unknown deployment location",()=>{
  const consent=load("consent");
  const {dailyRegion}=load("dailyServer",{"server-only":{},"./consent":consent},{
    WEBSITE_BEHAVIOUR_ENABLED:"true", MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED:"true",
    NODE_ENV:"production",VERCEL:"1",VERCEL_ENV:"production",
  });
  const region=(code="",headers={},cookies=[])=>dailyRegion({
    headers:new Headers({"x-vercel-ip-country":code,...headers}),cookies:new Set(cookies),
  });
  assert.equal(region("AE"),"AE");
  assert.equal(region("GB"),"GB");
  for (const code of ["","DE","XX","AE,US"]) assert.equal(region(code),null);
  for (const key of ["dnt","sec-gpc","authorization"]) assert.equal(region("AE",{[key]:"1"}),null);
  for (const name of [consent.BEHAVIOUR_COOKIE,consent.MARKETING_CONSENT_COOKIE,consent.MARKETING_SESSION_COOKIE])
    assert.equal(region("AE",{},[name]),null);
  const url=new URL("https://example.invalid/#pricing?utm_source=meta&campaign_id=123&ad_id=212&fbclid=discard");
  assert.deepEqual(daily.dailyTags(url,"AE"),{source:"meta",campaign:"123",ad:"212"});
  assert.deepEqual(daily.dailyTags(url,"GB"),{source:"unknown",campaign:"unknown",ad:"unknown"});
});
test("aggregate totals and opted-in paths coexist without inventing verified or identifiable visitors",()=>{
  const delta=daily.pageCounters();
  const view={kind:"view",section:"page"};
  const a=delta([view,start("analysis"),click("analysis"),click("analysis"),{kind:"depth",depth:50}]);
  assert.deepEqual(a.counts,{view:1,"inline/analysis":1,"inlineSubmit/analysis":1,
    "click/hero/analysis/1":2,"depth/25":1,"depth/50":1});
  assert.deepEqual(delta([click("analysis"),{kind:"depth",depth:75}]).counts,
    {"click/hero/analysis/1":1,"depth/75":1});
  const rows=Object.entries(a.counts).map(([metric,n])=>({metric,n,source:"meta",campaign:"1",ad:"9",country:"AE",device:"desktop"}));
  const r=websiteReport({batches:[batch("one",1,[click("analysis"),start("analysis")])],facts:[fact("analysis")]},filter,[],rows);
  assert.deepEqual([r.total,r.anonymous,r.visitors,r.controls[0].total,r.attribution[0].total],[2,1,1,3,2]);
  assert.equal(r.funnels.find(f=>f.journey==="analysis").verified,1);
  assert.equal(r.steps.find(f=>f.journey==="analysis").inlineSubmit,1);
});

test("pricing fragment, query and safe redirect parameters",()=>{
  assert.equal(landing.landingQuery(new URL("https://example.invalid/#pricing?ad_id=24")).get("ad_id"),"24");
  for(const url of ["/?ad_id=1#pricing&ad_id=2","/#access?ad_id=2","/?ad_id={{ad.id}}","/?ad_id=2&ad_id=3"])
    assert.equal(landing.landingQuery(new URL(url,"https://example.invalid")).has("ad_id"),false);
  assert.equal(landing.forwardCampaign("/go",{ad_id:"27",email:"secret",access_token:"private",utm_source:"meta"}),"/go?ad_id=27&utm_source=meta");
});
test("played ranges merge overlapping media, exclude gaps and clamp to duration",()=>{
  const union=pairs=>playedSeconds({length:pairs.length,start:i=>pairs[i][0],end:i=>pairs[i][1]},100);
  assert.equal(union([[0,5],[95,100]]),10);
  assert.equal(union([[0,20],[10,30],[75,105]]),55);
  assert.equal(union([[0,60],[60,100]]),100);
});
test("a repeat visit, repeated clicks and a later form count once per funnel step",()=>{
  const batches=[batch("1",1,[click("challenge"),click("challenge"),click("challenge","footer")]),
    batch("2",2),batch("3",3,[start("challenge")],{page:"/6-week-transformation"}),
    batch("4",4,[],{visitor:"b",country:"ZZ",source:"unknown",device:"mobile",ad:"unknown",touch:null})];
  const report=websiteReport({batches,facts:[fact("challenge"),fact("challenge",6)]},filter);
  assert.deepEqual([report.total,report.visitors,report.clicks,report.matched,report.attributed],[3,2,3,2,2]);
  assert.deepEqual(report.controls.map(v=>[v.visitors,v.total]),[[1,2],[1,1]]);
  const f=report.funnels.find(v=>v.journey==="challenge");
  assert.deepEqual([f.cta,f.start,f.verified,f.anyVerified],[1,1,1,1]);
  for(const [key,value] of Object.entries({country:"AE",source:"meta",device:"desktop",ad:"9"}))
    assert.equal(websiteReport({batches,facts:[]},{...filter,[key]:value}).total,2);
  batches[2].touch="later";
  assert.equal(websiteReport({batches,facts:[fact("challenge")]},filter).funnels.find(v=>v.journey==="challenge").verified,0);
});
test("all outcomes, inline forms, missing steps and submitted diaries",()=>{
  for(const journey of behaviour.journeys) {
    const report=websiteReport({batches:[batch("1",1,[start(journey),click(journey)])],
      facts:[fact(journey),fact("diary",6)]},filter);
    const f=report.funnels.find(v=>v.journey===journey);
    assert.deepEqual([f.cta,f.start,f.verified,f.inline,f.inlineSubmit,f.inlineVerified,f.anyVerified],[0,0,0,1,1,1,1]);
    if(journey==="analysis") assert.equal(f.diary,1);
  }
  const f=websiteReport({batches:[batch("1",1)],facts:[fact("membership")]},filter).funnels[0];
  assert.deepEqual([f.anyVerified,f.verified],[1,0]);
});
test("challenge and invitation receipts require the authoritative paid order",async()=>{
  const verify=async(order,kind="challenge")=>setup(order).verifiedFacts([{...receipt,kind}],hi);
  assert.deepEqual((await verify(payment)).facts,[fact("challenge",7)]);
  for(const fields of [{state:"open"},{state:"refunded"},{removed_at:when(9)},{paid_at:when(11)},{paid_at:when(1)}])
    assert.deepEqual((await verify({...payment,...fields})).facts,[]);
  for(const fields of [{id:"other"},{session:"cs_test_synthetic"},{payment:null},{cents:0}])
    assert.deepEqual((await verify({...payment,...fields})).unavailable,["challenge"]);
  const vip={...payment,offer:"vip",subscription:"sub_test",vip_live:true,payment:null};
  assert.deepEqual((await verify(vip,"invitation")).facts,[fact("invitation",7)]);
  assert.deepEqual((await verify({...vip,vip_live:false},"invitation")).unavailable,["invitation"]);
});
test("membership requires exact completed checkout and verified matching ledger",async()=>{
  const session={id:"cs_live_fixture",livemode:true,status:"complete",mode:"subscription",subscription:"sub_exact",
    metadata:{plan:"full_app",user_id:"buyer"},client_reference_id:"buyer",line_items:{data:[{price:{id:"price_eppt"},quantity:1}]}};
  const verify=async (changes,paid)=>setup(payment,{...session,...changes},paid)
    .verifiedFacts([{...fact("membership"),ref:session.id}],hi);
  assert.deepEqual((await verify({})).facts,[fact("membership",7)]);
  assert.deepEqual((await verify({},null)).facts,[]);
  assert.deepEqual((await verify({status:"open"})).facts,[]);
  assert.deepEqual((await verify({client_reference_id:"other"})).unavailable,["membership"]);
  assert.deepEqual((await verify({livemode:false})).unavailable,["membership"]);
});
test("failed reads and excessive receipt volume are never reported as zero",async()=>{
  const {verifiedFacts}=setup();
  for(const size of [1,17]) {
    const result=await verifiedFacts([...Array(size).fill(receipt),fact("analysis")],hi,async()=>{throw Error()});
    assert.deepEqual(result,{facts:[fact("analysis")],unavailable:["challenge"]});
  }
});

test("controlled paid and unpaid orders flow through to the same dashboard totals",async()=>{
  for(const kind of ["challenge","invitation","membership"]) {
    const order=kind==="invitation"?{...payment,offer:"vip",vip_live:true,subscription:"sub_exact"}:payment;
    const session={id:"cs_live_fixture",livemode:true,status:"complete",mode:"subscription",subscription:"sub_exact",
      metadata:{plan:"full_app",user_id:"buyer"},client_reference_id:"buyer",line_items:{data:[{price:{id:"price_eppt"},quantity:1}]}};
    const batches=[batch("1",1,[click(kind),click(kind)]),batch("2",2,[start(kind)],{page:"/commercial/confirmation"})];
    for(const paid of [false,true]) {
      const reader=setup({...order,state:paid?"paid":"open"},session,paid?when(7):null);
      const source=await reader.verifiedFacts([{...receipt,kind,ref:kind==="membership"?session.id:order.id}],hi);
      assert.deepEqual(source.unavailable,[]);
      const report=websiteReport({batches,facts:source.facts},filter);
      const funnel=report.funnels.find(v=>v.journey===kind);
      assert.deepEqual([report.clicks,report.visitors,funnel.cta,funnel.start,funnel.verified,funnel.anyVerified],
        [2,1,1,1,Number(paid),Number(paid)]);
    }
  }
});
