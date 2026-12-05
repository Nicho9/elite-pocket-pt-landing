import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(file,imports={},extra={}){const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(code,{module,exports:module.exports,Response,Request,URL,Date,setTimeout,clearTimeout,TextEncoder,Buffer,console:{error(){}},require(id){if(id==='@/lib/newsletterAudience')return load('src/lib/newsletterAudience.ts');assert.ok(id in imports,id);return imports[id];},...extra});return module.exports;}
const {NewsletterDraftSession,parseNewsletterRecord}=load('src/lib/newsletterDraftStore.ts',{'./newsletterHtml':load('src/lib/newsletterHtml.ts'),'./newsletterAudience':load('src/lib/newsletterAudience.ts')});
class Storage {data=new Map();fail=false;get length(){return this.data.size;}removeItem(k){this.data.delete(k);}key(i){return [...this.data.keys()][i]??null;}getItem(k){return this.data.get(k)??null;}setItem(k,v){if(this.fail)throw new Error('quota');this.data.set(k,v);}}
let sequence=0;const uuid=()=>`branch-${++sequence}`;
const draft=(extra={})=>({id:'draft-1',subject:'Server subject',preview_text:'Preview',body:'<p>Server body</p>',campaign_type:'newsletter',target_audience:['lead_only'],status:'draft',updated_date:'2026-11-27T08:00:00.000Z',created_date:'2026-11-27T07:00:00.000Z',scheduled_date:'2026-12-20T10:00:00Z',...extra});
const setup=(owner='admin-1',id='draft-1',storage=new Storage(),tab=new Storage())=>({storage,tab,store:new NewsletterDraftSession(owner,id,storage,tab,uuid)});
const plain=v=>JSON.parse(JSON.stringify(v));
const html='<h2 style="font-size:26px">Title</h2><p><strong>Bold</strong> <em>Italic</em></p><img src="https://example.test/image.png" alt="sample"><ul><li>Block</li></ul><a href="https://example.test/video">Video</a>';
test('reload loads the database and only explicit recovery restores unsaved composition settings',()=>{
  const f=setup();f.store.receiveServer(draft());for(const [key,value] of Object.entries({subject:'Unsaved',previewText:'Updated preview',body:html,campaignType:'promotion',audience:'active_members',testEmail:'synthetic@example.test'}))f.store.setField(key,value);f.store.flushLocal();
  const before=plain(f.store.getSnapshot().record.fields),r=setup('admin-1','draft-1',f.storage,f.tab).store;
  assert.equal(r.getSnapshot().record.fields.body,'');r.receiveServer(draft());assert.equal(r.getSnapshot().record.fields.subject,'Server subject');r.restore(r.getSnapshot().copies[0]);
  assert.deepEqual(plain(r.getSnapshot().record.fields),before);assert.equal(r.getSnapshot().dirty,true);assert.equal(r.getSnapshot().recovered,true);assert.equal(r.getSnapshot().record.server.scheduled_date,draft().scheduled_date);
});
test('same owner revalidation and older reads cannot overwrite local changes or a newer save',()=>{
  const {store}=setup();store.receiveServer(draft());store.setField('body',html);store.flushLocal();store.receiveServer(draft());assert.equal(store.getSnapshot().record.fields.body,html);
  const pending=store.beginSave();store.saved(draft({body:html,updated_date:'2026-11-27T08:01:00Z'}),pending.revision);store.receiveServer(draft());assert.equal(store.getSnapshot().record.server.updated_date,'2026-11-27T08:01:00Z');assert.equal(store.getSnapshot().record.fields.body,html);
});
test('typing during a manual save is retained and remains dirty',()=>{
  const {store}=setup();store.receiveServer(draft());store.setField('subject','Sent for save');store.flushLocal();const sent=store.beginSave();store.setField('subject','Typed after save started');store.flushLocal();store.saved(draft({subject:sent.fields.subject,updated_date:'2026-11-27T08:01:00Z'}),sent.revision);
  assert.equal(store.getSnapshot().record.fields.subject,'Typed after save started');assert.equal(store.getSnapshot().dirty,true);assert.equal(store.getSnapshot().record.baseline.subject,'Sent for save');
});
test('server conflict preserves work and requires explicit resolution',()=>{
  const {store}=setup();store.receiveServer(draft());store.setField('body',html);store.flushLocal();const newer=draft({body:'<p>Other editor</p>',updated_date:'2026-11-27T09:00:00Z'});store.receiveServer(newer);assert.equal(store.getSnapshot().conflict,true);assert.throws(()=>store.beginSave(),/server draft changed/);assert.equal(store.getSnapshot().record.fields.body,html);
  store.resolveServer(newer,true);assert.equal(store.getSnapshot().record.fields.body,html);assert.equal(store.beginSave().server.updated_date,newer.updated_date);
});
test('explicit server version choice retains the previous browser copy',()=>{const {store}=setup();store.receiveServer(draft());store.setField('body',html);store.flushLocal();store.resolveServer(draft(),false);assert.equal(store.getSnapshot().dirty,false);assert.ok(store.getSnapshot().copies.some(r=>r.fields.body===html));});
test('duplicated browser tabs never share a writable branch, even with cloned sessionStorage',()=>{
  const f=setup();f.store.receiveServer(draft());f.store.setField('subject','Tab A');f.store.flushLocal();const duplicate=new Storage();duplicate.data=new Map(f.tab.data);const other=setup('admin-1','draft-1',f.storage,duplicate).store;other.setField('subject','Tab B');other.flushLocal();f.store.setField('subject','Tab A newer');f.store.flushLocal();
  assert.notEqual(f.store.getSnapshot().record.branch,other.getSnapshot().record.branch);assert.equal(other.getSnapshot().record.fields.subject,'Tab B');f.store.refreshCopies();assert.ok(f.store.getSnapshot().copies.some(r=>r.fields.subject==='Tab B'));
});
test('administrator and individual-draft isolation',()=>{const f=setup();f.store.receiveServer(draft());f.store.setField('body',html);f.store.flushLocal();for(const [owner,id] of [['admin-2','draft-1'],['admin-1','draft-2']]){const s=setup(owner,id,f.storage,new Storage()).store;assert.notEqual(s.getSnapshot().record.fields.body,html);assert.equal(s.getSnapshot().recovered,false);}});
test('storage failure retains current memory and reports failure rather than claiming recovery',()=>{const f=setup();f.storage.fail=true;f.store.setField('body',html);f.store.flushLocal();assert.equal(f.store.getSnapshot().record.fields.body,html);assert.match(f.store.getSnapshot().error,/could not be updated/);});
test('corrupt recovery data is retained without replacement',()=>{const f=setup();f.store.flushLocal();const key=f.storage.key(0);f.storage.setItem(key,'{broken');const s=setup('admin-1','draft-1',f.storage,new Storage()).store;assert.ok(s.getSnapshot().error);assert.equal(f.storage.getItem(key),'{broken');assert.equal(parseNewsletterRecord('{broken','admin-1','draft-1'),null);});
test('one unreadable branch never prevents recovery of another valid unsaved copy',()=>{const f=setup();f.store.receiveServer(draft());f.store.setField('body',html);f.store.flushLocal();f.storage.setItem('elite:newsletter:v1:admin-1:draft-1:broken','{broken');const recovered=setup('admin-1','draft-1',f.storage,f.tab).store;assert.equal(recovered.getSnapshot().record.fields.body,'');recovered.receiveServer(draft());recovered.restore(recovered.getSnapshot().copies[0]);assert.equal(recovered.getSnapshot().record.fields.body,html);assert.match(recovered.getSnapshot().error,/unreadable/);recovered.setField('subject','Still editable');recovered.flushLocal();assert.ok(setup('admin-1','draft-1',f.storage,f.tab).store.getSnapshot().copies.some(r=>r.fields.subject==='Still editable'));});
test('new compositions preserve content and use the returned server identity for later saves',()=>{const {store}=setup('admin-1','new');store.setField('subject','New subject');store.flushLocal();store.setField('body',html);store.flushLocal();const sent=store.beginSave();assert.equal(sent.server,null);store.saved(draft({subject:'New subject',body:html}),sent.revision);assert.equal(store.beginSave().server.id,'draft-1');});
test('new composition recovery follows its permanent draft identity without dropping later unsaved edits',()=>{const f=setup('admin-1','new');f.store.setField('subject','First save');f.store.flushLocal();const sent=f.store.beginSave();f.store.saved(draft({subject:'First save'}),sent.revision);f.store.setField('subject','Later unsaved edit');f.store.flushLocal();f.store.setField('body',html);f.store.flushLocal();const identified=setup('admin-1','draft-1',f.storage,f.tab).store;identified.receiveServer(draft({subject:'First save'}));assert.equal(identified.getSnapshot().record.fields.subject,'First save');identified.restore(identified.getSnapshot().copies[0]);assert.equal(identified.getSnapshot().record.fields.subject,'Later unsaved edit');assert.equal(identified.getSnapshot().record.fields.body,html);assert.equal(identified.getSnapshot().dirty,true);assert.notEqual(identified.getSnapshot().record.branch,f.store.getSnapshot().record.branch);});
test('duplicate save clicks are blocked, and a failure leaves all fields recoverable',()=>{const f=setup();f.store.receiveServer(draft());f.store.setField('body',html);f.store.flushLocal();f.store.beginSave();assert.throws(()=>f.store.beginSave(),/already in progress/);f.store.saveFailed();assert.equal(f.store.getSnapshot().saving,false);assert.ok(setup('admin-1','draft-1',f.storage,f.tab).store.getSnapshot().copies.some(r=>r.fields.body===html));});
test('queued and sent campaigns remain locked after recovery',()=>{for(const status of ['queued','sent']){const {store}=setup();store.receiveServer(draft({status}));assert.throws(()=>store.beginSave(),/cannot be edited/);}});

