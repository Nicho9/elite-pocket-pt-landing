import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {jsPDF} from 'jspdf';
import {Resend} from 'resend';
import {loadIntegration} from '../scripts/load-consultation-integration.mjs';
const imports={'node:crypto':crypto,'node:buffer':{Buffer},jspdf:{jsPDF},resend:{Resend}};
const {reportDeliveryService,reportObject,sha256}=loadIntegration('delivery',imports);
const {generateApprovedPdf,generateSyntheticPdf}=loadIntegration('pdf',imports);
const {releasedResultsEmail}=loadIntegration('email');
const {consultationWebhook}=loadIntegration('webhook',imports);
const {consultationNewsletterStatus}=loadIntegration('newsletter');
const {buildSyntheticReport}=loadIntegration('report'),{newSyntheticAssessment}=loadIntegration('fixtures');
const id='20000000-0000-4000-8000-000000000001',hash='a'.repeat(64),did='30000000-0000-4000-8000-000000000001';
const snapshot={...buildSyntheticReport(newSyntheticAssessment()),synthetic:false,publication:'Approved assessment'};
const assets={fontBase64:fs.readFileSync('public/fonts/Geist-Regular.ttf').toString('base64'),logoDataUrl:'data:image/png;base64,'+fs.readFileSync('public/elite-pocket-pt-hero-overlay-cropped.png').toString('base64')};

