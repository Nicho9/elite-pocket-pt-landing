import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { createHmac, randomUUID } from 'node:crypto';
import ts from 'typescript';
const require=createRequire(import.meta.url),root=path.resolve(new URL('..',import.meta.url).pathname);
export function load(file,overrides={},env={}) {
 const filename=path.resolve(root,file),loaded={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{module:loaded,exports:loaded.exports,Buffer,URL,URLSearchParams,Request,Response,Headers,TextEncoder,TextDecoder,AbortSignal,Date,Math,setTimeout,clearTimeout,console:{error(){}},process:{env},require(id){if(id in overrides)return overrides[id];if(id.startsWith('@/'))return load('src/'+id.slice(2)+'.ts',overrides,env);if(id.startsWith('.'))return load(path.relative(root,path.resolve(path.dirname(filename),id+'.ts')),overrides,env);return require(id);}}, {filename});return loaded.exports;
}
const plain=x=>JSON.parse(JSON.stringify(x));
const tracking=load('src/lib/newsletterDelivery/tracking.ts'),render=load('src/lib/newsletterDelivery/render.ts'),worker=load('src/lib/newsletterDelivery/worker.ts');
const fixture={id:randomUUID(),subject:'Weekly strength',body:'<h2>Heading</h2><p><strong>Rich content</strong> and <em>italics</em></p>',preview_text:'Your weekly preview',updated_date:'2026-12-04T12:00:00Z',status:'draft',target_audience:['all_newsletter_contacts']};
test('universal parser covers regional stores, socials, research, arbitrary affiliates, buttons and clickable images',()=>{
 const urls=['https://apps.apple.com/ae/app/elite/id123','https://apps.apple.com/gb/app/elite/id123?mt=8#reviews','https://play.google.com/store/apps/details?id=com.app&hl=en','https://www.instagram.com/reel/ABC/?igsh=xyz','https://instagram.com/profile','https://facebook.com/posts/123','https://youtu.be/abc?t=2','https://calendly.com/coach/book','https://www.elitepocketpt.com/vip-webinars/nutrition','https://journals.example.org/article?a=1&b=2#section-3','https://arbitrary-affiliate.example/offer?ref=eppt&discount=20#buy'];
 const html=urls.map((u,i)=>`<a class="button" style="color:red" href='${u.replaceAll('&','&amp;')}'><img src="https://images.example/thumb${i}.jpg" alt="Click me"></a>`).join('');
 const result=tracking.registerNewsletterLinks(html);assert.equal(result.links.length,urls.length);
 assert.deepEqual(plain(result.links.map(x=>x.destination)),urls);assert.equal((result.html.match(/\/api\/newsletter\/t\//g)||[]).length,urls.length);
 assert.ok(result.html.includes('src="https://images.example/thumb0.jpg"'));assert.ok(result.html.includes('style="color:red"'));assert.equal(result.links[0].category,'apple_app_store');
 const repeated=tracking.registerNewsletterLinks(result.html);assert.equal(repeated.links.length,0);assert.equal(repeated.html,result.html);
});
test('fragments and query spelling preserved; equivalent occurrences share stable destination ID',()=>{
 const raw='https://external.example/Thing?Q=%2f&first=1&first=2#Part%20One';const r=tracking.registerNewsletterLinks(`<a href="${raw.replaceAll('&','&amp;')}">One</a><a href='${raw}'>Two</a>`);
 assert.equal(r.links.length,1);assert.equal(r.links[0].destination,raw);assert.equal(r.links[0].id,tracking.digest(raw));assert.equal((r.html.match(new RegExp(r.links[0].id,'g'))||[]).length,2);
});
test('sensitive, credential, local, non-HTTP and already tracked destinations excluded',()=>{
 for(const value of ['javascript:alert(1)','mailto:a@example.test','https://localhost/path','http://127.0.0.1/','https://user:password@example.com','https://example.com/reset-password/a','https://example.com/auth/callback?code=x','https://example.com/report/secret','https://www.elitepocketpt.com/consultations/register?token=private','https://example.com/path?signature=secret','https://example.com/path#access_token=secret','https://www.elitepocketpt.com/api/newsletter/click/x?link=app_store','https://www.elitepocketpt.com/api/newsletter/unsubscribe/x'])assert.equal(tracking.eligibleDestination(value),null,value);
 assert.ok(tracking.eligibleDestination('https://apps.apple.com/redeem?ctx=offercodes&id=123&code=FOUNDER20'));
 assert.equal(tracking.registerNewsletterLinks('<a data-no-track href="https://example.com/path">Private</a>').links.length,0);
});
test('same authoritative renderer preserves mobile CSS, preview, typography and rich image layout in test and production',()=>{
 const draft={...fixture,body:fixture.body+'<p><a href="https://instagram.com/reel/abc"><img src="https://example.test/photo.jpg" alt="Training"></a></p>'};
 for(const kind of ['production','test']){const r=render.approveNewsletterRendering(draft,kind);assert.match(r.template_html,/@media screen and \(max-width: 680px\)/);assert.match(r.template_html,/Arial,Helvetica,sans-serif/);assert.match(r.template_html,/Your weekly preview/);assert.match(r.template_html,/<strong>Rich content<\/strong>/);assert.match(r.template_html,/max-width:640px/);assert.equal(r.links.length,1);assert.match(r.template_html,/photo.jpg/);assert.equal(r.content_hash,tracking.digest(r.template_html));}
});
test('immutable delivery payload includes isolated identities, unsubscribe headers and stable provider tags',()=>{
 const campaign={...render.approveNewsletterRendering(fixture,'test'),id:randomUUID(),kind:'test',subject:fixture.subject};const d={id:randomUUID(),email:'test@example.test',tracking_token:randomUUID(),unsubscribe_token:randomUUID()};
 const payload=render.deliveryPayload(d,campaign);assert.equal(payload.subject,'[TEST] '+fixture.subject);assert.equal(payload.to,d.email);assert.match(payload.html,/TEST NEWSLETTER/);assert.ok(payload.html.includes(d.tracking_token));assert.ok(!payload.html.includes(tracking.DELIVERY_TOKEN));assert.ok(payload.headers['List-Unsubscribe'].includes(d.unsubscribe_token));assert.equal(payload.tags.find(t=>t.name==='newsletter_environment').value,'test');
});
test('provider result classification never equates timeout, rate limit or empty result to delivery',()=>{
 for(const r of [{data:null,error:null},{data:null,error:{name:'application_error',statusCode:503}},{data:null,error:{name:'concurrent_idempotent_requests',statusCode:409}}])assert.equal(worker.classifyProvider(r,1).outcome,'retry');
 assert.equal(worker.classifyProvider({data:{id:'provider'},error:null},0).outcome,'accepted');
 assert.equal(worker.classifyProvider({data:null,error:{name:'validation_error',statusCode:422}},0).outcome,'permanent');
 assert.equal(worker.classifyProvider({data:null,error:{name:'invalid_idempotent_request',statusCode:409}},0).outcome,'hold');
 assert.equal(worker.classifyProvider({data:null,error:{name:'invalid_api_key',statusCode:401}},0).outcome,'blocked');
 const rate=worker.classifyProvider({data:null,error:{name:'rate_limit_exceeded',statusCode:429},headers:{'retry-after':'120'}},2);assert.equal(rate.retry_seconds,120);assert.equal(rate.outcome,'retry');
});
function workerFixture(){const delivery={id:randomUUID(),email:'synthetic@example.test',tracking_token:randomUUID(),unsubscribe_token:randomUUID(),lease_token:randomUUID(),attempts:0,payload:null},campaign={...render.approveNewsletterRendering(fixture,'production'),id:randomUUID(),kind:'production',subject:fixture.subject};return {delivery,campaign};}
test('worker executes bounded claims and never submits when preflight revokes consent',async()=>{
 const c=workerFixture(),calls=[];let claims=0;await worker.runNewsletterWorker(async(a,p)=>{calls.push([a,p]);if(a==='claim')return claims++?{}:c;if(a==='prepare')return {skip:true};throw new Error(a);},async()=>{throw new Error('MUST NOT SEND');});assert.equal(calls.filter(x=>x[0]==='settle').length,0);
});
test('interrupted acknowledgement fails closed; resumed worker submits byte-identical persisted payload/key',async()=>{
 const c=workerFixture(),sends=[];let claims=0,lose=true,persisted;const rpc=async(a,p)=>{if(a==='claim')return claims++%2?{}:{...c,delivery:{...c.delivery,payload:persisted}};if(a==='prepare'){persisted=p.payload;return {send:true,idempotency_key:'newsletter/v1/'+c.delivery.id};}if(a==='settle'){if(lose){lose=false;throw new Error('persistence interrupted');}return {};}};
 const provider=async(payload,key)=>{sends.push({payload,key});return {data:{id:'same-provider-id'},error:null};};await assert.rejects(worker.runNewsletterWorker(rpc,provider),/interrupted/);claims=0;await worker.runNewsletterWorker(rpc,provider);assert.deepEqual(plain(sends[0]),plain(sends[1]));
});
test('network timeout is durably scheduled for controlled retry with no speculative accepted record',async()=>{
 const c=workerFixture();let count=0,settled;await worker.runNewsletterWorker(async(a,p)=>a==='claim'?(count++?{}:c):a==='prepare'?{send:true,idempotency_key:'stable'}:(settled=p,{}),async()=>{throw new Error('timeout');});assert.equal(settled.outcome,'retry');assert.equal(settled.error_code,'uncertain_transport');assert.equal(settled.provider_id,undefined);
});
test('SDK 6.12.2 propagates idempotency header and abort signal; provider response headers retained',async()=>{
 const {Resend}=require('resend');const original=globalThis.fetch;let captured;globalThis.fetch=async(url,options)=>{captured={url,options};return new Response(JSON.stringify({id:'mock-provider'}),{headers:{'ratelimit-limit':'7'}});};
 try{const signal=AbortSignal.timeout(1000);const result=await new Resend('synthetic-never-live').emails.send({from:'Example <x@example.test>',to:'synthetic@example.test',subject:'Fixture',html:'<p>Fixture</p>'},{idempotencyKey:'fixture-stable',signal});assert.equal(captured.options.headers.get('Idempotency-Key'),'fixture-stable');assert.equal(captured.options.signal,signal);assert.equal(result.headers['ratelimit-limit'],'7');assert.equal(result.data.id,'mock-provider');}finally{globalThis.fetch=original;}
});
test('scheduler token fails closed and accepts only exact dedicated credential',()=>{
 const {workerAuthorized}=load('src/lib/newsletterDelivery/service.ts');const secret='a'.repeat(43);for(const value of ['', 'Bearer other',`Bearer ${secret}x`])assert.equal(workerAuthorized(new Request('https://fixture.test',{headers:{Authorization:value}}),secret),false);assert.equal(workerAuthorized(new Request('https://fixture.test',{headers:{Authorization:'Bearer '+secret}}),secret),true);
});
const secret='whsec_'+Buffer.from('synthetic-webhook-key-32-characters').toString('base64');
function signed(event,valid=true){const payload=JSON.stringify(event),id='msg_'+randomUUID(),timestamp=String(Math.floor(Date.now()/1000));const signature=createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(`${id}.${timestamp}.${payload}`).digest('base64');return new Request('https://fixture.test/webhook',{method:'POST',body:payload,headers:{'svix-id':id,'svix-timestamp':timestamp,'svix-signature':'v1,'+(valid?signature:'invalid')}});}
test('real SDK verifies raw webhook signature, separates consultation events and retries persistence failures',async()=>{
 const {newsletterWebhook}=load('src/lib/newsletterDelivery/webhook.ts'),c=workerFixture();const event={type:'email.delivered',created_at:new Date().toISOString(),data:{email_id:'provider',to:[c.delivery.email],tags:{newsletter_delivery_id:c.delivery.id,newsletter_campaign_id:c.campaign.id,newsletter_environment:'production'}}};const calls=[];const rpc=async(...a)=>{calls.push(a);return {};};
 assert.equal((await newsletterWebhook(signed(event,false),secret,rpc)).status,400);assert.equal(calls.length,0);
 assert.equal((await newsletterWebhook(signed({...event,data:{...event.data,tags:{consultation_delivery_id:randomUUID()}}}),secret,rpc)).status,204);assert.equal(calls.length,0);
 assert.equal((await newsletterWebhook(signed(event),secret,rpc)).status,204);assert.equal(calls.length,1);assert.equal(calls[0][1].kind,'delivered');
 assert.equal((await newsletterWebhook(signed(event),secret,async()=>{throw new Error('database unavailable');})).status,503);
});
test('campaign initiation keeps authoritative saved revision/content and fails closed without approval identity',async()=>{
 const calls=[];const client={from(){return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:fixture,error:null};}};}};
 const overrides={'@supabase/supabase-js':{createClient:()=>client},'./service':{readObject:async r=>r.json(),newsletterRpc:()=>async(a,p)=>{calls.push(p);return {id:randomUUID(),queuedCount:1};},json:(b,s)=>Response.json(b,{status:s||200}),serviceError:()=>Response.json({success:false},{status:503})}};
 const {initiateNewsletter}=load('src/lib/newsletterDelivery/initiate.ts',overrides,{NEWSLETTER_CAMPAIGNS_ENABLED:'true'});const admin={supabaseUrl:'fixture',serviceRoleKey:'synthetic',adminUserId:randomUUID()},body={draftId:fixture.id,expectedUpdatedDate:fixture.updated_date,requestKey:randomUUID(),testEmail:'synthetic@example.test',body:'UNSAVED INJECTION',subject:'INJECTION'};
 assert.equal((await initiateNewsletter(new Request('https://fixture.test',{method:'POST',body:JSON.stringify(body)}),admin,'test')).status,202);assert.equal(calls[0].subject,fixture.subject);assert.ok(!calls[0].template_html.includes('INJECTION'));
 assert.equal((await initiateNewsletter(new Request('https://fixture.test',{method:'POST',body:JSON.stringify({...body,requestKey:null})}),admin,'test')).status,428);
});

