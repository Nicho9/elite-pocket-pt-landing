// Disposable local PG17 only. Run inside one rollback-only test transaction.
import {readFileSync as read, readdirSync} from "node:fs";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {Client} from "pg";
export const course = JSON.parse(read("tests/fixtures/post-workout-webinar.json"));
export const ids = course.sections.map(s=>s.id);
export const member = "22222222-2222-4222-8222-222222222222";
export const key = "a".repeat(32);
export const path = "/vip-webinars/post-workout-nutrition";

export async function setup() {
  const host = process.env.WEBINAR_TEST_SOCKET;
  assert.match(host||"", /^\/private\/tmp\/eppt-webinar-checks\.[a-zA-Z0-9]+$/);
  const db = new Client({host,port:55913,database:"postgres",user:process.env.USER});
  await db.connect();
  const query = async (sql,args=[]) => (await db.query(sql,args)).rows;
  const one = async (sql,args) => Object.values((await query(sql,args))[0])[0];
  const tx = file => {
    const sql = read(file,"utf8").replace(/^begin;$/im,"").replace(/^commit;$/im,"");
    assert.doesNotMatch(sql,/^(commit|rollback|end);/im);
    return sql;
  };
  try {
    await db.query("begin");
    const fixture = tx("tests/website-behaviour/fixture.sql")
      .replace(/^create schema webinar_access;$/m,"").replace(/^create table webinar_access.registrations.*$/m,"");
    await db.query(fixture + "\n" + tx("tests/webinar-activity/setup.sql"));
    await db.query(tx("supabase/migrations/20261228123500_post_workout_webinar.sql"));
    const webinar = randomUUID();
    await query("insert into public.vip_webinars(id,slug) values($1,'post-workout-nutrition')",[webinar]);
    await query("insert into public.vip_webinar_sections select id,$1,ord from unnest($2::uuid[]) with ordinality t(id,ord)",[webinar,ids]);
    await query('insert into public."User" values($1,\'member@example.org\')',[member]);
    const register = async (name,key) => one("select public.post_workout_register_v1($1)",[{name,email:name+"@example.org",consent:true,key}]);
    const progress = (sections,k=key) => one("select public.post_workout_progress_v1($1)",[{sections,...(k?{key:k}:{member})}]);
    const session = ()=>one("insert into marketing_attribution.sessions default values returning id");
    const sid = await session(), qaSid = await session();
    const {id} = await register("customer",key);
    const qa = await register("rehearsal","b".repeat(32));
    await register("internal","c".repeat(32));
    await progress(ids.slice(0,2));
    await progress(ids,"b".repeat(32));
    await query("insert into marketing_attribution.touchpoints(session_id,event_key,utm_source,recorded_at) values($1,gen_random_uuid(),'owner_qa',now()-interval '1 minute')",[qaSid]);
    await query("insert into marketing_attribution.lead_registrations select $1,gen_random_uuid(),waitlist_id,registered_at,'webinar','post-workout-nutrition' from webinar_access.registrations where id=$2",[qaSid,qa.id]);
    const snapshot = ()=>one("select jsonb_build_array((select jsonb_agg(r order by id) from webinar_access.registrations r),(select jsonb_agg(p order by browser_key) from webinar_access.progress p),(select jsonb_agg(m order by id) from public.vip_webinar_user_progress m))");
    const before = await snapshot();
    const matches = readdirSync("supabase/migrations").filter(f=>f.endsWith("_combined_marketing_analytics.sql"));
    assert.equal(matches.length,1);
    const migration = tx("supabase/migrations/"+matches[0]);
    await db.query("savepoint before_analytics");
    await db.query(migration);
    assert.deepEqual(await snapshot(),before,"migration preserved every old row");
    await db.query("rollback to before_analytics");
    assert.equal(await one("select to_regclass('marketing_attribution.website_activity')"),null);
    assert.equal(await one("select to_regclass('webinar_access.activity')"),null);
    assert.deepEqual(await snapshot(),before,"rollback preserved every old row");
    await db.query(migration);
    assert.deepEqual(await snapshot(),before,"reapply preserved every old row");
    return {db,query,one,register,progress,session,sid,qaSid,id,qa,snapshot,close:async()=>{await db.query("rollback");await db.end();}};
  } catch (e) { await db.end(); throw e; }
}
