import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
const root=path.resolve(new URL('..',import.meta.url).pathname);
function load(file,mocks={}){const module={exports:{}};const filename=path.join(root,file);vm.runInNewContext(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,URL,Request,Response,Date,Buffer,TextDecoder,setTimeout,clearTimeout,crypto:globalThis.crypto,console,require(id){if(id in mocks)return mocks[id];if(id.startsWith('@/'))return load('src/'+id.slice(2)+'.ts',mocks);if(id.startsWith('.'))return load(path.relative(root,path.resolve(path.dirname(filename),id+'.ts')),mocks);throw new Error(id);}});return module.exports;}
const audience=load('src/lib/newsletterAudience.ts'),selection='segment:11111111-1111-4111-8111-111111111111';
const plain=x=>JSON.parse(JSON.stringify(x));
test('filter schema rejects unknown keys, invented unpaid status and malformed selections',()=>{
 for(const f of [{typo:'paying'},{commercial:'unpaid'},{search:null},{source:[]},{search:'x'.repeat(151)}])assert.throws(()=>audience.validateAudienceFilters(f));
 assert.equal(audience.isNewsletterAudience(selection),true);for(const v of ['segment:wrong','all','',null])assert.equal(audience.isNewsletterAudience(v),false);
 assert.deepEqual(plain(audience.validateAudienceFilters({search:'%_ Person',membership:'complimentary',commercial:'paying',status:'eligible',source:'instagram'})),{search:'%_ Person',membership:'complimentary',commercial:'paying',status:'eligible',source:'instagram'});
});
test('saved selection survives server reopen, local journal and autosave representation without broadening',()=>{
 const {NewsletterDraftSession,parseNewsletterRecord,serverFields}=load('src/lib/newsletterDraftStore.ts');
 const data=new Map(),storage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const session=new NewsletterDraftSession('admin','draft',storage,storage);
 session.receiveServer({id:'draft',subject:'Test',body:'<p>Test</p>',preview_text:'',campaign_type:'newsletter',target_audience:[selection],status:'draft',updated_date:'2026-12-05T00:00:00Z'});
 session.setField('subject','Edited');session.flushLocal();assert.equal(session.beginSave().fields.audience,selection);
 const record=[...data.values()].find(v=>v.startsWith('{'));assert.equal(parseNewsletterRecord(record,'admin','draft').fields.audience,selection);
 assert.notEqual(serverFields({target_audience:['unsupported']}).audience,'all_newsletter_contacts');
});
function harness({allowed=true,fail=false,throws=false}={}){
 const calls=[];const directory={schemaVersion:1,totalActive:424,totalContacts:430,totalEligible:420,filteredCount:24,eligibleCount:23,rows:[],offset:0,pageSize:50,filters:{}};
 const api=load('src/app/api/admin/newsletter/audience/route.ts',{'../auth':{requireNewsletterAdmin:async()=>allowed?{}:{error:Response.json({success:false},{status:403})}},'@/lib/newsletterDelivery/service':{serviceClient:()=>({rpc:async(name,p)=>{calls.push({name,p});if(throws)throw new Error('private');return {data:fail?null:name==='newsletter_save_audience_v1'?selection:directory,error:fail?{}:null};}}),readObject:async r=>r.json(),json:(body,status=200)=>Response.json(body,{status})}});
 return {api,calls,directory};
}
test('directory and save require existing administrator authentication before service access',async()=>{const h=harness({allowed:false});for(const method of ['GET','POST'])assert.equal((await h.api[method](new Request('https://fixture.test',{method}))).status,403);assert.equal(h.calls.length,0);});
test('pagination and combined filters are passed intact to the authoritative SQL contract',async()=>{const h=harness(),f={membership:'active_member',commercial:'paying',source:'instagram'};const response=await h.api.GET(new Request('https://fixture.test?offset=100&filters='+encodeURIComponent(JSON.stringify(f))));assert.equal(response.status,200);assert.deepEqual(plain(h.calls[0]),{name:'newsletter_directory_v1',p:{p:{filters:f,offset:100}}});assert.equal((await response.json()).directory.totalActive,424);});
test('invalid filters, negative pages and conflicting saved selection fail before SQL',async()=>{const h=harness();for(const query of ['offset=-1','offset=2.5','audience=bad','audience='+selection+'&filters={}','filters=%7B%22typo%22%3A%22x%22%7D'])assert.equal((await h.api.GET(new Request('https://fixture.test?'+query))).status,400);assert.equal(h.calls.length,0);});
test('campaign audience creation stores only a filter definition and never sends or queues mail',async()=>{const h=harness(),filters={search:'Person',commercial:'paying'};const response=await h.api.POST(new Request('https://fixture.test',{method:'POST',body:JSON.stringify({filters})}));assert.equal((await response.json()).audience,selection);assert.deepEqual(plain(h.calls),[{name:'newsletter_save_audience_v1',p:{p_filters:filters}}]);});
test('database errors and transport errors return unavailable, not zero or a broader audience',async()=>{for(const options of [{fail:true},{throws:true}]){const h=harness(options),r=await h.api.GET(new Request('https://fixture.test'));assert.equal(r.status,503);const body=await r.json();assert.equal(body.success,false);assert.equal(body.directory,undefined);}});
test('saved filter lookup uses the immutable identity, not new browser-supplied filters',async()=>{const h=harness();await h.api.GET(new Request('https://fixture.test?audience='+selection));assert.deepEqual(plain(h.calls[0].p),{p:{audience:selection,offset:0}});});
test('summary uses complete newsletter audience and removes misleading referral mappings',async()=>{
 const calls=[];const client={rpc:async name=>{calls.push(name);return {data:name==='newsletter_directory_v1'?{totalActive:424,totalEligible:420}:{all_newsletter_contacts:420,lead_only:358,active_members:24,unclear_app_users:32,pending:3,accepted:100},error:null};},from:name=>{calls.push(name);return {select:()=>({eq:async()=>({count:2,error:null})})};}};
 const api=load('src/app/api/admin/newsletter/summary/route.ts',{'@supabase/supabase-js':{createClient:()=>client},'../auth':{requireNewsletterAdmin:async()=>({})}});
 const body=await(await api.GET(new Request('https://fixture.test'))).json();assert.equal(body.summary.totalAudience,424);assert.equal(body.summary.instagramLeadsCount,undefined);assert.equal(body.summary.mikeReferralsCount,undefined);assert.ok(!calls.includes('landing_waitlist'));
 client.rpc=async()=>({data:null,error:{}});assert.equal((await api.GET(new Request('https://fixture.test'))).status,503);
});