function routeHarness({authorized=true,row=draft(),fail=false}={}){
  const calls=[];let current={...row};const html=load('src/lib/newsletterHtml.ts');
  const api=load('src/app/api/admin/newsletter/drafts/[id]/route.ts',{
    '@supabase/supabase-js':{createClient(){return {from(table){assert.equal(table,'marketing_email_draft');const filters=[];let patch;const q={update(v){patch=v;return q;},eq(k,v){filters.push([k,v]);return q;},is(k,v){filters.push([k,v]);return q;},select(fields){assert.ok(fields.includes('scheduled_date'));return q;},async maybeSingle(){calls.push({filters,patch});if(fail)return {data:null,error:{message:'fixture'}};if(!filters.every(([k,v])=>current[k]===v))return {data:null,error:null};current={...current,...patch};return {data:current,error:null};}};return q;}};}},
    '../../auth':{requireNewsletterAdmin:async()=>authorized?{supabaseUrl:'fixture',serviceRoleKey:'fixture',adminUserId:'admin'}:{error:Response.json({success:false}, {status:403})}},
    '../../responses':{errorResponse:(error,status)=>Response.json({success:false,error},{status}),jsonResponse:(body,status)=>Response.json(body,{status})},
    '../../../../../../lib/newsletterHtml':html,
  });
  const submit=(extra={})=>api.PATCH(new Request('https://fixture.invalid/api/admin/newsletter/drafts/draft-1',{method:'PATCH',body:JSON.stringify({subject:'Updated',previewText:'Preview',body:htmlSample,campaignType:'promotion',targetAudience:'active_members',expectedUpdatedDate:row.updated_date,...extra})}),{params:Promise.resolve({id:row.id})});
  return {submit,calls,get row(){return current;}};
}
const htmlSample='<h2>Heading</h2><p><strong>Formatted</strong></p>';
test('atomic manual save accepts one of two concurrent revisions and rejects the other',async()=>{const h=routeHarness();const responses=await Promise.all([h.submit({subject:'A'}),h.submit({subject:'B'})]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);assert.ok(['A','B'].includes(h.row.subject));assert.equal(h.row.scheduled_date,draft().scheduled_date);assert.match(h.row.body,/<strong>Formatted<\/strong>/);assert.ok(h.calls.every(c=>c.filters.some(([k])=>k==='updated_date')&&c.filters.some(([k,v])=>k==='status'&&v==='draft')));});
test('missing revision fails closed; null initial timestamps can be compared',async()=>{const h=routeHarness();assert.equal((await h.submit({expectedUpdatedDate:undefined})).status,428);assert.equal(h.calls.length,0);const initial=routeHarness({row:draft({updated_date:null})});assert.equal((await initial.submit()).status,200);assert.notEqual(initial.row.updated_date,null);});
test('stale and locked server drafts cannot be overwritten',async()=>{for(const status of ['queued','sent']){const h=routeHarness({row:draft({status})});assert.equal((await h.submit()).status,409);assert.equal(h.row.subject,'Server subject');}const h=routeHarness();assert.equal((await h.submit({expectedUpdatedDate:'2026-11-20T00:00:00Z'})).status,409);});
test('server administrator protection remains independent and failures never appear saved',async()=>{const denied=routeHarness({authorized:false});assert.equal((await denied.submit()).status,403);assert.equal(denied.calls.length,0);assert.equal((await routeHarness({fail:true}).submit()).status,500);});

