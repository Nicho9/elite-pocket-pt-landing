import { setup, key, ids, member, path } from "./database.mjs";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
const {query,one,sid,id,qa,progress,session,register,snapshot,close} = await setup();
try {
  const report=(p={})=>one("select public.post_workout_report_v2($1)",[{directory:true,...p}]);
  const detail=(participant=id,source="registration",historyOffset=0)=>report({participant,source,historyOffset}).then(r=>r.activity);
  for(const role of ["anon","authenticated","service_role"]) {
    for(const name of ["post_workout_activity_v1","post_workout_report_v2","save_webinar_activity","webinar_directory"]) {
      assert.equal(await one("select has_function_privilege($1,oid,'EXECUTE') from pg_proc where proname=$2",[role,name]),role==="service_role");
    }
    for(const rel of ["webinar_access.activity","webinar_access.qa_registrations","marketing_attribution.website_activity"]) {
      assert.equal(await one("select relrowsecurity and not has_table_privilege($1,oid,'SELECT,INSERT,UPDATE,DELETE') from pg_class where oid=$2::regclass",[role,rel]),true);
    }
  }
  const total = await report();
  assert.deepEqual([total.recorded_registrations,total.registered_participants,total.registered_completions,total.qa_count,total.directory.count],[1,1,0,1,3]);
  assert.equal((await report({audience:"qa"})).directory.rows[0].id,qa.id);
  assert.equal((await report({audience:"excluded"})).directory.count,1);
  assert.equal((await report({search:"CUSTOMER"})).directory.rows[0].sections,2);
  assert(!JSON.stringify(total).includes(key));
  assert.equal((await detail()).count,0);
  console.log("PASS migrations, unchanged historical records, role grants, RLS, QA separation, search and zero invented events");
  const visit = randomUUID(), memberVisit = randomUUID();
  const call=(events,seq=0,k=key,actor=null,s=sid,test=false)=>one(
    "select public.post_workout_activity_v1($1,$2,$3,'AE',$4)", [s,{page:path,visit:actor ? memberVisit : visit,seq,test,events},actor,k]);
  const event=(kind,more={})=>({kind,section:"lesson-3",ago:5,...more});
  const video=kind=>event(kind,{control:"lesson-video",slot:1});
  const events=[event("opened"),...["manual","quarter","half","threeQuarters","complete"].map(video),event("quizOpen"),
    event("submitted",{score:{correct:0,total:2}}),event("quizOpen"),event("submitted",{score:{correct:2,total:2}}),event("passed"),event("completed")];
  const before = await snapshot();
  await query("set local role service_role");
  assert.equal(await call(events,0,"0".repeat(32)),false);
  assert.equal(await call(events),true);
  assert.equal(await call(events),true);
  assert.equal(await call(events,0,"b".repeat(32)),true);
  assert.equal(await call(events,32,"b".repeat(32)),false,"no identity switch within a visit");
  const data = await detail();
  assert.equal((await detail(qa.id)).count,0);
  assert.equal(data.count,10);
  assert.deepEqual(data.history.filter(e=>e.kind==="submitted").map(e=>e.correct),[2,0]);
  assert.deepEqual([data.lessons[0].views,data.lessons[0].video,data.lessons[0].attempts,data.lessons[0].submissions,data.lessons[0].passes],[1,100,2,2,1]);
  await query("reset role");
  assert.deepEqual(await snapshot(),before);
  assert.equal(await one("select count(*)::int from marketing_attribution.website_activity where data::text like '%score%'"),0);
  const more = await register("customer","d".repeat(32));
  assert.equal(more.id,id);
  assert.deepEqual((await progress([],"d".repeat(32))).sections,[]);
  assert.deepEqual((await progress(ids)).sections,ids);
  assert.deepEqual((await progress(ids.slice(0,1))).sections,ids);
  assert.equal((await report()).registered_completions,1);
  assert.equal(await call([event("completed")],12),true);
  assert.equal((await detail()).count,11);
  await progress(ids.slice(0,3),null);
  assert.equal(await call([event("opened")],13,null,member),true);
  const account=(await report({search:"member@"})).directory.rows[0];
  assert.equal(account.sections,3);
  assert.equal((await detail(account.id,"member")).count,1);
  assert.equal((await detail()).count,11);
  console.log("PASS guest, duplicate batch, member isolation, 100% playback, failed and passed scores, repeat signup, saved completions");
  const tagged = await register("owner+eppt-qa-trial","f".repeat(32));
  assert.equal((await report({search:"eppt-qa"})).directory.rows[0].audience,"qa");
  assert.equal((await report({search:"eppt-qa"})).directory.rows[0].id,tagged.id);
  const testSession=await session();
  await call(events,0,key,null,testSession,true);
  assert.equal((await detail()).count,11);
  for(let i=0;i<3;i++) await call(Array.from({length:20},()=>event("opened")),20+i*20);
  assert.equal((await detail()).history.length,50);
  assert.equal((await detail(id,"registration",50)).history.length,21);
  await query("update webinar_access.activity set occurred_at=now()-interval '31 days' where seq=20");
  assert.equal((await detail()).count,51);
  await query("insert into marketing_attribution.customer_privacy_preferences values($1,now())",[member]);
  assert.equal((await detail(account.id,"member")).count,0);
  assert.equal(await call([event("opened")],102,null,member),false);
  await query("update marketing_attribution.sessions set consent_revoked_at=now() where id=$1",[sid]);
  assert.equal(await call(events,100),false);
  assert.equal((await detail()).count,0);
  await query("delete from marketing_attribution.website_activity where session_id=$1",[sid]);
  assert.equal(await one("select count(*)::int from webinar_access.activity"),0);
  assert.equal((await report()).registered_completions,1);
  const qaSession=await session();
  assert.equal(await call([event("opened")],0,"f".repeat(32),null,qaSession),true);
  assert.equal((await detail(tagged.id)).count,1);
  const site=await one("select public.marketing_website_report_v1(now()-interval '1 hour',statement_timestamp()+interval '1 hour')");
  assert.ok(!site.batches.some(b=>b.visitor===qaSession),"QA on a new device must stay out of customer funnels");
  console.log("PASS test-session suppression, pagination, withdrawal, cascade and preservation of completed lessons");
} finally {await close();}
