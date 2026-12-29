import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
function load(path, imports = {}) {
 const code=ts.transpileModule(readFileSync(new URL('../../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const m={exports:{}};vm.runInNewContext(code,{module:m,exports:m.exports,Request,Response,URL,AbortSignal,AbortController,setTimeout:fn=>fn(),require:name=>imports[name]??assert.fail(name)});return m.exports;
}
const h=load('src/lib/marketing/organic.ts');
const metric=(overrides={})=>({name:'posts.views',value:0,availability:'available',basis:'cumulative',unit:'count',observed_at:'2026-12-11T12:00:00Z',source_as_of:'2026-12-11T08:00:00Z',period_from:null,period_to:null,...overrides});
const post=(id,overrides={})=>({id,native_id:id,platform:'facebook',format:'video',published_at:'2026-11-26T20:00:00Z',caption:null,metrics:[metric()],...overrides});
test('Dubai inclusive 7/30/90-day boundaries and month rollover',()=>{
 const now=new Date('2026-12-31T21:00:00Z');
 for(const n of [7,30,90]) {const r=h.reportingRange(String(n),now);assert.equal(r.to,'2027-01-01');assert.equal((Date.parse(r.to)-Date.parse(r.from))/86400000,n-1);}
 assert.equal(h.reportingRange('month',now).from,'2027-01-01');
 assert.equal(h.reportingRange('previous',now).from,'2026-12-01');assert.equal(h.reportingRange('previous',now).to,'2026-12-31');assert.equal(h.reportingRange('all'),null);
});
test('zero, null, provider restriction and unsupported remain distinct',()=>{
 assert.equal(h.metricValue(metric()),'0');assert.equal(h.metricValue(metric({value:null,availability:'unavailable'})),'Unavailable');assert.equal(h.metricValue(metric({value:null,availability:'restricted'})),'Provider restricted');assert.equal(h.metricValue(metric({value:null,availability:'unsupported'})),'Not supported');
});
test('raw rates and watch units are not silently converted',()=>{
 assert.equal(h.metricValue(metric({value:0.38,unit:null})),'0.38 (raw)');assert.equal(h.metricValue(metric({value:7639,unit:'milliseconds'})),'7,639 ms');
});
test('YouTube public and engaged views retain separate names',()=>{
 assert.notEqual(h.metricLabel('posts.views','youtube'),h.metricLabel('insights.views','youtube'));
 assert.match(h.metricLabel('posts.views','youtube'),/Public/);assert.match(h.metricLabel('insights.views','youtube'),/Engaged/);
});
test('account window must match exactly; snapshots do not become period totals',()=>{
 const metrics=[metric({name:'insights.views',basis:'period',period_from:'2026-12-05',period_to:'2026-12-11'}),metric({name:'insights.follower_count',basis:'snapshot',value:5})];
 assert.equal(h.accountMeasurements(metrics,{from:'2026-11-12',to:'2026-12-11'}).length,1);
 assert.equal(h.accountMeasurements(metrics,{from:'2026-12-05',to:'2026-12-11'}).length,2);
});
test('available history takes latest window and never sums overlapping snapshots',()=>{
 const m=metric({name:'insights.views',basis:'period',value:4,period_from:'2026-12-05',period_to:'2026-12-11'});
 assert.equal(h.accountMeasurements([m,{...m,value:3,period_from:'2026-12-04',period_to:'2026-12-10'}],null)[0].value,4);
});
test('Dubai publication boundary, undated inclusion and literal native ID search',()=>{
 const rows=[post('a'),post('b',{published_at:null})];
 assert.equal(h.filterPublications(rows,'',{from:'2026-11-27',to:'2026-11-27'},false,'newest').length,1);
 assert.equal(h.filterPublications(rows,'',{from:'2026-11-27',to:'2026-11-27'},true,'newest').length,2);
 assert.equal(h.filterPublications(rows,'b',null,true,'newest')[0].id,'b');
});
test('sorting preserves measured zero ahead of unavailable values',()=>{
 const rows=[post('null',{metrics:[metric({value:null,availability:'unavailable'})]}),post('zero'),post('high',{metrics:[metric({value:9})]})];
 assert.equal(h.filterPublications(rows,'',null,true,'posts.views').map(p=>p.id).join(','),'high,zero,null');
});
test('comparison rejects unknown source age, formats, units and age groups',()=>{
 const a=post('a'), b=post('b');assert.equal(h.comparisonGroup(a,'posts.views'),h.comparisonGroup(b,'posts.views'));
 assert.equal(h.comparisonGroup(post('c',{metrics:[metric({source_as_of:null})]}),'posts.views'),null);
 assert.notEqual(h.comparisonGroup(a,'posts.views'),h.comparisonGroup(post('d',{format:'image'}),'posts.views'));
 assert.notEqual(h.comparisonGroup(a,'posts.views'),h.comparisonGroup(post('e',{published_at:'2026-08-01T00:00:00Z'}),'posts.views'));
});
test('retention keeps real positions and zero, excludes null without invented points',()=>{
 const curve=h.retentionSeries({'0':1,'1':null,'2':0});assert.equal(curve[0].points.length,2);assert.equal(curve[0].points[1].y,0);assert.equal(curve[0].points[1].x,2);
 assert.equal(h.retentionSeries(null).length,0);
 const yt=h.retentionSeries([{position:'0.01',metrics:{audienceWatchRatio:0.8,startedWatching:null}},{position:'0.02',metrics:{audienceWatchRatio:0}}]);assert.equal(yt.length,1);assert.equal(yt[0].points.length,2);
});
function route(auth={},result={data:{schema_version:1,retrieved_at:'2026-12-11T12:00:00Z',accounts:[]},error:null}) {
 const calls=[];const mod=load('src/app/api/admin/marketing/social/route.ts',{'../../newsletter/auth':{requireNewsletterAdmin:async()=>auth},'../../../../../lib/marketing/server':{createMarketingClient:()=>({rpc:(name,args)=>{calls.push({name,args});return {abortSignal:async()=>result};}})}});return {get:q=>mod.GET(new Request('http://local/api/admin/marketing/social'+q)),calls};
}
test('API rejects unauthorised access before querying data',async()=>{for(const status of [401,403]){const r=route({error:Response.json({error:'Denied'},{status})});assert.equal((await r.get('')).status,status);assert.equal(r.calls.length,0);}});
test('API validates account, section, detail identity and invalid calendar dates',async()=>{
 for(const q of ['?section=bad','?section=content&account=no','?section=detail&account=51fa7116-09d0-4ae5-a5d0-beb9a269a55d','?from=2026-02-30&to=2026-03-01','?from=2026-12-11']){const r=route();assert.equal((await r.get(q)).status,400);assert.equal(r.calls.length,0);}
});
test('API uses only approved read RPC, forbids caching and preserves exact parameters',async()=>{
 const r=route();const res=await r.get('');assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');assert.equal(res.headers.get('vary'),'Authorization, Cookie');assert.equal(r.calls[0].name,'marketing_organic_report_v1');assert.equal(r.calls[0].args.p_section,'accounts');
});
test('missing SQL / timeout is reporting unavailable, not zero or leaked database error',async()=>{
 const r=route({}, {error:{message:'private internal database failure'},data:null});const res=await r.get('');assert.equal(res.status,503);assert.doesNotMatch(await res.text(),/private internal/);
});
test('exact adjacent comparison windows; zero and unknown never divide',()=>{
 for(const days of [7,30,90]){const r=h.reportingRange(String(days),new Date('2026-12-12T12:00:00Z'));const p=h.previousWindow(r);assert.equal((Date.parse(r.from)-Date.parse(p.to))/86400000,1);assert.equal((Date.parse(p.to)-Date.parse(p.from))/86400000,days-1);}
 assert.equal(h.previousWindow({from:'2026-12-01',to:'2026-12-12'}),null);
 for(const p of [0,null,undefined,NaN,-1])assert.equal(h.percentageComparison(4,p).percent,null);
 assert.equal(h.percentageComparison(0,5).percent,-100);assert.equal(h.percentageComparison(5,5).percent,0);
});
test('matching genuine cohort measurements compare, with stale and definition guards',()=>{
 const r={from:'2026-11-13',to:'2026-12-12'},p=h.previousWindow(r);
 const cur=metric({name:'accounts.views',basis:'period',value:258,period_from:r.from,period_to:r.to});
 const old=metric({...cur,value:256,period_from:p.from,period_to:p.to});
 assert.equal(h.periodComparison([cur,old],'accounts.views',r).percent,.78125);
 for(const override of [{unit:'seconds'},{retained:true},{provenance:{stale:true}},{provenance:{syncPending:true}},{provenance:{attribution:'received'}},{period_to:'2026-11-11'}])assert.equal(h.periodComparison([cur,{...old,...override}],'accounts.views',r).percent,null);
});
test('follower comparison requires actual snapshot on previous window end',()=>{
 const r={from:'2026-12-06',to:'2026-12-12'};
 const cur=metric({name:'accounts.followers',basis:'snapshot',value:5,reporting_date:r.to});
 assert.equal(h.periodComparison([cur,{...cur,value:4,reporting_date:'2026-12-05'}],cur.name,r,true).percent,25);
 assert.equal(h.periodComparison([cur,{...cur,value:4,reporting_date:'2026-12-04'}],cur.name,r,true).percent,null);
});
test('dated charts deduplicate observations and keep genuine gaps and zeros',()=>{
 const a=metric({name:'accounts.views',basis:'daily',period_to:'2026-12-01'});
 const rows=h.datedMeasurements([a,{...a,value:5,source_as_of:'2026-12-11T10:00:00Z'},{...a,period_to:'2026-12-03'},{...a,value:null,availability:'unavailable',period_to:'2026-12-02'}],'accounts.views','daily',null);
 assert.equal(rows.length,2);assert.equal(rows[0].y,5);assert.equal(rows[1].y,0);assert.equal(rows[1].x-rows[0].x,2*86400000);
});
test('latest valid lifetime observation survives newer unavailable attempt',()=>{
 const p=post('a',{metrics:[metric({value:4}),metric({value:null,availability:'unavailable',observed_at:'2026-12-12T00:00:00Z'})]});assert.equal(h.lifetimeMetric(p,'posts.views').value,4);
});
test('public metadata URLs accept only HTTPS without embedded credentials',()=>{
 for(const url of ['javascript:alert(1)','http://example.com','https://secret@example.com','invalid'])assert.equal(h.safePublicationUrl(url),null);
 assert.equal(h.safePublicationUrl('https://example.com/post'),'https://example.com/post');
});
test('retained publication comparisons use dated cohorts and classify Reels with videos',()=>{
 const r={from:'2026-12-06',to:'2026-12-12'},rows=[post('a',{format:'reel',published_at:'2026-12-07T00:00:00Z'}),post('b',{published_at:'2026-12-02T00:00:00Z'}),post('c',{published_at:null})];
 assert.equal(h.publicationComparison(rows,r,'video').percent,0);assert.equal(h.publicationComparison(rows,r).current,1);
});
test('post catalogue is admin-only, private, parameter-free and fails closed',async()=>{
 const denied=route({error:Response.json({error:'Denied'},{status:403})});
 assert.equal((await denied.get('?section=posts')).status,403);
 assert.equal(denied.calls.length,0);
 const r=route({}, {data:{schema_version:1,retrieved_at:'2026-12-26T08:00:00Z',publications:[]}});
 for(const query of ['?section=posts&account=abc','?section=posts&section=history']){
   assert.equal((await r.get(query)).status,400);
 }
 assert.equal(r.calls.length,0);
 const res=await r.get('?section=posts');
 assert.equal(res.status,200);
 assert.equal(res.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(r.calls,[{name:'marketing_organic_posts_v1',args:undefined}]);
 assert.equal((await route().get('?section=posts')).status,503);
});

test('manual refresh is admin only, private and never reports a queued request as saved',async()=>{
 const at='2026-12-29T08:30:00Z', request=new Request('http://local/api/admin/marketing/social',{method:'POST'});
 for(const status of [403,200,503]) {
   let count=0;
   const api=load('src/app/api/admin/marketing/social/route.ts',{
     '../../newsletter/auth':{requireNewsletterAdmin:async()=>status===403?{error:Response.json({error:'denied'},{status})}:{}},
     '../../../../../lib/marketing/server':{createMarketingClient:()=>({rpc(name){
       count++;
       assert.equal(name,count===1?'marketing_organic_refresh_v1':'marketing_organic_report_v1');
       return {abortSignal:async()=>({data:status===503?null:count===1?{state:'queued',requested_at:at,accounts:['a','b']}:
         {accounts:[{id:'a',last_run:{status:'completed',completed_at:at}},{id:'b',last_run:{status:'partial',completed_at:at}}]}})};
     }})}
   });
   const result=await api.POST(request);
   assert.equal(result.status,status);
   if(status===403)assert.equal(count,0);
   if(status===200){
     assert.equal(count,2);
     assert.equal(result.headers.get('cache-control'),'private, no-store');
     assert.deepEqual(await result.json(),{state:'partial',completed:1,requested:2});
   }
 }
});
test('post-level withholding, unknown data and connection failures are distinct',()=>{
 const a={active:true,enabled:true,status:'connected',last_success_at:'2026-12-29T08:30:00Z'};
 const now=Date.parse(a.last_success_at);
 assert.equal(h.syncLabel(a,now),'Synced');
 assert.equal(h.syncLabel({...a,status:'expired'},now),'Authorisation expired');
 assert.equal(h.syncLabel({...a,status:'error',last_run:{error_code:'incomplete_coverage'}},now),'Incomplete measurements');
 assert.equal(h.metricValue(metric({availability:'unavailable',value:null,provenance:{unavailableReason:'insufficient_viewers'}})),'Too few viewers');
 assert.equal(h.metricValue(metric({availability:'unavailable',value:null,provenance:{unavailableReason:'sync_pending'}})),'Awaiting provider');
 assert.match(h.refreshMessage({state:'stored'}),/stored/);
 assert.match(h.refreshMessage({state:'partial',completed:6,requested:7}),/6 of 7/);
});