test('recovery switching cannot change draft identity while a manual save is pending',()=>{const f=setup('admin-1','new');f.store.setField('subject','Pending new draft');f.store.flushLocal();const copy=plain(f.store.getSnapshot().record);f.store.setField('subject','Current');f.store.flushLocal();const sent=f.store.beginSave(),branch=f.store.getSnapshot().record.branch;f.store.restore(copy);f.store.resolveServer(draft(),false);f.store.startNew();assert.equal(f.store.getSnapshot().record.branch,branch);assert.equal(f.store.getSnapshot().record.fields.subject,'Current');f.store.saved(draft({subject:'Current'}),sent.revision);assert.equal(f.store.getSnapshot().record.fields.subject,'Current');});

// Execute the real create/update/preview/queue/test-send handlers on an isolated
// in-memory PostgREST port. No SDK, provider or network connection is constructed.
const cryptoModule = await import('node:crypto');
const htmlModule = load('src/lib/newsletterHtml.ts');
const parse5Module = await import('parse5');
const trackingModule = load('src/lib/newsletterDelivery/tracking.ts', {'node:crypto':cryptoModule,parse5:parse5Module});
const renderingModule = load('src/lib/newsletterDelivery/render.ts',{'../newsletterHtml':htmlModule,'./tracking':trackingModule});
const {NewsletterSaver} = load('src/lib/newsletterSaver.ts', {'./newsletterHtml':htmlModule});
function databaseHarness() {
  const rows=new Map(), logs=[], sends=[], calls=[];
  const service={rows,logs,sends,calls,authorized:true,clock:Date.now(),beforeClaim:null,failInsert:false};
  const audience=[{email:'synthetic@example.test',name:'Synthetic',newsletter_name:'Synthetic',audience_segment:'lead_only'}];
  const client={from(table){
    const filters=[];let op='read',values,single=false;
    const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},is(k,v){filters.push([k,v]);return q;},neq(){return q;},not(){return q;},range(){return q;},limit(){return q;},gt(){return q;},order(){return q;},insert(v){op='insert';values=v;return q;},update(v){op='update';values=v;return q;},single(){single=true;return execute();},maybeSingle(){single=true;return execute();},then(resolve,reject){return execute().then(resolve,reject);}};
    async function execute(){
      calls.push({table,op,filters:plain(filters),values:plain(values||{})});
      if(table==='newsletter_audience_v1')return {data:audience,error:null};
      if(table==='email_log'){if(service.failInsert)return {data:null,error:{message:'isolated insert failure'}};logs.push(...values);return {data:null,error:null};}
      assert.equal(table,'marketing_email_draft');
      if(op==='insert'){
        if(rows.has(values.id))return {data:null,error:{code:'23505'}};
        const row=draft({...values,id:values.id||cryptoModule.randomUUID(),created_date:new Date(++service.clock).toISOString(),updated_date:new Date(++service.clock).toISOString()});rows.set(row.id,row);return {data:plain(row),error:null};
      }
      if(op==='update'&&values.status==='queued'&&service.beforeClaim){service.beforeClaim();service.beforeClaim=null;}
      if(op==='read'&&!single)return {data:plain([...rows.values()].filter(row=>filters.every(([k,v])=>row[k]===v))),error:null};
      const row=[...rows.values()].find(row=>filters.every(([k,v])=>row[k]===v));
      if(!row)return {data:null,error:null};
      if(op==='update')Object.assign(row,values,{updated_date:new Date(++service.clock).toISOString().replace('Z','456+00:00')});
      return {data:plain(row),error:null};
    }
    return q;
  }};
  const imports={
    '@supabase/supabase-js':{createClient(){return client;}},
    resend:{Resend:class{emails={send:async input=>{sends.push(input);return {error:null};}};}},
  };
  const auth={requireNewsletterAdmin:async()=>service.authorized?{supabaseUrl:'fixture',serviceRoleKey:'fixture-secret',adminUserId:'admin',adminEmail:'admin@example.test'}:{error:Response.json({success:false,error:'Denied'},{status:403})}};
  const responses={errorResponse:(error,status)=>Response.json({success:false,error},{status}),jsonResponse:(body,status)=>Response.json(body,{status})};
  for(const prefix of ['..','../..']){imports[prefix+'/auth']=auth;imports[prefix+'/responses']=responses;}
  imports['../../../../../lib/newsletterHtml']=htmlModule;imports['../../../../../../lib/newsletterHtml']=htmlModule;
  const deliveryService={json:responses.jsonResponse,readObject:r=>r.json(),serviceError:()=>responses.errorResponse('revision conflict',409),newsletterRpc:()=>async(action,p)=>{assert.equal(action,'initiate');const row=rows.get(p.draft_id);if(row.updated_date!==p.revision)throw new Error('revision_conflict');sends.push({subject:'[TEST] '+p.subject,html:p.template_html});return {id:cryptoModule.randomUUID(),queuedCount:1};}};
  imports['@/lib/newsletterDelivery/initiate']=load('src/lib/newsletterDelivery/initiate.ts',{'@supabase/supabase-js':imports['@supabase/supabase-js'],'./render':renderingModule,'./service':deliveryService},{process:{env:{NEWSLETTER_CAMPAIGNS_ENABLED:'true'}}});
  const api={};
  const getApi=name=>api[name]||=load(`src/app/api/admin/newsletter/${name}/route.ts`,imports,{process:{env:{NEWSLETTER_CAMPAIGNS_ENABLED:'true'}}});
  service.call=async(name,body,method='POST')=>getApi(name)[method](new Request(`https://fixture.invalid/api/admin/newsletter/${name}${method==='GET'?'?'+new URLSearchParams(body):''}`,{method,...(method==='GET'?{}:{body:JSON.stringify(body)})}),{params:Promise.resolve({id:body.draftId})});
  service.request=async(url,init={})=>{
    const u=new URL(url,'https://fixture.invalid');
    if(!init.method||init.method==='GET'){const row=rows.get(u.searchParams.get('id'));return Response.json(row?{success:true,draft:row}:{success:false},{status:row?200:404});}
    const body=JSON.parse(init.body);if(init.method==='PATCH')body.draftId=u.pathname.split('/').at(-1);
    return service.call(init.method==='PATCH'?'drafts/[id]':'drafts',body,init.method);
  };
  return service;
}
const createPayload=(extra={})=>({draftId:cryptoModule.randomUUID(),subject:'Created',previewText:'Preview',body:'<p>Body</p>',campaignType:'newsletter',targetAudience:'lead_only',...extra});
test('create retries use a permanent primary key and cannot upsert changed or locked drafts',async()=>{
 const h=databaseHarness(),p=createPayload();const responses=await Promise.all([h.call('drafts',p),h.call('drafts',p)]);
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);assert.equal(h.rows.size,1);
 assert.equal((await h.call('drafts',{...p,subject:'Different'})).status,409);
 for(const status of ['queued','sent']){h.rows.get(p.draftId).status=status;assert.equal((await h.call('drafts',p)).status,409);}
 assert.equal((await h.call('drafts',{...p,draftId:'invalid'})).status,428);
 h.authorized=false;assert.equal((await h.call('drafts',createPayload())).status,403);
});
test('serialized autosave keeps edits typed in flight and uses POST then PATCH on one ID',async()=>{
 const h=databaseHarness(),f=new NewsletterDraftSession('admin','new',new Storage(),new Storage(),cryptoModule.randomUUID);f.setField('body','<p>Synthetic body</p>');f.setField('subject','First');
 let release,started;const ready=new Promise(r=>started=r),hold=new Promise(r=>release=r);let active=0,max=0,requests=0;
 const saver=new NewsletterSaver(f,async(url,init)=>{active++;max=Math.max(max,active);requests++;const result=await h.request(url,init);if(requests===1){started();await hold;}active--;return result;});
 const saving=saver.save();await ready;f.setField('subject','Typed in flight');const manual=saver.save();assert.equal(manual,saving);release();await saving;
 assert.equal(max,1);assert.equal(h.rows.size,1);assert.equal([...h.rows.values()][0].subject,'Typed in flight');assert.equal(f.getSnapshot().dirty,false);
 assert.equal(h.calls.filter(c=>c.op==='insert').length,1);assert.equal(h.calls.filter(c=>c.op==='update').length,1);
});
test('lost POST plus failed reconciliation remains recoverable across reload and creates no duplicate',async()=>{
 const h=databaseHarness(),storage=new Storage(),tab=new Storage();let f=new NewsletterDraftSession('admin','new',storage,tab,cryptoModule.randomUUID);f.setField('body','<p>Synthetic body</p>');f.setField('subject','Original create');
 const saver=new NewsletterSaver(f,async(url,init)=>{if(init?.method==='POST')await h.request(url,init);throw new Error('Lost response');});
 await assert.rejects(saver.save(),/Lost response/);const id=f.getSnapshot().record.createId;assert.equal(h.rows.size,1);assert.equal(f.getSnapshot().dirty,true);
 f=new NewsletterDraftSession('admin','new',storage,tab,cryptoModule.randomUUID);assert.equal(f.getSnapshot().record.fields.subject,'');f.restore(f.getSnapshot().copies[0]);f.setField('subject','Newer offline edit');await new NewsletterSaver(f,h.request).save();
 assert.equal(h.rows.size,1);assert.equal(f.getSnapshot().record.server.id,id);assert.equal(h.rows.get(id).subject,'Newer offline edit');assert.equal(f.getSnapshot().dirty,false);
});
test('ambiguous PATCH is confirmed by an exact server read; a different server edit remains conflicted',async()=>{
 const h=databaseHarness(),p=createPayload();await h.call('drafts',p);const f=new NewsletterDraftSession('admin',p.draftId,new Storage(),new Storage(),cryptoModule.randomUUID);f.receiveServer(plain(h.rows.get(p.draftId)));f.setField('subject','Saved then response lost');
 let lost=true;await new NewsletterSaver(f,async(url,init)=>{const r=await h.request(url,init);if(init?.method==='PATCH'&&lost){lost=false;throw new Error('Lost PATCH');}return r;}).save();assert.equal(f.getSnapshot().dirty,false);
 f.setField('subject','Local conflict');Object.assign(h.rows.get(p.draftId),{subject:'Other editor',updated_date:new Date(++h.clock+500).toISOString()});
 await assert.rejects(new NewsletterSaver(f,h.request).save(),/changed/);assert.equal(f.getSnapshot().conflict,true);assert.equal(f.getSnapshot().record.fields.subject,'Local conflict');assert.equal(h.rows.get(p.draftId).subject,'Other editor');
});
test('local writes are debounced; all pre-existing recovery history is retained',async()=>{
 const f=setup();f.store.receiveServer(draft());const before=plain([...f.storage.data]);
 f.store.setField('subject','One');f.store.setField('subject','Two');assert.deepEqual(plain([...f.storage.data]),before);await new Promise(r=>setTimeout(r,230));
 assert.ok(setup('admin-1','draft-1',f.storage,f.tab).store.getSnapshot().copies.some(r=>r.fields.subject==='Two'));
 for(let i=0;i<12;i++){const clean={...plain(f.store.getSnapshot().record),branch:'synced-'+i,fields:plain(f.store.getSnapshot().record.baseline)};f.storage.setItem('elite:newsletter:v1:admin-1:draft-1:'+clean.branch,JSON.stringify(clean));}
 const pending=f.store.beginSave();f.store.saved(draft({subject:'Two'}),pending.revision);
 const saved=[...f.storage.data.values()].map(JSON.parse);assert.equal(saved.filter(r=>r.branch.startsWith('synced-')).length,12);
 // A distinct unresolved version must survive pruning.
 f.store.setField('subject','Unresolved');f.store.flushLocal();const old=f.store.getSnapshot().record.branch;f.store.resolveServer(draft(),false);assert.ok([...f.storage.data.values()].map(JSON.parse).some(r=>r.branch===old&&r.fields.subject==='Unresolved'));
});
test('test send requires saved revision, ignores unsaved payload and preserves locked-campaign testing',async()=>{
 const h=databaseHarness(),p=createPayload();await h.call('drafts',p);const row=h.rows.get(p.draftId),body={draftId:p.draftId,expectedUpdatedDate:row.updated_date,requestKey:cryptoModule.randomUUID(),testEmail:'synthetic@example.test',subject:'UNSAVED INJECTION',body:'UNSAVED INJECTION'};
 assert.equal((await h.call('test-send',{draftId:p.draftId,testEmail:body.testEmail})).status,428);assert.equal((await h.call('test-send',{...body,expectedUpdatedDate:'2000-01-01T00:00:00Z'})).status,409);assert.equal(h.sends.length,0);
 for(const status of ['draft','queued','sent']){row.status=status;assert.equal((await h.call('test-send',body)).status,202);}
 assert.equal(h.sends.length,3);assert.ok(h.sends.every(s=>s.subject==='[TEST] Created'&&s.html.includes('<p')&&!s.html.includes('UNSAVED INJECTION')));
 h.authorized=false;assert.equal((await h.call('test-send',body)).status,403);assert.equal((await h.call('queue',body)).status,403);assert.equal(h.sends.length,3);
});


