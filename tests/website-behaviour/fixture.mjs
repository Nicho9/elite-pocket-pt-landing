import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { setup } from "../webinar-activity/database.mjs";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

export const admin = "11111111-1111-4111-8111-111111111111";
export const customer = "22222222-2222-4222-8222-222222222222";
export async function fixture() {
  const {db,query,one,progress,close,snapshot}=await setup();
  const before=await snapshot();
  const files=readdirSync("supabase/migrations").filter(f=>f.endsWith("_anonymous_website_counts.sql"));
  assert.equal(files.length,1);
  const ddl=readFileSync("supabase/migrations/"+files[0],"utf8").replace(/^begin;$/im,"").replace(/^commit;$/im,"");
  assert.doesNotMatch(ddl,/^(commit|rollback|end);/im);
  await db.query(`create schema meta_paid;
    create table meta_paid.daily(ad_id text, campaign_id text, report_day date);
    create table meta_paid.campaigns(campaign_id text);
    insert into meta_paid.campaigns values ('7001');
    insert into meta_paid.daily select id::text, '7001',current_date from generate_series(101,103) id;
    savepoint daily;`);
  await db.query(ddl);
  await db.query("rollback to daily");
  assert.equal(await one("select to_regclass('marketing_attribution.website_daily')"),null);
  await db.query(ddl);
  assert.deepEqual(await snapshot(),before);
  for (const role of ["anon","authenticated","service_role"]) {
    for (const name of ["append","report","paid","count","totals"]) {
      assert.equal(await one("select has_function_privilege($1,oid,'EXECUTE') from pg_proc where proname=$2",
        [role,"marketing_website_"+name+"_v1"]),role==="service_role");
    }
    assert.equal(await one("select has_table_privilege($1,'marketing_attribution.website_daily','SELECT')",[role]),false);
    assert.equal(await one("select has_table_privilege($1,'marketing_attribution.website_activity','SELECT')",[role]),false);
  }
  await db.query("set local role service_role");
  assert.deepEqual((await one("select public.marketing_website_report_v1(now(),now())")).batches,[]);
  await db.query("reset role");
  const observations = [], problems = [];
  const api = createServer(async (req,res) => {
    res.setHeader("Content-Type","application/json");
    res.setHeader("Access-Control-Allow-Origin","*");
    res.setHeader("Access-Control-Allow-Headers","*");
    if (req.method==="OPTIONS") return res.end();
    const send = data => res.end(JSON.stringify(data));
    try {
      const auth = req.headers.authorization;
      const path = req.url.split("?")[0];
      if (path==="/auth/v1/user") return send({id:auth==="Bearer fixture-admin"?admin:customer,role:"authenticated"});
      if (path==="/rest/v1/User") return send({role:auth==="Bearer fixture-admin"?"admin":"user"});
      if (path==="/rest/v1/v_user_has_active_subscription") return send({has_access:true});
      const chunks=[];
      for await(const chunk of req) chunks.push(chunk);
      const body=JSON.parse(Buffer.concat(chunks).toString() || "{}");
      const fn=path.split("/").at(-1);
      switch(fn) {
        case "marketing_create_session_v1":return send(await one("insert into marketing_attribution.sessions default values returning id"));
        case "marketing_session_valid_v1":return send(await one("select exists(select from marketing_attribution.sessions where id=$1 and consent_revoked_at is null)",[body.p_session_id]));
        case "marketing_rate_limit_v1":case "marketing_record_store_click_v1":return send(true);
        case "marketing_revoke_session_v1":
          await query("update marketing_attribution.sessions set consent_revoked_at=statement_timestamp() where id=$1",[body.p_session_id]);return send(true);
        case "marketing_resolve_link_v1":return send({destination_path:"/"});
        case "marketing_record_utm_v2":case "marketing_record_referral_v2":case "marketing_record_touch_v2":
          await query("insert into marketing_attribution.touchpoints values($1,$2,$3,$4,$5,$6,$7,$8,statement_timestamp()) on conflict do nothing",[
            body.p_session_id,body.p_event_key,body.p_source,body.p_campaign,body.p_advertising?.campaignId,body.p_advertising?.adId,
            body.p_source || "eppt",body.p_link_code]);
          observations.push(body);
          return send(true);
        case "post_workout_activity_v1":
          return send(await one("select public.post_workout_activity_v1($1,$2,$3,$4,$5)",
            [body.sid,body.payload,body.actor,body.country,body.learner_key]));
        case "marketing_website_append_v1":
          return send(await one("select public.marketing_website_append_v1($1,$2,$3,$4)",[body.sid,body.payload,body.actor,body.country]));
        case "marketing_website_count_v1":
          return send(await one("select public.marketing_website_count_v1($1,$2)",[body.payload,body.region]));
        case "marketing_website_totals_v1":
          return send(await one("select public.marketing_website_totals_v1($1,$2,$3)",[body.lo,body.hi,body.selected]));
        case "marketing_website_report_v1":
          return send(await one("select public.marketing_website_report_v1($1,$2)",[body.lo,body.hi]));
        default:throw Error("Unexpected fixture call "+path);
      }
    } catch(e) { problems.push(e.message);res.statusCode=500;send({error:e.message}); }
  });
  await new Promise(resolve=>api.listen(43129,"127.0.0.1",resolve));
  return {db,query,one,progress,observations,problems,async close(){
    api.close(); await close();
  }};
}

