import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import vm from "node:vm";
import ts from "typescript";
function load(path,imports={},globals={}) {
 const {outputText}=ts.transpileModule(readFileSync(new URL("../"+path,import.meta.url),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});
 const module={exports:{}};vm.runInNewContext(outputText,{module,exports:module.exports,Request,Response,URL,AbortController,structuredClone,crypto,setTimeout,clearTimeout,require:name=>{assert.ok(name in imports,name);return imports[name];},...globals},{filename:path});return module.exports;
}
const typed=load("src/lib/vipCoaching/typedPrescriptions.ts");
const codec=load("src/lib/vipCoaching/recoveryCodec.ts");
const stores=load("src/lib/vipCoaching/draftStore.ts",{"./recoveryCodec":codec});
const model=load("src/lib/vipCoaching/training.ts",{"./typedPrescriptions":typed});
const fixtures=JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/vip-training/typed-programmes.json.gz",import.meta.url))));
const library={id:"00000000-0000-4000-8000-000000000004",name:"Squat",load_prescription_type:"dumbbell_load",bilateral_unilateral:"unilateral",instructions:null};
function document(){const d=model.newDocument();d.profile.total_weeks=1;d.profile.days_per_week=1;d.enrollment.training_days=["mon"];d.exercises=[model.exerciseRow(library,1,1,1,"strength","Lower",1)];return d;}
test("prescription edits preserve unknown contracts and replace the matching range",()=>{
 const r={...document().exercises[0],prescription_json:{sets_range:[2,4],tempo:"3010",future_metadata:{keep:true}}};const changed=model.editPrescription(r,"sets",5);assert.equal(changed.prescription_json.sets,5);assert.equal(changed.prescription_json.sets_range,undefined);assert.equal(changed.prescription_json.future_metadata.keep,true);assert.deepEqual(r.prescription_json.sets_range,[2,4]);
});
test("conditioning placeholders stay persisted but are not duplicated in the editor",()=>{
 const d=document();const placeholder={...d.exercises[0],block_type:"conditioning",block_order:2};d.exercises.push(placeholder);d.conditioning=[{...placeholder,id:"piece",exercise_id:undefined,piece_name:"Circuit"}];
 const rows=model.sessionRows(d,1,1);assert.equal(rows.length,2);assert.equal(rows[1].id,"piece");assert.equal(d.exercises.length,2);
});
test("exercise logging fields follow the catalogue contract",()=>{
 const r=document().exercises[0];assert.ok(model.prescriptionFields(r).some(f=>f.label==="Repetitions per side"));
 for(const [type,key] of [["time","duration_seconds"],["distance","distance_meters"]]){r.library={...library,load_prescription_type:type};const fields=model.prescriptionFields(r);assert.ok(fields.some(f=>f.key===key));assert.ok(!fields.some(f=>f.key==="reps"));}
 r.library={...library,instructions:"Library instruction"};assert.ok(!model.prescriptionFields(r).some(f=>f.key==="exercise_notes"));
});
test("session/week duplication produces independent rows and preserves prescriptions",()=>{
 const d=document();d.profile.total_weeks=2;const copy=model.duplicateWeek(d,1,2);assert.equal(d.exercises.length,1);assert.equal(copy.exercises.length,2);assert.notEqual(copy.exercises[0].id,copy.exercises[1].id);copy.exercises[1].prescription_json.reps=20;assert.equal(copy.exercises[0].prescription_json.reps,8);assert.equal(model.validateDocument(copy),null);
});
test("invalid schedules, conditioning-only sessions and specialised formats fail validation",()=>{
 const d=document();assert.equal(model.validateDocument(d),null);d.enrollment.training_days=["mon","mon"];assert.match(model.validateDocument(d),/training day/);d.enrollment.training_days=["mon"];d.exercises=[];assert.match(model.validateDocument(d),/library exercise/);d.profile.program_type="unsupported";assert.match(model.validateDocument(d),/viewing only/);
});
test("tab recovery survives remounts and storage failure; administrators are isolated",()=>{
 const {CoachingStore,coachingStore}=stores;const memory=new Map();const storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
 const first=new CoachingStore("admin:client",{draft:""},storage);first.set({draft:"Unsaved"});assert.equal(new CoachingStore("admin:client",{},storage).get().draft,"Unsaved");assert.equal(new CoachingStore("other:client",{draft:""},storage).get().draft,"");
 const unavailable=new CoachingStore("failed",{draft:""},{getItem(){throw Error();},setItem(){throw Error();}});unavailable.set({draft:"Still in memory"});assert.equal(unavailable.get().draft,"Still in memory");assert.match(unavailable.warning,/recovery/);
 coachingStore("a","client",{}).set({draft:1});assert.equal(coachingStore("b","client",{}).get().draft,undefined);
});
function accessFixture(){
 let cursor=0,slots=[],effects=[],callback,session={user:{id:"admin"},access_token:"token"},pending=null,denied=false,calls=0;const redirects=[];
 const hooks={createContext:()=>({Provider:"Provider"}),useContext:()=>null,useState(initial){const index=cursor++;slots[index]??={value:initial};return[slots[index].value,v=>{slots[index].value=typeof v==="function"?v(slots[index].value):v;}];},useEffect(fn,deps){const index=cursor++;if(!slots[index]||deps.some((d,i)=>d!==slots[index].deps[i])){slots[index]?.cleanup?.();slots[index]={deps};effects.push(()=>{slots[index].cleanup=fn();});}}};
 const client={auth:{getSession:async()=>({data:{session}}),onAuthStateChange(fn){callback=fn;return{data:{subscription:{unsubscribe(){}}}};}}};const router={replace:p=>redirects.push(p)};
 const {VipCoachingAccessProvider}=load("src/lib/vipCoaching/access.tsx",{react:hooks,"react/jsx-runtime":{jsx:(type,props)=>({type,props})},"next/navigation":{useRouter:()=>router},"@/lib/supabaseClient":{createBrowserSupabaseClient:()=>client}},{fetch:async()=>{calls++;if(pending)return pending;return Response.json(denied?{error:"Denied"}:{actorId:session.user.id},{status:denied?403:200});}});
 const render=()=>{cursor=0;effects=[];const tree=VipCoachingAccessProvider({children:"editor"});effects.forEach(f=>f());return tree.props.value;};
 return{render,redirects,get calls(){return calls;},event(name,next=session){session=next;callback(name,next);},deny(){denied=true;},defer(p){pending=p;},unmount(){slots.forEach(s=>s.cleanup?.());}};
}
const settle=()=>new Promise(r=>setTimeout(r,10));
test("same-user SIGNED_IN and token refresh keep the editor authorized while revalidating",async()=>{const f=accessFixture();assert.equal(f.render().status,"checking");await settle();assert.equal(f.render().status,"authorized");for(const event of ["SIGNED_IN","TOKEN_REFRESHED"]){f.event(event);assert.equal(f.render().status,"authorized");await settle();assert.equal(f.render().status,"authorized");}assert.equal(f.calls,3);f.unmount();});
test("signout/account changes hide content immediately and stale responses cannot restore access",async()=>{const f=accessFixture();f.render();await settle();assert.equal(f.render().status,"authorized");let resolve;f.defer(new Promise(r=>resolve=r));f.event("SIGNED_IN");await settle();f.event("SIGNED_OUT",null);assert.equal(f.render().status,"checking");resolve(Response.json({actorId:"admin"}));await settle();assert.notEqual(f.render().status,"authorized");assert.ok(f.redirects.includes("/login"));f.unmount();});
test("server revocation hides the editor after same-user revalidation",async()=>{const f=accessFixture();f.render();await settle();f.deny();f.event("SIGNED_IN");await settle();assert.equal(f.render().status,"error");f.unmount();});