test('Blueprint webhook checks signatures and keeps delivery events out of campaign reporting', async () => {
 const {newsletterWebhook}=load('src/lib/newsletterDelivery/webhook.ts');
 const mail_id=randomUUID(),calls=[];
 const event={type:'email.delivered',created_at:new Date().toISOString(),data:{email_id:'fixture-id',to:['learner@example.test'],tags:{eppt_webinar_access:mail_id}}};
 const run=(valid,send)=>newsletterWebhook(signed(event,valid),secret,async()=>assert.fail('campaign write'),send);
 const record=async(...params)=>calls.push(params);
 assert.equal((await run(false,record)).status,400);
 assert.equal(calls.length,0);
 assert.equal((await run(true,record)).status,204);
 assert.deepEqual(plain(calls),[['event',{mail_id,recipient:'learner@example.test',provider_id:'fixture-id',kind:'delivered'}]]);
 assert.equal((await run(true,async()=>{throw Error('database offline')})).status,503);
});

test('Blueprint mail reuses the provider, branded HTML and key through an uncertain transport retry', async () => {
 const row={mail_id:randomUUID(),lease:randomUUID(),key:'a'.repeat(32),email:'learner@example.test',issued:Math.floor(Date.now()/1000),attempt:1};
 const env={NEWSLETTER_DELIVERY_ENABLED:'true',POST_WORKOUT_WEBINAR_SESSION_SECRET:'synthetic-webinar-secret-value-for-test',RESEND_API_KEY:'fixture-only'};
 const sends=[],settled=[];
 const serviceClient=()=>({rpc(name,{op,p}){
   assert.equal(name,'post_workout_mail_v1');
   if(op==='settle')settled.push(p);
   return {abortSignal:async()=>({data:op==='claim'?row:{settled:true}})};
 }});
 class Provider{emails={send:async(msg,options)=>{
   sends.push([msg,options.idempotencyKey]);
   if(sends.length===1)throw Error('uncertain');
   return {data:{id:'accepted-id'},error:null};
 }}}
 const mail=load('src/lib/postWorkoutWebinarMail.ts',{'server-only':{},'./newsletterDelivery/service':{serviceClient},resend:{Resend:Provider}},env);
 await mail.deliverWebinarAccess('fixture-id');
 row.attempt++;row.lease=randomUUID();
 await mail.deliverWebinarAccess();
 assert.equal(sends.length,2);assert.deepEqual(plain(sends[0]),plain(sends[1]));
 const [msg,key]=sends[0];
 assert.equal(msg.to,row.email);assert.match(msg.from,/Elite Pocket PT/);
 assert.equal(key,'webinar-access/'+row.mail_id);
 const link=new URL(msg.text.split('\n').at(-1));
 assert.equal(link.origin,'https://www.elitepocketpt.com');
 assert.equal(link.pathname,'/vip-webinars/post-workout-nutrition/access');
 assert.equal(link.search,'');
 assert.ok(msg.html.includes(link.href));assert.doesNotMatch(msg.html,/newsletter\/t\/|learner@example/);
 assert.equal(settled[0].outcome,'retry');assert.equal(settled[1].outcome,'accepted');
 env.NEWSLETTER_DELIVERY_ENABLED='false';
 await mail.deliverWebinarAccess();
 assert.equal(sends.length,2);
});

test('Blueprint worker retains existing authorisation and runs after campaign work',async()=>{
 const order=[];
 const route=load('src/app/api/internal/newsletter/run/route.ts',{
   '@/lib/postWorkoutWebinarMail':{deliverWebinarAccess:async()=>order.push('webinar')},
   '@/lib/newsletterDelivery/worker':{runNewsletterWorker:async()=>{order.push('campaign');return {processed:0}}},
   '@/lib/newsletterDelivery/service':{workerAuthorized:r=>r.headers.has('authorization'),newsletterRpc:()=>({}),json:(b,status)=>Response.json(b,{status:status||200})},
   resend:{Resend:class{}},
 },{NEWSLETTER_DELIVERY_ENABLED:'true',RESEND_API_KEY:'local-only'});
 assert.equal((await route.POST(new Request('https://fixture.test'))).status,401);
 assert.deepEqual(order,[]);
 assert.equal((await route.POST(new Request('https://fixture.test',{headers:{authorization:'fixture'}}))).status,200);
 assert.deepEqual(order,['campaign','webinar']);
});
