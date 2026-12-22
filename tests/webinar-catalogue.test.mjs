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
test("two on-demand free lessons appear before the separate VIP library and retain exact registrations",async()=>{
  const html=await render([record("restricted","vip",{short_description:"A live educational webinar about training."}),record(intro,"free"),record(blueprint,"free",{duration_minutes:30,short_description:"A useful short description."})]);
  assert.match(html,/Free Educational Webinars.*post-workout-nutrition\/register.*30 min.*A useful short description.*performance-nutrition\/register.*VIP-only library.*href="\/vip-webinars\/restricted"/s);
  assert.equal(html.split(">Register free").length-1,2);
  assert.equal(html.split("On demand").length-1,2);
  assert.match(html,/VIP only.*Released.*An educational webinar/s);
  assert.doesNotMatch(html,/\blive\b|restricted\/register/i);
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