test('empty body markup does not create a database draft; image-only content is valid',async()=>{
 const h=databaseHarness(),f=new NewsletterDraftSession('admin','new',new Storage(),new Storage(),cryptoModule.randomUUID),saver=new NewsletterSaver(f,h.request);
 f.setField('subject','Title');f.setField('body','<p><br>&nbsp;</p>');await assert.rejects(saver.save(),/Add a subject and body/);assert.equal(h.rows.size,0);
 f.setField('body','<p><img src="https://example.test/image.png" /></p>');await saver.save();assert.equal(h.rows.size,1);
});
test('reopening an editor preserves unsaved branches without loading them',()=>{
 const f=setup();f.store.receiveServer(draft());f.store.setField('subject','Retained offline');f.store.flushLocal();const before=f.storage.length;
 for(let i=0;i<20;i++){const r=setup('admin-1','draft-1',f.storage,f.tab).store;assert.equal(r.getSnapshot().record.fields.subject,'');assert.ok(r.getSnapshot().copies.some(c=>c.fields.subject==='Retained offline'));}
 assert.equal(f.storage.length,before);assert.ok([...f.storage.data.values()].map(JSON.parse).some(r=>r.fields.subject==='Retained offline'));
});


test('repeated start-new actions do not accumulate empty recovery branches',()=>{
 const f=setup('admin-1','new'),count=f.storage.length;
 for(let i=0;i<20;i++)f.store.startNew();assert.equal(f.storage.length,count);
 f.store.setField('subject','Unsent composition');f.store.startNew();const after=f.storage.length;
 for(let i=0;i<20;i++)f.store.startNew();assert.equal(f.storage.length,after);
 assert.ok([...f.storage.data.values()].map(JSON.parse).some(r=>r.fields.subject==='Unsent composition'));
});
test('ambiguous save cannot treat a different multi-segment audience as confirmation',async()=>{
 const h=databaseHarness(),p=createPayload();await h.call('drafts',p);const f=new NewsletterDraftSession('admin',p.draftId,new Storage(),new Storage(),cryptoModule.randomUUID);f.receiveServer(plain(h.rows.get(p.draftId)));f.setField('subject','Local');
 Object.assign(h.rows.get(p.draftId),{subject:'Local',target_audience:['lead_only','active_members'],updated_date:new Date(++h.clock+50).toISOString()});
 await assert.rejects(new NewsletterSaver(f,h.request).save(),/changed/);assert.equal(f.getSnapshot().conflict,true);assert.equal(f.getSnapshot().dirty,true);
});


