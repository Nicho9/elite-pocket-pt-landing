import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
const modules = {};
function load(path, mocks={}) {
  const code = ts.transpileModule(readFileSync(new URL('../../src/'+path+'.ts',import.meta.url),'utf8'),
    {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const out = {};
  new Function('exports','require',code)(out,name=>mocks[name]??modules[name.split('/').at(-1)]);
  return modules[path.split('/').at(-1)] = out;
}
const {dubaiDate}=load('lib/marketing/organic');
load('lib/marketing/recommendationPresentation');
const {reelNumbers,todaysReel}=load('lib/marketing/reelReview');
const snapshot='2027-01-02T00:00:00Z';
function post(values){
  return {metrics:Object.entries(values).map(([key,value])=>({
    name:'posts.'+key,unit:key==='skipRate'?null:key==='averageWatchTime'?'milliseconds':'count',
    value,availability:'available',basis:'cumulative',period_from:null,period_to:null,observed_at:snapshot
  }))};
}
test('skip is already percent, watch in ms, rates use reach not views',()=>{
 const n=reelNumbers(post({skipRate:74.2,views:350,shares:18,reach:202,likes:11,averageWatchTime:6505}));
 assert.equal(n.skip,74.2);assert.equal(n.seconds,6.505);
 assert.equal(n.shareRate.toFixed(1),'8.9');assert.equal(n.likeRate.toFixed(1),'5.4');
});
test('measured zero differs from absent, restricted and stale values',()=>{
 const p=post({skipRate:0,likes:0,reach:50,shares:10,averageWatchTime:9700});
 p.metrics[3].availability='restricted';p.metrics[4].retained=true;
 const n=reelNumbers(p);assert.equal(n.skip,0);assert.equal(n.likeRate,0);assert.equal(n.shareRate,null);
 assert.equal(n.seconds,null);assert.equal(n.saves,undefined);
});
test('no invented rates or private-send substitution',()=>{
 const p=post({likes:2,reach:0,sends:3,skipRate:101});
 assert.equal(reelNumbers(p).likeRate,null);assert.equal(reelNumbers(p).shares,undefined);
 assert.equal(reelNumbers(p).skip,null);p.metrics[1].value=100;p.metrics[1].observed_at='2027-01-02T01:00:00Z';
 assert.equal(reelNumbers(p).likeRate,null);
});
const day=dubaiDate(new Date());
const item={created_at:new Date().toISOString(),review_status:"New",payload:{title:"Today's Reel | "+day+" | Creatine",recommendation:'Explain the mechanism.',commercial_rationale:'For adults over 35.',private:'never'},evidence_snapshot:['never']};
test('Dubai midnight, exact prefix and dismissal',()=>{
 assert.equal(dubaiDate('2027-01-01T20:00:00Z'),'2027-01-02');
 assert.equal(todaysReel([item],'2000-01-01'),undefined);
 assert.equal(todaysReel([{...item,created_at:'2000-01-01T10:00:00Z'}],day),undefined);
 assert.equal(todaysReel([{...item,review_status:'Dismissed'},item],day),null);
 assert.equal(todaysReel([item],day).topic,'Creatine');
});
test('admin only; read past unrelated drafts and expose just the daily brief',async()=>{
 let admin=false,calls=0;
 const {GET}=load('app/api/admin/marketing/recommendations/route',{
   '../../newsletter/auth':{requireNewsletterAdmin:async()=>admin?{}:{error:{status:403}}},
   '../../../../../lib/marketing-director/validation.mjs':{},
   '@supabase/supabase-js':{createClient:()=>({rpc:(name,opts)=>{
     calls++;assert.equal(name,'marketing_director_recommendations_v2');
     const other={id:'other',created_at:new Date().toISOString(),payload:{title:'Other'}};
     return {abortSignal:async()=>({data:{schema_version:2,items:opts.p_before?[item]:[...Array(5).fill(other),item]}})};
   }})}
 });
 const req=new Request('https://example.test/api/admin/marketing/recommendations?view=today-reel');
 assert.equal((await GET(req)).status,403);assert.equal(calls,0);
 admin=true;const response=await GET(req);assert.equal(response.status,200);
 assert.match(response.headers.get('cache-control'),/private, no-store/);
 const result=await response.json();assert.equal(result.brief.topic,'Creatine');assert.equal(calls,2);
 assert.doesNotMatch(JSON.stringify(result),/Other|never|evidence_snapshot/);
});
