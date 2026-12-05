import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {Resend} from 'resend';
import {loadIntegration} from '../scripts/load-consultation-integration.mjs';

const {consultationNewsletterStatus}=loadIntegration('newsletter');
const {handleConsultation}=loadIntegration('server');
const {consultationWebhook}=loadIntegration('webhook',{resend:{Resend}});
const {reportDeliveryService}=loadIntegration('delivery',{'node:crypto':crypto,'node:buffer':{Buffer}});
const verifiedEmail='alex_100%+consultation@example.test';
const own=granted=>({verified_email:verifiedEmail,profile:{firstName:'Alex',healthScreening:'PRIVATE_HEALTH_SENTINEL'},consents:[{purpose:'marketing',granted,wording_version:'synthetic-v1',recorded_at:'2026-11-28T00:00:00Z'}]});
const rpcClient=data=>({rpc:async(name,args)=>{assert.equal(name,'consultation_me_v1');assert.deepEqual(Object.keys(args),[]);return {data,error:null};}});

test('missing, declined, and non-boolean marketing consent never access the newsletter audience',async()=>{
  for(const client of [null,{verified_email:verifiedEmail,consents:[]},... [false,null,undefined,'true','false',1].map(own)]){
    const result=await consultationNewsletterStatus(rpcClient(client),async()=>assert.fail('Marketing access without explicit consent'));
    assert.equal(result.state,'declined');
  }
});

test('only the authenticated verified email reaches the newsletter lookup; profile and health fields do not',async()=>{
  const result=await consultationNewsletterStatus(rpcClient(own(true)),async(...args)=>{
    assert.deepEqual(args,[verifiedEmail]);return [{newsletter_active:true}];
  });
  assert.equal(result.state,'existing_active');
});

test('inactive, suppressed, ambiguous and missing audience records are never reported as enrolled',async()=>{
  for(const [rows,state] of [
    [[{newsletter_active:false}],'existing_inactive'],
    [[{newsletter_active:null}],'existing_inactive'],
    [[{newsletter_active:true},{newsletter_active:false}],'existing_inactive'],
    [[{newsletter_active:true},{newsletter_active:true}],'pending_connection'],
    [[],'pending_connection'],
  ])assert.equal((await consultationNewsletterStatus(rpcClient(own(true)),async()=>rows)).state,state);
});

test('newsletter failure preserves saved consent without exposing provider errors or claiming enrollment',async()=>{
  const result=await consultationNewsletterStatus(rpcClient(own(true)),async()=>{throw new Error('PRIVATE_PROVIDER_SENTINEL');});
  assert.equal(result.state,'pending_connection');assert.doesNotMatch(JSON.stringify(result),/PRIVATE_PROVIDER_SENTINEL/);
});

test('repeated and concurrent opt-in status requests cannot add active duplicates or reactivate an unsubscribe',async()=>{
  const subscribers=[{email:verifiedEmail,is_active:false,source:'landing_page'}];
  const before=JSON.stringify(subscribers);
  const lookup=async email=>{
    assert.equal(email,verifiedEmail);
    // Owner-verified production aggregation: any active/null source would win.
    return [{newsletter_active:subscribers.some(row=>row.is_active??true)}];
  };
  const responses=await Promise.all(Array.from({length:20},()=>consultationNewsletterStatus(rpcClient(own(true)),lookup)));
  assert.ok(responses.every(response=>response.state==='existing_inactive'));
  assert.equal(JSON.stringify(subscribers),before);
});

test('a new consenting contact receives an explicit deferral, not a successful enrollment claim',async()=>{
  const result=await consultationNewsletterStatus(rpcClient(own(true)),async()=>[]);
  assert.equal(result.state,'pending_connection');assert.match(result.message,/enrolment is deferred/);assert.match(result.message,/no new subscription/);
  assert.match(result.message,/does not affect your consultation registration, appointment or report delivery/);
});