test('confirmed normalization never replaces live input buffers or leaves a spurious dirty revision',async()=>{
 const h=databaseHarness(),f=new NewsletterDraftSession('admin','new',new Storage(),new Storage(),cryptoModule.randomUUID);
 f.setField('subject','  Keep my typing  ');f.setField('previewText','  Preview  ');f.setField('body','Plain text');
 await new NewsletterSaver(f,h.request).save();assert.equal(f.getSnapshot().record.fields.subject,'  Keep my typing  ');assert.equal(f.getSnapshot().record.fields.body,'Plain text');assert.equal(f.getSnapshot().dirty,false);assert.equal([...h.rows.values()][0].subject,'Keep my typing');assert.equal(h.calls.filter(c=>c.op==='insert').length,1);
});


test('acknowledged recovery history is preserved in the permanent-ID alias and new scope',async()=>{
 const h=databaseHarness(),storage=new Storage(),f=new NewsletterDraftSession('admin','new',storage,new Storage(),cryptoModule.randomUUID),saver=new NewsletterSaver(f,h.request);f.setField('body','<p>Synthetic body</p>');f.setField('subject','First');await saver.save();
 const r=plain(f.getSnapshot().record),id=r.server.id;
 for(const scope of ['new',id])for(let i=0;i<12;i++){const copy={...r,draftKey:scope,branch:'alias-'+i};storage.setItem(`elite:newsletter:v1:admin:${scope}:${copy.branch}`,JSON.stringify(copy));}
 f.setField('subject','Second');await saver.save();
 for(const scope of ['new',id])assert.equal([...storage.data.values()].map(JSON.parse).filter(r=>r.draftKey===scope&&r.branch.startsWith('alias-')).length,12);
});