test('approved PDF reuses the designed ten-page renderer and is byte-stable for concurrent/repeated generation',()=>{
  const a=generateApprovedPdf(snapshot,assets,hash),b=generateApprovedPdf(snapshot,assets,hash);
  assert.equal(sha256(a),sha256(b));assert.equal(Buffer.from(a).subarray(0,5).toString(),'%PDF-');
  assert.equal((Buffer.from(a).toString('latin1').match(/\/Type \/Page\b/g)||[]).length,10);
  assert.throws(()=>generateSyntheticPdf(snapshot,assets),/restricted/);
  assert.throws(()=>generateApprovedPdf({...snapshot,synthetic:true},assets,hash),/approved/i);
});
test('results email describes the normal PDF attachment and excludes login, links, measurements and marketing',()=>{
  const email=releasedResultsEmail({...snapshot,name:'Alex <script>Sample</script>'},id,'https://www.elitepocketpt.com');
  assert.match(email.html,/Alex &lt;script&gt;Sample&lt;\/script&gt;/);assert.doesNotMatch(email.html,/SYNTHETIC PREVIEW|not been approved|preview only|1800|1,800|\/api\/newsletter|<script>|storage\/v1|access_token|Estimated body fat|Coaching enquiry/);
  assert.match(email.html,/PDF is attached/);assert.match(email.text,/PDF is attached/);assert.doesNotMatch(email.html+email.text,/dashboard|sign.in|login|href=|secure link/i);
  assert.throws(()=>releasedResultsEmail(snapshot,id,'https://evil.test/path'),/origin/);
});
function fixture(){
  const bytes=new Uint8Array([37,80,68,70,45,49]),objects=new Map(),calls=[],sent=[];
  const report={reportId:id,snapshot,snapshotHash:hash,releasedAt:null,withdrawnAt:null,artifact:null};
  let admin=true,owner=true,claim=true,response={id:'provider-1'};
  const job={id:did,report_id:id,claim_token:'claim-1',status:'queued',attempt:0,recipient_email:'alex@example.test',recipient_user_id:null,content_mode:'pdf_attachment',snapshot,snapshotHash:hash,provider_id:null};
  const user={rpc:async(name,args)=>{
    calls.push({name,args});
    if(name==='consultation_admin_overview_v1')return admin?{data:{deliveries:[job]},error:null}:{data:null,error:{message:'CONSULTATION_ADMIN_REQUIRED',code:'42501'}};
    if(name==='consultation_get_report_v1')return owner||admin?{data:report,error:null}:{data:null,error:{message:'CONSULTATION_NOT_FOUND',code:'42501'}};
    if(name==='consultation_release_report_v1'){report.releasedAt='released';return {data:{status:'released'},error:null};}
    throw new Error('Unexpected user RPC '+name);
  }};
  const worker={rpc:async(name,args)=>{
    calls.push({name,args});
    if(name==='consultation_worker_input_v1')return {data:args.p_kind==='artifact'?{snapshot,snapshotHash:hash}:job,error:null};
    if(name==='consultation_delivery_pdf_v1'){if(report.withdrawnAt||!report.releasedAt||job.status!=='processing')return {data:null,error:{message:'CONSULTATION_DELIVERY_UNAVAILABLE'}};return {data:{...report,recipientEmail:job.recipient_email},error:null};}
    if(name==='consultation_record_artifact_v1'){report.artifact={id:'artifact',sha256:args.p_sha256,byteLength:args.p_bytes,templateVersion:snapshot.templateVersion};return {data:{id:'artifact',sha256:args.p_sha256,byte_length:args.p_bytes,template_version:snapshot.templateVersion},error:null};}
    if(name==='consultation_claim_delivery_v1'){if(!claim||job.status!=='queued')return {data:null,error:null};claim=false;job.status='processing';return {data:job,error:null};}
    if(name==='consultation_delivery_event_v1'){job.status=args.p_status;job.provider_id=args.p_provider_id;return {data:null,error:null};}
    throw new Error('Unexpected worker RPC '+name);
  }};
  const storage={privateBucket:async()=>{},read:async key=>objects.get(key)??null,putOnce:async(key,value)=>{if(!objects.has(key))objects.set(key,value);}};
  const provider={send:async data=>{sent.push(data);return response;},get:async providerId=>({id:providerId,to:[job.recipient_email],tags:[{name:'consultation_delivery_id',value:job.id}],last_event:'delivered'})};
  const deps={worker:()=>worker,storage,render:async()=>bytes,email:()=>provider,siteOrigin:()=> 'https://www.elitepocketpt.com'};
  return {api:reportDeliveryService(deps),user,worker,storage,objects,calls,sent,job,report,bytes,deps,provider,admin:v=>admin=v,owner:v=>owner=v,response:v=>response=v};
}
test('non-administrator cannot generate a PDF or reach the storage/service credential',async()=>{const f=fixture();f.admin(false);await assert.rejects(f.api.prepare(f.user,id),/ADMIN_REQUIRED/);assert.equal(f.objects.size,0);assert.equal(f.calls.length,1);});
test('concurrent generation converges on one immutable key and acknowledged byte hash',async()=>{const f=fixture();const [a,b]=await Promise.all([f.api.prepare(f.user,id),f.api.prepare(f.user,id)]);assert.equal(a.sha256,b.sha256);assert.equal(f.objects.size,1);assert.equal(a.sha256,sha256(f.bytes));});
test('private download denies another identity before reading storage',async()=>{const f=fixture();f.admin(false);f.owner(false);await assert.rejects(f.api.download(f.user,id),/NOT_FOUND/);assert.equal(f.calls.length,1);});
test('ordinary client cannot release or process the consultation outbox',async()=>{const f=fixture();await f.api.prepare(f.user,id);f.admin(false);await assert.rejects(f.api.release(f.user,'command',id,f.report.artifact.sha256),/ADMIN_REQUIRED/);await assert.rejects(f.api.process(f.user),/ADMIN_REQUIRED/);assert.equal(f.sent.length,0);});
test('withdrawal during storage I/O is rechecked before returning the PDF',async()=>{const f=fixture();await f.api.prepare(f.user,id);f.storage.read=async()=>{f.report.withdrawnAt='withdrawn';return f.bytes;};await assert.rejects(f.api.download(f.user,id),/UNAVAILABLE/);});
test('corrupt artifacts and withdrawal block download and release',async()=>{const f=fixture();await f.api.prepare(f.user,id);f.objects.set(reportObject(id),new Uint8Array([1]));await assert.rejects(f.api.download(f.user,id),/INTEGRITY/);await assert.rejects(f.api.release(f.user,'command',id,f.report.artifact.sha256),/INTEGRITY/);assert.equal(f.report.releasedAt,null);f.report.withdrawnAt='withdrawn';await assert.rejects(f.api.download(f.user,id),/UNAVAILABLE/);});
test('release refuses a PDF different from the reviewed artifact',async()=>{const f=fixture();await f.api.prepare(f.user,id);await assert.rejects(f.api.release(f.user,'command',id,'b'.repeat(64)),/REVIEWED_ARTIFACT/);assert.equal(f.report.releasedAt,null);});
test('private bucket configuration is checked before upload or release',async()=>{const f=fixture();f.storage.privateBucket=async()=>{throw new Error('Not private');};await assert.rejects(f.api.prepare(f.user,id),/Not private/);assert.equal(f.objects.size,0);});
test('release remains durable when email configuration is unavailable',async()=>{const f=fixture();await f.api.prepare(f.user,id);f.deps.email=()=>{throw new Error('Missing configuration');};const r=await f.api.release(f.user,'command',id,f.report.artifact.sha256);assert.ok(f.report.releasedAt);assert.equal(r.delivery.pending,true);assert.equal(f.job.status,'queued');});
async function ready(){const f=fixture();await f.api.prepare(f.user,id);f.report.releasedAt='released';return f;}
for(const [status,expected] of [[422,'failed'],[429,'deferred'],[500,'unknown'],[null,'unknown']])test(`provider response ${status} is classified ${expected} without automatic replay`,async()=>{const f=await ready();f.response({errorStatus:status});await f.api.drain();await f.api.drain();assert.equal(f.job.status,expected);assert.equal(f.sent.length,1);assert.equal(f.sent[0].deliveryId,did);assert.equal(f.sent[0].to,'alex@example.test');});
test('provider success records acceptance, not an unverified claim of delivery',async()=>{const f=await ready();await f.api.drain();assert.equal(f.job.status,'accepted');assert.equal(f.job.provider_id,'provider-1');assert.doesNotMatch(f.sent[0].html,/PRIVATE_SENTINEL|1,800/);});
test('provider reconciliation refuses recipient or correlation substitution',async()=>{const f=fixture();f.job.status='unknown';f.provider.get=async()=>({id:'other-provider',to:['other@example.test'],tags:[],last_event:'delivered'});await assert.rejects(f.api.reconcile(f.user,did,'other-provider'),/MISMATCH/);assert.equal(f.job.status,'unknown');});
test('accepted sends display the final provider failure separately without unsafe same-intent retry',async()=>{const f=fixture();f.job.status='accepted';f.job.provider_id='provider-1';f.provider.get=async()=>({id:'provider-1',to:['alex@example.test'],tags:[{name:'consultation_delivery_id',value:did}],last_event:'failed'});const rows=await f.api.status(f.user,id);assert.equal(rows[0].status,'accepted');assert.equal(rows[0].providerStatus,'failed');assert.equal(f.sent.length,0);});

