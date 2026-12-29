import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import React from "react";
import * as jsx from "react/jsx-runtime";
import {renderToStaticMarkup} from "react-dom/server";
import ts from "typescript";

const code=ts.transpileModule(readFileSync(new URL("../src/app/vip-webinars/page.tsx",import.meta.url),"utf8"),{
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},
}).outputText;
const blueprint="post-workout-nutrition", intro="an-introduction-to-performance-nutrition";
const record=(slug,access_tier,extra={})=>({slug,access_tier,title:slug,is_published:true,...extra});
async function render(rows,env="production"){
  const state=[],effects=[];
  let pos=0;
  const hooks={...React,useMemo:f=>f(),useState:f=>{
    const i=pos++;
    if(!(i in state))state[i]=typeof f==="function"?f():f;
    return [state[i],v=>{state[i]=v;}];
  },useEffect:f=>effects.push(f)};
  const calls=[];
  const client={from(name){assert.equal(name,"vip_webinars");return {select(){return {
    eq(field,value){calls.push([field,value]);return {data:rows.filter(w=>w[field]===value)};},
    or(expr){calls.push(expr);return {data:rows};},
  };}};}};
  const imports={react:hooks,"react/jsx-runtime":jsx,"next/link":"a","../../lib/supabaseClient":{createBrowserSupabaseClient:()=>client},"../_components/PublicHeader":() => null};
  const exports={};
  vm.runInNewContext(code,{exports,require(key){assert.ok(Object.hasOwn(imports,key),key);return imports[key];},
    process:{env:{NODE_ENV:env}},window:{setInterval(){return 0;},clearInterval(){}}});
  exports.default();effects.forEach(f=>f());await new Promise(setImmediate);
  pos=0;const html=renderToStaticMarkup(exports.default());
  if(env==="production")assert.deepEqual(calls,[["is_published",true]]);
  return html;
}
test("one published library preserves all three cards, original descriptions and exact routes",async()=>{
  const insulin = "insulin-resistance-what-it-is-and-what-does-it-affect";
  const rows = [
    record(blueprint,"free",{duration_minutes:30,short_description:"Discover what to eat after training."}),
    record(intro,"free",{duration_minutes:55,short_description:"A practical introduction to performance nutrition."}),
    record(insulin,"vip",{duration_minutes:60,short_description:"A live educational webinar about training."}),
  ].map(row=>({...row, thumbnail_url:"https://example.test/"+row.slug+".jpg"}));
  const html=await render([...rows].reverse());
  assert.doesNotMatch(html,/Free Educational Webinars|free-lessons|VIP-only library|vip-library/);
  const cards = html.match(/<a .*?<\/a>/gs);
  assert.equal(cards.length,3);
  rows.forEach((row,index)=>{
    const card=cards[index];
    assert.ok(card.includes('href="/vip-webinars/'+row.slug+(row.slug===blueprint?"/register":"")+'"'));
    for (const value of [row.thumbnail_url,row.title,row.short_description,row.duration_minutes+" min"]) assert.ok(card.includes(value),value);
    assert.ok(card.includes(row.slug===intro?"Resume webinar":row.slug===blueprint?"Register free":"VIP Members"));
  });
  assert.doesNotMatch(cards[2],/register/i);
});

test("published categories can be interleaved without assigning new permissions",async()=>{
  const tiers=["app","free","transformation","vip"];
  // Match the deployed library's curated slugs. Only the Transformation
  // section discovers new lessons by tier. A guest purchase grants no links.
  const slugs=["nutrition-for-longevity","science-of-fat-loss","lesson-2","sleep-and-recovery"];
  const html=await render(tiers.map((tier,i)=>record(slugs[i],tier,{title:"lesson-"+i,created_at:"2026-01-0"+(i+1)})));
  assert.match(html,/App Members.*lesson-0.*Free.*lesson-1.*Transformation Participants.*lesson-2.*VIP Members.*lesson-3/s);
  assert.doesNotMatch(html,/\/register|href="\/vip-webinars\/(?:nutrition-for-longevity|science-of-fat-loss|lesson-2)"/);
  assert.match(html,/href="\/vip-webinars\/sleep-and-recovery"/);
});

test("tier, missing and unsupported slugs, publication and release locks never infer registration access",async()=>{
  for(const row of [record(blueprint,"vip"),record(intro,"unknown"),record(blueprint,null),record("unknown","free"),record("","free"),record(blueprint,"free",{is_published:false}),record(intro,"free",{scheduled_release_at:"broken"})]){
    const html=await render([row]);
    assert.doesNotMatch(html,/\/register|>Register free/);
    if(row.access_tier!=="vip")assert.doesNotMatch(html,/<a /);
  }
});
test("future free and VIP cards are inert and never presented as live",async()=>{
  for(const tier of ["vip","free"]){
    const html=await render([record(blueprint,tier,{scheduled_release_at:"2099-01-01T00:00:00Z"})]);
    assert.match(html,/aria-disabled="true".*Upcoming.*Opens/s);
    assert.doesNotMatch(html,/<a |On demand|\blive\b/i);
  }
});
test("introductory preview remains confined to development",async()=>{
  const draft=record(intro,"free",{is_published:false});
  assert.match(await render([draft],"development"),/Local preview/);
  assert.doesNotMatch(await render([draft]),/Local preview|<a /);
});