// Both deployed and updated frontend contracts must coexist during rollout.
test('legacy create keeps its server-assigned ID while supplied invalid IDs fail closed',async()=>{
 const h=databaseHarness(),p=createPayload();delete p.draftId;const response=await h.call('drafts',p);assert.equal(response.status,201);const result=await response.json();assert.match(result.draft.id,/^[0-9a-f-]{36}$/);assert.equal(h.rows.size,1);
 for(const draftId of ['',null,12,'bad-id'])assert.equal((await h.call('drafts',{...p,draftId})).status,428);assert.equal(h.rows.size,1);
});
test('legacy unsaved test request fails closed and cannot bypass isolated delivery identities',async()=>{
 const h=databaseHarness();const p={subject:'Legacy test',body:'<p>Legacy content</p>',previewText:'Preview',campaignType:'newsletter',targetAudience:'lead_only',testEmail:'synthetic@example.test'};
 assert.equal((await h.call('test-send',p)).status,428);assert.equal(h.rows.size,0);assert.equal(h.logs.length,0);
 for(const extra of [{draftId:''},{draftId:'missing'},{expectedUpdatedDate:null}])assert.equal((await h.call('test-send',{...p,...extra})).status,428);assert.equal(h.sends.length,0);
 h.authorized=false;assert.equal((await h.call('test-send',p)).status,403);assert.equal(h.sends.length,0);
});