const admin="00000000-0000-4000-8000-000000000001",client="00000000-0000-4000-8000-000000000003";
function serverFixture({token=true,allow=true,role=true,designated=true,dbError=null}={}) {
 const calls=[];const db={auth:{getUser:async()=>({data:{user:token?{id:admin}:null},error:token?null:{}})},rpc:async(name,args)=>{calls.push([name,args]);if(name==="is_admin")return{data:role};if(name==="vip_coaching_list_clients_v1")return{data:designated?[{user_id:client}]:[]};return{data:{profile:null},error:dbError};}};
 const server=load("src/lib/vipCoaching/server.ts",{"server-only":{},"@supabase/supabase-js":{createClient:()=>db}},{process:{env:{NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",SUPABASE_SERVICE_ROLE_KEY:"fixture",VIP_COACHING_ADMIN_IDS:allow?admin:client}}});
 const api=load("src/lib/vipCoaching/trainingServer.ts",{"server-only":{},"./server":server,"./training":model,"./programmingLibrary":{}});
 return{calls,request:async(action,body)=>api.handleVipTraining(new Request("https://local.test/api/admin/vip-clients/"+client+"/training",{method:action==="save"?"PUT":"GET",headers:{Authorization:"Bearer token","Content-Type":"application/json"},...(action==="save"?{body:JSON.stringify(body??{version:"a".repeat(32),document:document(),replace:false,actorId:client})}:{})}),client,action)};
}
for(const action of ["read","save","exercises"])for(const [label,options,status]of [["expired token",{token:false},401],["unallowlisted admin",{allow:false},403],["ordinary role",{role:false},403],["undesignated client",{designated:false},404]])test(`${action} rejects ${label} before programme access`,async()=>{const f=serverFixture(options);assert.equal((await f.request(action)).status,status);assert.ok(f.calls.every(([name])=>["is_admin","vip_coaching_list_clients_v1"].includes(name)));});
test("training writer forwards the verified actor and client to one transactional RPC",async()=>{const f=serverFixture();const response=await f.request("save");assert.equal(response.status,200);const call=f.calls.at(-1);assert.equal(call[0],"vip_training_save_v2");assert.equal(call[1].p_actor_id,admin);assert.equal(call[1].p_client_id,client);assert.equal(response.headers.get("cache-control"),"private, no-store");});
test("save rejects malformed documents and reports stale programme conflicts without secrets",async()=>{assert.equal((await serverFixture().request("save",{document:{}})).status,400);const response=await serverFixture({dbError:{code:"40001",message:"private internal details"}}).request("save");assert.equal(response.status,409);assert.doesNotMatch(await response.text(),/private internal/);});

for (const kind of ["fl","fat"]) test(`${kind}: real typed preparation and working targets populate without generic fields`,()=>{
 const snapshot=fixtures[kind];assert.equal(typed.canEditDraft(snapshot),true);
 assert.equal(snapshot.profile.total_weeks,12);assert.equal(snapshot.profile.days_per_week,6);
 for(const row of [...snapshot.exercises,...snapshot.conditioning]) {
  const fields=model.prescriptionFields(row);assert.ok(fields.length>0);
  for(const field of fields)assert.notEqual(typed.prescriptionValue(row,field.key),"",`${kind}: ${row.exercise_name || row.piece_name} ${field.key}`);
 }
 const prep=snapshot.exercises[0],fields=model.prescriptionFields(prep);
 if(kind==="fl") {assert.equal(typed.prescriptionValue(prep,"duration_seconds"),60);assert.ok(fields.some(f=>f.key==="instructions"));assert.ok(!fields.some(f=>f.key==="sets"||f.key==="reps"));}
 else {assert.equal(typed.prescriptionValue(prep,"prescription.target.value"),8);assert.equal(fields.find(f=>f.key==="prescription.target.value").label,"Repetitions per side");}
});
test("typed edits retain all unknown metadata, identities, units and source baseline",()=>{
 for(const kind of ["fl","fat"]) {
  const row=fixtures[kind].exercises.find(r=>r.block_type===(kind==="fl"?"main_strength":"main"));
  assert.ok(row);const before=JSON.stringify(row),key=kind==="fl"?"target.reps_min":"prescription.target.value";
  const changed=model.editPrescription(row,key,7);assert.equal(typed.prescriptionValue(changed,key),7);assert.equal(JSON.stringify(row),before);assert.equal(changed.exercise_id,row.exercise_id);
  if(kind==="fl") {assert.equal(changed.prescription_json.target.reps_max,7);assert.equal(changed.prescription_json.target.reps,7);assert.deepEqual(changed.prescription_json._fl_writer,row.prescription_json._fl_writer);}
  else {assert.deepEqual(changed.prescription_json.semantics,row.prescription_json.semantics);assert.deepEqual(changed.prescription_json.result_schema,row.prescription_json.result_schema);}
 }
 const fixed=fixtures.fl.exercises.find(r=>r.prescription_json.target?.optional_set_contract);assert.ok(fixed);
 assert.equal(model.editPrescription(fixed,"target.sets",8),fixed);
 const offset=fixtures.fl.exercises.find(r=>r.prescription_json.target?.offset_contract);assert.ok(offset);assert.equal(model.editPrescription(offset,"target.sets",8),offset);
});
test("conditioning maps every retained Fat Loss V2 format and FL movement units",()=>{
 assert.equal(new Set(fixtures.fat_formats.map(r=>r.format_type)).size,12);
 for(const row of fixtures.fat_formats) {
  const fields=model.prescriptionFields(row);assert.ok(fields.length>0,row.format_type);
  row.prescription_json.stages.forEach((s,i)=>s.targets?.forEach((t,j)=>assert.ok(fields.some(f=>f.key===`stages.${i}.targets.${j}.value`),row.format_type)));
 }
 for(const row of fixtures.fl.conditioning) {
  const fields=model.prescriptionFields(row);assert.ok(fields.some(f=>f.key==="prescribed_block_seconds"));
  row.prescription_json.movements.forEach((m,i)=>{if(m.target.value!==undefined)assert.ok(fields.some(f=>f.key===`movements.${i}.target.value`));});
 }
});
test("release lock permits local creation but inconsistent and unknown versions stay locked",()=>{
 const snap={...model.newDocument(),editable:false,reason:"Manual assignment is locked until the compatible mobile release is enabled",locked:[]};
 assert.equal(typed.canEditDraft(snap),true);assert.equal(typed.canEditDraft({...snap,reason:"Multiple active programmes require review before editing."}),false);
 const unsupported=structuredClone(fixtures.fl);unsupported.exercises[0].prescription_json._fl_writer.writer_version=99;assert.equal(typed.canEditDraft(unsupported),false);
 const mismatch=structuredClone(fixtures.fl);mismatch.enrollment.workout_generator_profile_id="another";assert.equal(typed.canEditDraft(mismatch),false);
});
test("full 72-session recovery is lossless, fits browser quota, and never aliases equal objects",()=>{
 const value={...model.emptyDraft(),snapshot:fixtures.fl,document:fixtures.fl};const record={version:1,key:"fixture",value};
 const old=JSON.stringify(record),encoded=codec.encodeRecovery(record);
 assert.ok(old.length>5*1024*1024,`must reproduce quota-sized payload: ${old.length}`);
 assert.ok(encoded.length<2*1024*1024,`compressed: ${encoded.length}`);
 assert.equal(JSON.stringify(codec.decodeRecovery(encoded)),old);
 const aliases=codec.decodeRecovery(codec.encodeRecovery({a:[],b:[]}));aliases.a.push(1);assert.equal(aliases.b.length,0);
 const restored=codec.decodeRecovery(encoded);restored.value.document.exercises[0].prescription_json.duration_seconds=999;
 assert.equal(restored.value.snapshot.exercises[0].prescription_json.duration_seconds,60);
 console.log(`Recovery: ${old.length} → ${encoded.length} characters (${Math.round(encoded.length/old.length*100)}%).`);
});
test("legacy recovery loads, quota error is explicit and clears after a successful write",()=>{
 let raw=JSON.stringify({version:1,key:"legacy",value:{draft:1}}),full=true;
 const storage={getItem:()=>raw,setItem:(k,v)=>{if(full)throw {name:"QuotaExceededError"};raw=v;}};
 const state=new stores.CoachingStore("legacy",{},storage);assert.equal(state.get().draft,1);state.set({draft:2});assert.match(state.warning,/storage is full/);assert.equal(state.get().draft,2);
 full=false;state.set({draft:3});assert.equal(state.warning,"");assert.equal(new stores.CoachingStore("legacy",{},storage).get().draft,3);
});
for(const kind of ["fl","fat"])test(`${kind} typed live writes reach only the incremental transactional writer`,async()=>{
 const f=serverFixture();const response=await f.request("save",{version:"a".repeat(32),replace:false,document:fixtures[kind]});
 assert.equal(response.status,200);assert.equal(f.calls.at(-1)[0],"vip_training_save_v2");
});
const manual=load("src/lib/vipCoaching/manualPrescriptions.ts",{"./training":model,"./typedPrescriptions":typed});
test("Fat Loss conditioning edits keep timer and completion durations consistent",()=>{
 const intervals=fixtures.fat_formats.find(r=>r.format_type==="time_intervals");
 const changed=typed.editTypedPrescription(intervals,"stages.0.work_seconds",90);
 assert.equal(changed.prescription_json.duration_seconds,990);assert.equal(changed.prescription_json.stages[0].duration_seconds,990);
 assert.equal(intervals.prescription_json.duration_seconds,720);
 const noFinal=structuredClone(intervals);noFinal.prescription_json.duration_seconds=700;noFinal.prescription_json.stages[0].duration_seconds=700;
 assert.equal(typed.editTypedPrescription(noFinal,"stages.0.work_seconds",90).prescription_json.duration_seconds,970);
 const mixed=fixtures.fat_formats.find(r=>r.format_type==="multiple_amrap_blocks");
 assert.equal(typed.editTypedPrescription(mixed,"stages.1.duration_seconds",90).prescription_json.duration_seconds,750);
 const emom=fixtures.fat_formats.find(r=>r.format_type==="alternating_emom");
 assert.equal(typed.editTypedPrescription(emom,"stages.0.rounds",6).prescription_json.duration_seconds,720);
 assert.equal(typed.editTypedPrescription(intervals,"duration_seconds",1),intervals);
 assert.equal(manual.newTypedConditioning("fat_loss","continuous_aerobic").duration_seconds,600);
 assert.equal(manual.newTypedConditioning("fat_loss","for_time_2").duration_seconds,null);
 const stages=structuredClone(mixed.prescription_json.stages);stages.splice(1,1);
 assert.equal(typed.synchroniseFatConditioningClock({...mixed.prescription_json,stages}).duration_seconds,660);
});
test("manual structural edits retain typed contracts without generator selection filters",()=>{
 for(const kind of ["fl","fat"]) {
  const doc=structuredClone(fixtures[kind]),source=doc.exercises.find(r=>r.block_type===(kind==="fl"?"main_strength":"main"));
  const lib={...library,id:source.exercise_id,name:source.exercise_name,fl_prescription:source.prescription_json,fat_loss_binding:source.prescription_json};
  const row=manual.manualExerciseRow(doc,lib,2,1,99,source.block_type,"Coach choice",1);
  assert.equal(row.exercise_id,source.exercise_id);assert.equal(row.block_order,99);assert.equal(typed.typedKind(row),kind==="fl"?"functional_longevity":"fat_loss_v2");
  assert.equal(model.validateDocument(doc),null);
  const duplicate=model.duplicateWeek(doc,2,3);assert.ok(duplicate.exercises.some(r=>r.week_number===3&&r.exercise_id===row.exercise_id));
  const moved=manual.moveBlock(doc,2,1,source.block_order,99);assert.ok(moved.exercises.some(r=>r.week_number===2&&r.block_order===99));
  const compact=manual.compactDocument(doc);assert.ok(compact.exercises.every(r=>!r.library&&!r.resolved));assert.ok(doc.exercises.some(r=>r.library));
 }
 assert.throws(()=>manual.manualExerciseRow(fixtures.fat,library,2,1,1,"main","Main",1),/verified Fat Loss V2 logging binding/);
});

test("copied sessions inherit destination phase and conditioning edits keep quantity mirrors consistent",()=>{
 const doc=document();doc.profile.total_weeks=2;doc.exercises.push({...structuredClone(doc.exercises[0]),id:"destination",week_number:2,phase_name:"Build"});
 assert.equal(model.duplicateSession(doc,1,1,2,1).exercises.find(r=>r.week_number===2).phase_name,"Build");
 const r=fixtures.fat.conditioning[0];const updated=model.editPrescription(r,"stages.0.targets.0.value",123);
 assert.equal(updated.prescription_json.stages[0].targets[0].value,123);assert.equal(updated.prescription_json.stages[0].targets[0].exercise.prescription.target.value,123);
 assert.notEqual(r.prescription_json.stages[0].targets[0].value,123);
});