export async function receiptChecks({query,one}) {
  const sid = await one("insert into marketing_attribution.sessions default values returning id");
  const call = payload => one("select public.marketing_website_append_v1($1,$2,null,'AE')",[sid,payload]);
  const batch={visit:randomUUID(),seq:0,page:"/",device:"desktop",events:[{kind:"view",section:"page"}]};
  await call(batch);await call(batch);
  assert.equal(await one("select count(*)::int from marketing_attribution.website_activity where session_id=$1",[sid]),1);
  const app = {kind:"vip",ref:randomUUID()};
  await call(app);await call(app);
  const id = randomUUID();
  await query("insert into marketing_attribution.lead_registrations select $1,null,waitlist_id,registered_at,'webinar','post-workout-nutrition' from webinar_access.registrations where name='customer'",[sid]);
  await query("insert into analysis48.diary values($1,statement_timestamp(),statement_timestamp(),statement_timestamp(),null),($1,null,now(),now(),null)",[sid]);
  const report = () => one("select public.marketing_website_report_v1(now()-interval '1 hour',statement_timestamp()+interval '1 hour')");
  assert.deepEqual((await report()).facts.map(f=>f.kind).sort(),["analysis","diary","vip","webinar"]);
  await query("insert into stripe_lifecycle.bindings values($1,'price',$2,'sub',true)",[id,customer]);
  await query("insert into stripe_lifecycle.prices values('price','product',null)");
  await query("insert into commercial_reporting.events values($1,$2,'key',$3,now(),'Production','stripe','purchase')",
    [id,customer,{transaction_id:"transaction",payment_status:"paid"}]);
  const paid=()=>one("select public.marketing_website_paid_v1('sub',$1,'price')",[customer]);
  assert.equal(await paid(),null);
  await query("insert into commercial_reporting.transactions values('key',$1,'transaction','product','Production','stripe',false,now(),$2)",
    [customer,{status:"verified",basis:"stripe_captured_charge",amount:"29.00"}]);
  assert.ok(await paid());
  await query("update commercial_reporting.transactions set refunded=true");
  assert.equal(await paid(),null);
  await query("update marketing_attribution.sessions set consent_revoked_at=statement_timestamp() where id=$1",[sid]);
  assert.equal(await call(batch),false);
  assert.equal((await report()).batches.length,0);
  console.log("PASS SQL privileges, deduplication, revocation, VIP, webinar, verified analysis, submitted diary and verified / missing / refunded Stripe transaction");
}