test('autosave uses database-trigger revisions for subsequent optimistic updates',async()=>{
 const h=databaseHarness(),f=new NewsletterDraftSession('admin','new',new Storage(),new Storage(),cryptoModule.randomUUID),saver=new NewsletterSaver(f,h.request);
 f.setField('body','<p>Synthetic body</p>');f.setField('subject','First');await saver.save();f.setField('subject','Second');const confirmed=await saver.save();assert.match(confirmed.updated_date,/\.\d{6}\+00:00$/);
 f.setField('subject','Third');await saver.save();const update=h.calls.filter(c=>c.op==='update').at(-1);assert.ok(update.filters.some(([key,value])=>key==='updated_date'&&value===confirmed.updated_date));assert.equal(h.rows.size,1);assert.equal(h.rows.get(confirmed.id).subject,'Third');assert.equal(f.getSnapshot().dirty,false);
});


test('every new action is blank and independent even with saved, sent and legacy browser copies',()=>{
 const storage=new Storage(),tab=new Storage();
 const old=new NewsletterDraftSession('admin','new',storage,tab,cryptoModule.randomUUID);
 old.setField('subject','Previous');old.setField('body',html);old.saved(draft({subject:'Previous',body:html,status:'sent'}));old.flushLocal();
 for(let i=0;i<3;i++){
  const fresh=new NewsletterDraftSession('admin',`new:${cryptoModule.randomUUID()}`,storage,tab,cryptoModule.randomUUID);
  assert.equal(fresh.getSnapshot().record.fields.body,'');assert.equal(fresh.getSnapshot().record.fields.subject,'');assert.equal(fresh.getSnapshot().record.server,null);assert.equal(fresh.getSnapshot().record.known,true);assert.equal(fresh.getSnapshot().recovered,false);
 }
 assert.equal(old.getSnapshot().record.server.status,'sent');
});
test('database saves work with unavailable browser storage and retry the same ID after an ambiguous create',async()=>{
 const h=databaseHarness(),storage=new Storage();storage.fail=true;
 const f=new NewsletterDraftSession('admin','new:unique',storage,null,cryptoModule.randomUUID);
 f.setField('subject','Storage unavailable');f.setField('body',html);const id=f.getSnapshot().record.createId;
 await assert.rejects(new NewsletterSaver(f,async(url,init)=>{if(init?.method==='POST')await h.request(url,init);throw new Error('Lost response');}).save());
 assert.equal(f.getSnapshot().dirty,true);await new NewsletterSaver(f,h.request).save();assert.equal(h.rows.size,1);assert.equal(f.getSnapshot().record.server.id,id);assert.equal(f.getSnapshot().dirty,false);
});
test('draft list is filtered at the database query; history and exact historical detail remain accessible',async()=>{
 const h=databaseHarness();for(const status of ['draft','queued','sent']){const p=createPayload({subject:status});await h.call('drafts',p);h.rows.get(p.draftId).status=status;}
 const before=plain([...h.rows.values()]);
 const drafts=await (await h.call('drafts',{},'GET')).json();assert.deepEqual(drafts.drafts.map(r=>r.status),['draft']);assert.ok(h.calls.at(-1).filters.some(([k,v])=>k==='status'&&v==='draft'));
 const history=await (await h.call('drafts',{scope:'history'},'GET')).json();assert.equal(history.drafts.length,3);
 for(const row of before){const result=await (await h.call('drafts',{id:row.id},'GET')).json();assert.equal(result.draft.id,row.id);assert.equal(result.draft.status,row.status);}
 assert.deepEqual(plain([...h.rows.values()]),before);h.authorized=false;assert.equal((await h.call('drafts',{scope:'history'},'GET')).status,403);
});
test('opened database draft cannot adopt another draft identity through reads or explicit recovery',()=>{
 const f=setup();f.store.receiveServer(draft());assert.throws(()=>f.store.receiveServer(draft({id:'wrong'})),/does not match/);
 assert.throws(()=>f.store.resolveServer(draft({id:'wrong'}),true),/does not match/);
 const copy=plain(f.store.getSnapshot().record);copy.fields.body=html;copy.draftKey='wrong';assert.throws(()=>f.store.restore(copy),/Invalid/);
 assert.equal(f.store.getSnapshot().record.server.id,'draft-1');
});
test('a nominal success with no matching database confirmation leaves the editor unsaved',async()=>{
 const f=new NewsletterDraftSession('admin','new:unique',new Storage(),null,cryptoModule.randomUUID);f.setField('subject','Unconfirmed');f.setField('body',html);
 const saver=new NewsletterSaver(f,async()=>Response.json({success:true}));await assert.rejects(saver.save(),/failed|save/i);assert.equal(f.getSnapshot().dirty,true);assert.equal(f.getSnapshot().record.server,null);assert.ok(f.getSnapshot().saveError);
});