function request(body={},token='synthetic-client-token'){
  return new Request('https://example.test/api/consultations/newsletter-status',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
}
test('newsletter gateway rejects missing/unverified identities before audience access',async()=>{
  for(const identity of [null,{id:'client'},{id:'client',email_confirmed_at:'verified',is_anonymous:true}]){
    const dependencies={verify:async()=>identity,user:()=>assert.fail('Unverified user RPC'),worker:()=>assert.fail('No worker'),newsletter:()=>assert.fail('No audience access')};
    assert.equal((await handleConsultation(request(),'newsletter-status',dependencies)).status,401);
    assert.equal((await handleConsultation(request({},null),'newsletter-status',dependencies)).status,401);
  }
});

test('browser-supplied email, client identity and consent cannot substitute for saved consent',async()=>{
  const client=rpcClient(own(false));
  const result=await handleConsultation(request({email:'other@example.test',clientId:'other',granted:true}),'newsletter-status',{
    verify:async()=>({id:'client',email_confirmed_at:'verified'}),user:token=>{assert.equal(token,'synthetic-client-token');return client;},worker:()=>assert.fail('No worker'),
    newsletter:scope=>consultationNewsletterStatus(scope,async()=>assert.fail('Browser consent is not authority')),
  });
  assert.equal(result.status,200);assert.equal((await result.json()).data.state,'declined');assert.match(result.headers.get('Cache-Control'),/no-store/);
});

test('marketing consent is durably acknowledged independently of newsletter availability',async()=>{
  for(const granted of [false,true]){
    const result=await handleConsultation(request({command:'40000000-0000-4000-8000-000000000001',purpose:'marketing',granted,version:'synthetic-v1'}),'consent',{
      verify:async()=>({id:'client',email_confirmed_at:'verified'}),
      user:()=>({rpc:async(name,args)=>{
        assert.equal(name,'consultation_record_consent_v1');assert.equal(args.p_granted,granted);
        assert.equal(args.p_purpose,'marketing');return {data:{recorded:true},error:null};
      }}),
      worker:()=>assert.fail('No marketing worker'),newsletter:()=>assert.fail('Consent save must not depend on audience availability'),
    });
    assert.equal(result.status,200);assert.equal((await result.json()).data.recorded,true);
  }
});

test('production newsletter adapter reads only the exact email and active flag; no subscriber mutations',async()=>{
  const calls=[];
  const query={select(fields){calls.push(['select',fields]);return this;},ilike(field,value){calls.push(['ilike',field,value]);return this;},async limit(n){calls.push(['limit',n]);return {data:[{newsletter_active:false}],error:null};}};
  const {consultationRuntime}=loadIntegration('runtime',{
    'node:fs/promises':{readFile:()=>assert.fail('No report asset access')},'node:path':{default:{}},
    '@supabase/supabase-js':{createClient(url,key){assert.equal(url,'https://synthetic.invalid');assert.equal(key,'synthetic-service-key');return {from(table){calls.push(['from',table]);return query;}};}},
    resend:{Resend:class{constructor(){assert.fail('No emails');}}},
    './delivery':{reportBucket:'consultation-reports',reportDeliveryService:()=>({})},'./pdf':{},
  },{process:{env:{SB_URL:'https://synthetic.invalid',SB_SERVICE_ROLE_KEY:'synthetic-service-key'}}});
  const runtime=consultationRuntime();
  assert.equal((await runtime.newsletter(rpcClient(own(false)))).state,'declined');assert.equal(calls.length,0);
  assert.equal((await runtime.newsletter(rpcClient(own(true)))).state,'existing_inactive');
  assert.deepEqual(calls,[['from','newsletter_audience_v1'],['select','newsletter_active'],['ilike','email','alex\\_100\\%+consultation@example.test'],['limit',2]]);
});

const secret='whsec_'+Buffer.from('synthetic-newsletter-isolation-secret').toString('base64');
const deliveryId='30000000-0000-4000-8000-000000000001';
function signed(payload,{timestamp=String(Math.floor(Date.now()/1000)),signatureValid=true}={}){
  const body=JSON.stringify(payload),id='msg_synthetic_newsletter_isolation';
  const signature=crypto.createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(`${id}.${timestamp}.${body}`).digest('base64');
  return new Request('https://example.test/api/consultations/resend-webhook',{method:'POST',body,headers:{'svix-id':id,'svix-timestamp':timestamp,'svix-signature':`v1,${signatureValid?signature:'invalid'}`}});
}
const statuses=['sent','delivered','delivery_delayed','failed','bounced','complained','suppressed','opened','clicked'];
for(const category of ['newsletter campaign','authentication verification','password recovery'])test(`signed ${category} events are acknowledged without any consultation lookup or mutation`,async()=>{
  for(const status of statuses)for(const tags of [undefined,null,{}, {campaign_id:'synthetic-campaign'}, {email_type:category}]){
    const payload={type:`email.${status}`,created_at:new Date().toISOString(),data:{email_id:'unrelated-provider-id',to:['synthetic@example.test'],tags}};
    const response=await consultationWebhook(signed(payload),secret,{reconcileEvent:async()=>assert.fail('Unrelated mail reached consultation records')});
    assert.equal(response.status,204);assert.equal(await response.text(),'');assert.equal(response.headers.get('Cache-Control'),'no-store');
  }
});

test('invalid and expired signatures are rejected even for unrelated newsletter events',async()=>{
  const payload={type:'email.delivered',data:{email_id:'unrelated',to:['synthetic@example.test']}};
  for(const options of [{signatureValid:false},{timestamp:'1'}])assert.equal((await consultationWebhook(signed(payload,options),secret,{reconcileEvent:async()=>assert.fail('Invalid event touched data')})).status,400);
});

test('consultation correlation also requires matching recipient and provider ID before recording an event',async()=>{
  const calls=[];
  const delivery=reportDeliveryService({worker:()=>({rpc:async(name,args)=>{
    calls.push([name,args]);assert.equal(name,'consultation_worker_input_v1');
    return {data:{id:deliveryId,recipient_email:'owner@example.test',provider_id:'consultation-provider-id'},error:null};
  }}),email:()=>assert.fail('No email send'),storage:{},render:()=>assert.fail('No rendering'),siteOrigin:()=> 'https://example.test'});
  for(const data of [
    {email_id:'newsletter-provider-id',to:['owner@example.test']},
    {email_id:'consultation-provider-id',to:['another@example.test']},
    {email_id:'consultation-provider-id',to:['owner@example.test','another@example.test']},
  ]){
    const result=await consultationWebhook(signed({type:'email.delivered',data:{...data,tags:{consultation_delivery_id:deliveryId}}}),secret,delivery);
    assert.equal(result.status,503);
  }
  assert.equal(calls.length,3); // Each lookup is followed by a rejection, never a delivery write.
});