const secret='whsec_'+Buffer.from('synthetic-webhook-secret-only-12345').toString('base64');
function webhookRequest(payload,valid=true){const body=JSON.stringify(payload),key='msg_synthetic',timestamp=String(Math.floor(Date.now()/1000));const signature=crypto.createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(`${key}.${timestamp}.${body}`).digest('base64');return new Request('https://example.test/api/consultations/resend-webhook',{method:'POST',body,headers:{'svix-id':key,'svix-timestamp':timestamp,'svix-signature':`v1,${valid?signature:'invalid'}`}});}
const payload={type:'email.delivered',created_at:new Date().toISOString(),data:{email_id:'provider-1',to:['alex@example.test'],tags:{consultation_delivery_id:did}}};
test('webhook verifies actual SDK signatures before looking up any consultation',async()=>{let calls=0;const d={reconcileEvent:async()=>{calls++;}};assert.equal((await consultationWebhook(webhookRequest(payload,false),secret,d)).status,400);assert.equal(calls,0);assert.equal((await consultationWebhook(webhookRequest(payload),secret,d)).status,204);assert.equal(calls,1);});
test('unrelated provider mail and missing webhook configuration never touch consultation data',async()=>{let calls=0;const d={reconcileEvent:async()=>{calls++;}};assert.equal((await consultationWebhook(webhookRequest({...payload,data:{...payload.data,tags:{}}}),secret,d)).status,204);assert.equal((await consultationWebhook(webhookRequest(payload),undefined,d)).status,503);assert.equal(calls,0);});
test('newsletter declines never reach marketing infrastructure',async()=>{const client={rpc:async()=>({data:{verified_email:'alex@example.test',consents:[{purpose:'marketing',granted:false}]},error:null})};const r=await consultationNewsletterStatus(client,async()=>assert.fail('No marketing read or write allowed'));assert.equal(r.state,'declined');});
test('newsletter adapter uses only verified email and never reactivates inactive records',async()=>{const client={rpc:async()=>({data:{verified_email:'alex@example.test',profile:{healthScreening:'PRIVATE'},consents:[{purpose:'marketing',granted:true}]},error:null})};for(const [rows,state] of [[[{newsletter_active:true}],'existing_active'],[[{newsletter_active:false}],'existing_inactive'],[[],'pending_connection']]){const r=await consultationNewsletterStatus(client,async(email)=>{assert.equal(email,'alex@example.test');return rows;});assert.equal(r.state,state);}});

test('attachment bytes are exactly the reviewed PDF with a fixed safe filename and MIME type',async()=>{const f=await ready();await f.api.drain();const a=f.sent[0].attachments;assert.equal(a.length,1);assert.equal(a[0].filename,'elite-pocket-pt-assessment.pdf');assert.equal(a[0].contentType,'application/pdf');assert.deepEqual(Buffer.from(a[0].content,'base64'),Buffer.from(f.bytes));assert.equal(a[0].path,undefined);});
for(const mode of ['missing','corrupt','wrong-size','private-bucket','withdrawn','withdraw-during-read','recipient-during-read','legacy'])test(`attachment preflight ${mode} fails before any send and is definitely unsent`,async()=>{
 const f=await ready();
 if(mode==='missing')f.objects.clear();
 if(mode==='corrupt')f.objects.set(reportObject(id),new Uint8Array([37,80,68,70,45,50]));
 if(mode==='wrong-size')f.report.artifact.byteLength++;
 if(mode==='private-bucket')f.storage.privateBucket=async()=>{throw new Error('Storage unavailable');};
 if(mode==='withdrawn')f.report.withdrawnAt='withdrawn';
 if(mode==='withdraw-during-read')f.storage.read=async()=>{f.report.withdrawnAt='withdrawn';return f.bytes;};
 if(mode==='recipient-during-read')f.storage.read=async()=>{f.job.recipient_email='changed@example.test';return f.bytes;};
 if(mode==='legacy')f.job.content_mode='secure_links';
 await f.api.drain();assert.equal(f.sent.length,0);assert.equal(f.job.status,'failed');
});
test('provider timeout is uncertain and is never automatically resent',async()=>{const f=await ready();f.provider.send=async data=>{f.sent.push(data);throw new Error('Response lost');};await f.api.drain();await f.api.drain();assert.equal(f.sent.length,1);assert.equal(f.job.status,'unknown');});
