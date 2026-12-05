import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {loadIntegration} from '../scripts/load-consultation-integration.mjs';
const {handleConsultationRegistration:handle}=loadIntegration('registration',{}, {Error});
const {emptyProfile}=loadIntegration('database');
const profile={...emptyProfile(),firstName:'Alex',surname:'Synthetic',dateOfBirth:'1996-06-15',equationSex:'male',healthScreening:'No',medications:'No',recentIllness:'No'};
const payload={command:'10000000-0000-4000-8000-000000000009',token:'a'.repeat(64),email:'new@example.test',profile,consents:{privacy:true,assessment_processing:true,physical_assessment:false,metabolic_assessment:false,marketing:false}};
function request(body=payload,headers={}){return new Request('https://www.example.test/api/consultations/register',{method:'POST',headers:{Origin:'https://www.example.test','Content-Type':'application/json',...headers},body:JSON.stringify(body)});}
function fixture(){const calls=[];return {calls,register:async input=>{calls.push(JSON.parse(JSON.stringify(input)));return {state:'registered',finalPriceFils:0,marketingRequested:input.consents.marketing};}};}
test('account-free submission normalises recipient, preserves command, profile and optional consents',async()=>{
 for(const marketing of [false,true]){const d=fixture(),body={...payload,email:' NEW@EXAMPLE.TEST ',consents:{...payload.consents,marketing}};const r=await handle(request(body),d);assert.equal(r.status,200);assert.deepEqual(d.calls,JSON.parse(JSON.stringify([{...body,email:payload.email}])));assert.match(r.headers.get('cache-control'),/no-store/);assert.doesNotMatch(await r.text(),new RegExp(payload.command+'|'+payload.token+'|Synthetic'));}
});
test('retries pass the same command and exact submission to the database',async()=>{const d=fixture();await handle(request(),d);await handle(request(),d);assert.deepEqual(d.calls[0],d.calls[1]);});
test('rejects cross-origin, non-JSON, malformed token/email/command and privileged fields before RPC',async()=>{
 for(const [body,headers,status] of [[payload,{Origin:'https://evil.test'},403],[payload,{Origin:''},403],[payload,{'Content-Type':'text/plain'},415],... [{token:'bad'},{email:'a@b'},{command:'bad'},{password:'password'},{auth_user_id:'client'},{role:'admin'},{profile:{...profile,subscription:'vip'}}].map(change=>[{...payload,...change},{},400]),[{...payload,email:'x'.repeat(33000)},{},413]]){const d=fixture();assert.equal((await handle(request(body,headers),d)).status,status);assert.equal(d.calls.length,0);}
});
test('questionnaire validation rejects missing fields, impossible/future dates, malformed goals and screening',async()=>{
 for(const change of [{firstName:''},{surname:' '},{dateOfBirth:'2025-02-30'},{dateOfBirth:'2999-01-01'},{equationSex:null},{healthScreening:'Yes — '},{medications:''},{recentIllness:0},{trainingFrequency:1.5},{trainingFrequency:15},{goals:['ok',3]},{phone:'x'.repeat(4001)}]){const d=fixture();assert.equal((await handle(request({...payload,profile:{...profile,...change}}),d)).status,400);assert.equal(d.calls.length,0);}
});
test('consent is explicit boolean, privacy/processing mandatory, newsletter optional',async()=>{
 for(const consents of [{...payload.consents,privacy:false},{...payload.consents,assessment_processing:false},{...payload.consents,marketing:'false'},{privacy:true,assessment_processing:true},{...payload.consents,encrypted_attachment:true}]){const d=fixture();assert.equal((await handle(request({...payload,consents}),d)).status,400);assert.equal(d.calls.length,0);}
});
test('expired/revoked/used/mismatched invitations and service failures reveal no private diagnostics',async()=>{
 for(const [message,status] of [['CONSULTATION_INVITATION_UNAVAILABLE',400],['CONSULTATION_CONSENT_REQUIRED',400],['CONSULTATION_PROFILE_INVALID',400],['CONSULTATION_PUBLIC_DISABLED',503],['provider PRIVATE',503]]){const r=await handle(request(),{register:async()=>{throw new Error(message);}});assert.equal(r.status,status);assert.doesNotMatch(await r.text(),/PRIVATE|service_role/);}
});
test('runtime calls only the dedicated service RPC, no Auth or app/newsletter mutations',async()=>{
 const calls=[];const {consultationRegistrationRuntime}=loadIntegration('registrationRuntime',{'@supabase/supabase-js':{createClient:(url,key,options)=>{assert.equal(key,'synthetic-service');assert.equal(options.auth.persistSession,false);return {rpc:async(name,args)=>{calls.push({name,args});return {data:{state:'registered',finalPriceFils:0,marketingRequested:false},error:null};},get auth(){assert.fail('No Auth calls');},from(){assert.fail('No table writes');}};}}},{process:{env:{SB_URL:'https://synthetic.invalid',SB_SERVICE_ROLE_KEY:'synthetic-service'}}});
 assert.equal((await handle(request(),consultationRegistrationRuntime())).status,200);assert.equal(calls.length,1);assert.equal(calls[0].name,'consultation_register_without_account_v1');assert.equal(calls[0].args.p_command,payload.command);
});
test('retired endpoint cannot invoke any registration or Auth implementation',()=>{const source=fs.readFileSync('src/app/api/consultations/register-account/route.ts','utf8');assert.match(source,/status:410/);assert.doesNotMatch(source,/import |createUser|signUp/);const workflow=fs.readFileSync('src/app/consultations/_components/RegistrationWorkflow.tsx','utf8');assert.doesNotMatch(workflow,/useConsultationAccess|ConsultationSignIn|ConsultationCreateAccount|\/account\/consultations/);});

test('same-origin registration works behind the hosting proxy but mismatched origins still fail',async()=>{for(const origin of ['https://www.example.test','https://evil.test']){const r=new Request('http://localhost:3000/api/consultations/register',{method:'POST',headers:{Host:'www.example.test','x-forwarded-proto':'https',Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(payload)});assert.equal((await handle(r,fixture())).status,origin.includes('evil')?403:200);}});
