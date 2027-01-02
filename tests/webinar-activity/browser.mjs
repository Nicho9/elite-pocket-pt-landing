// Run from an isolated webpack build with the loopback public Supabase URL below.
// Browser uses production bundles. Only local HTTP, a test socket and synthetic data.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {createHmac,randomBytes,randomUUID} from "node:crypto";
import {spawn,execFileSync} from "node:child_process";
import {setTimeout as wait} from "node:timers/promises";
import {course,setup,member,path} from "./database.mjs";
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
globalThis.AsyncLocalStorage ??= require("node:async_hooks").AsyncLocalStorage;
const {NextRequest} = require("next/server");
const base = "http://localhost:46199", supa = "http://127.0.0.1:46231";
const secret = randomBytes(32).toString("hex");
Object.assign(process.env,{NODE_ENV:"production",VERCEL_ENV:"production",MARKETING_SESSION_SECRET:secret,
  POST_WORKOUT_WEBINAR_SESSION_SECRET:secret, SB_URL:supa, NEXT_PUBLIC_SUPABASE_URL:supa,
  SB_SERVICE_ROLE_KEY:"local-test-server",SB_ANON_KEY:"local-test",NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-anon",
  WEBSITE_BEHAVIOUR_ENABLED:"false",WEBINAR_ACTIVITY_ENABLED:"true",MARKETING_INDIVIDUAL_ATTRIBUTION_ENABLED:"true",NEXT_TELEMETRY_DISABLED:"1"});
const getRoute = name => require(process.cwd()+"/.next/server/app/api/"+name+"/route.js").routeModule.userland.POST;
const activity = getRoute("marketing/behaviour");
const directory = getRoute("admin/webinars/registrations");
const {one,query,session,id,close} = await setup();
let browser,server;
const errors=[], received=[];
const api = createServer(async(req,res)=>{
  const send = (data,status=200)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));};
  try {
    const route = req.url.split("?")[0].split("/").at(-1);
    const admin = req.headers.authorization==="Bearer local-admin";
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=JSON.parse(Buffer.concat(chunks).toString()||"{}");
    if(route==="user")return send({id:member,role:"authenticated"});
    if(route==="User")return send({role:admin?"admin":"member"});
    if(route==="vip_webinars")return send(course.webinar);
    if(route==="marketing_create_session_v1")return send(await session());
    if(route==="marketing_rate_limit_v1")return send(true);
    if(route==="post_workout_activity_v1")return send(await one("select public.post_workout_activity_v1($1,$2,$3,$4,$5)",
      [body.sid,body.payload,body.actor,body.country,body.learner_key]));
    if(route==="post_workout_report_v2")return send(await one("select public.post_workout_report_v2($1)",[body.p]));
    if(route==="post_workout_progress_v1")return send(await one("select public.post_workout_progress_v1($1)",[body.p]));
    if(route==="marketing_website_append_v1")return send(await one("select public.marketing_website_append_v1($1,$2,$3,$4)",
      [body.sid,body.payload,body.actor,body.country]));
    errors.push("Unexpected fixture RPC "+route);send({},400);
  } catch(e){errors.push(e.message);send({},500);}
});
const origin="https://www.elitepocketpt.com"; // simulated NextRequest only
const request=(payload,headers={})=>new NextRequest(origin+"/api/marketing/behaviour",{
  method:"POST",headers:{"Content-Type":"application/json",origin,...headers},body:JSON.stringify(payload)});
try{
  await new Promise(resolve=>api.listen(46231,"127.0.0.1",resolve));
  const accept=getRoute("marketing/consent");
  process.env.VERCEL="1";
  const grant=await accept(request({},{"x-marketing-consent":"accepted","x-website-behaviour":"webinar-v1",
    "x-vercel-forwarded-for":"127.0.0.1"}));
  delete process.env.VERCEL;
  assert.equal(grant.status,200);
  assert.match(grant.headers.get("set-cookie"),/eppt_website_behaviour=webinar-v1/);
  const now=Math.floor(Date.now()/1000);
  const sid=await session(), sessionBody=sid+"."+(now+3600);
  const marketing=sessionBody+"."+createHmac("sha256",secret).update("eppt-marketing-v1:"+sessionBody).digest("hex");
  const nonce="e".repeat(32);
  await query("insert into webinar_access.progress(browser_key,registration_id) values($1,$2)",[nonce,id]);
  const body=Buffer.from(JSON.stringify({v:1,slug:"post-workout-nutrition",consent:"website-newsletter-v1",iat:now,
    exp:now+30*86400,nonce})).toString("base64url");
  const k=createHmac("sha256",secret).update("elite-pocket-pt/post-workout-webinar/v1").digest();
  const token=body+"."+createHmac("sha256",k).update(body).digest("base64url");
  const cookies="eppt_marketing_consent=v1:accepted; eppt_website_behaviour=webinar-v1; eppt_marketing_session="+marketing;
  const cookie=cookies+"; elite_post_workout_webinar_access="+token;
  const batch={page:path,device:"desktop",visit:randomUUID(),seq:1,touch:null,test:false,
    events:[{kind:"submitted",section:"lesson-1",ago:0,score:{correct:0,total:1}}]};
  for(const headers of [{},{cookie:cookies},{cookie:cookie+"x"},{cookie,origin:"https://example.org"},
    {cookie,"sec-gpc":"1"},{cookie:cookie.replace("behaviour=webinar-v1","behaviour=no")}]){
    assert.equal((await activity(request(batch,headers))).status,403);
  }
  const home = {...batch,page:"/",seq:0,events:[{kind:"view",section:"page",ago:0}]};
  assert.equal((await activity(request(home,{cookie}))).status,403);
  process.env.WEBSITE_BEHAVIOUR_ENABLED="true";
  assert.equal((await activity(request(home,{cookie}))).status,403);
  assert.equal((await activity(request(home,{cookie:cookie.replace("webinar-v1","v1")}))).status,204);
  // Exercise the wider approved grant with both switches live for the full journey.
  const combinedCookie=cookie.replace("webinar-v1","v1");
  for(const invalid of [{...batch,registration_id:id},{...batch,page:"/"},
    {...batch,events:[{...batch.events[0],answer:"private"}]},
    {...batch,events:[{...batch.events[0],score:{correct:2,total:1}}]}]){
    assert.equal((await activity(request(invalid,{cookie}))).status,400);
  }
  for(const [auth,status] of [["",401],["Bearer local-member",403],["Bearer local-admin",200]]){
    assert.equal((await directory(request({offset:0,search:""},{authorization:auth}))).status,status);
  }
  console.log("PASS compiled routes enforce consent, GPC, origin, participant credentials, score shape, privacy and admin role");
  const media=execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=c=blue:s=320x180:r=25:d=2","-c:v","libvpx","-f","webm","pipe:1"]);
  server=spawn(process.execPath,[require.resolve("next/dist/bin/next"),"start","--hostname","localhost","-p","46199"],{stdio:"inherit"});
  for(let i=0;i<80;i++) {
    if(server.exitCode!==null)throw Error("Local Next server stopped");
    try{if((await fetch(base+"/api/marketing/status")).ok)break;}catch{}
    await wait(125);
  }
  const status=await (await fetch(base+"/api/marketing/status",{headers:{cookie:combinedCookie}})).json();
  assert.equal(status.webinarOnly,false);
  assert.equal(status.behaviour,true);
  const direct=await fetch(base+"/api/post-workout-webinar/progress",{method:"POST",
    headers:{"content-type":"application/json",cookie,origin:base},body:JSON.stringify({sections:[]})});
  assert.equal(direct.status,200);
  assert.deepEqual((await direct.json()).sections,[]);
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE});
  const context=await browser.newContext({viewport:{width:1150,height:860}});
  await context.addCookies([{url:base,name:"elite_post_workout_webinar_access",value:token,httpOnly:true}]);
  const data=structuredClone(course);
  data.tracking=true;
  for(const b of data.contentBlocks)if(b.content_type==="video")b.media_url=base+"/sample.webm";
  let consent=true;
  await context.route("**/*",async route=>{
    const req=route.request(), u=new URL(req.url());
    const json=(value,status=200)=>route.fulfill({status,json:value});
    if(u.origin===supa){
      if(u.pathname==="/rest/v1/User")return json({role:"admin"});
      if(u.pathname==="/rest/v1/vip_webinars")return json([course.webinar]);
      return json([]);
    }
    if(u.origin!==base)return route.abort();
    if(u.pathname==="/sample.webm")return route.fulfill({contentType:"video/webm",body:media});
    if(u.pathname==="/api/post-workout-webinar")return json(data);
    if(u.pathname==="/api/marketing/status")return json(consent ? status : {consent:"declined",behaviour:false,enabled:true});
    if(u.pathname==="/api/marketing/behaviour"){
      const b=req.postDataJSON();
      const r=await activity(request(b,{cookie:combinedCookie}));
      if(r.status!==204)errors.push("collector status "+r.status);
      received.push(b);return route.fulfill({status:r.status});
    }
    if(u.pathname.startsWith("/api/")&&!["/api/post-workout-webinar/progress","/api/admin/webinars/registrations"].includes(u.pathname))
      return json({recorded:false});
    if(u.pathname.startsWith("/_next/image"))return route.abort();
    return route.continue();
  });
  const p=await context.newPage();
  p.setDefaultTimeout(9000);
  p.on("pageerror",e=>errors.push(e.message));
  await p.goto(base+path);
  for(let i=1;i<=7;i++){
    const lesson=p.locator('[data-pwn-chapter="'+i+'"]');
    await lesson.waitFor();
    if(i===1){
      await p.waitForTimeout(500);
      await lesson.locator("video").first().evaluate(async v=>{
        v.muted=true;
        await v.play();
        await new Promise(resolve=>v.addEventListener("ended",resolve,{once:true}));
      });
    }
    await lesson.locator("[data-pwn-completion]").click();
    if(i<=5){
      const dialog=p.locator("dialog[open]");
      const choose=async wrong=>{
        for(const q of data.quizQuestions.filter(q=>q.section_id===data.sections[i-1].id)){
          const choices=dialog.locator('input[name="'+q.id+'"]');
          if(!await choices.count())continue;
          await choices.nth((q.options.indexOf(q.correct_answer)+(wrong && q.id===data.quizQuestions.find(item=>item.section_id===data.sections[0].id).id?1:0))%q.options.length).check();
        }
        await dialog.getByText("Check answers",{exact:true}).click();
      };
      if(i===1){
        await choose(true);
        await dialog.getByText("Review and try again",{exact:true}).click();
        assert.equal(await one("select cardinality(section_ids) from webinar_access.progress where browser_key=$1",[nonce]),0);
      }
      await choose(false);
    }
    await p.locator("[data-pwn-save-status=registration]").first().waitFor({timeout:3500}).catch(async e=>{
      console.error(i,(await p.locator("dialog").innerText()).slice(0,280)); throw e;
    });
    await p.locator("[data-pwn-primary]").click();
  }
  await p.waitForTimeout(900);
  assert.deepEqual(errors,[]);
  const report=await one("select public.post_workout_report_v2($1)",[{directory:true,participant:id,source:"registration"}]);
  const result=report.activity;
  assert.equal(report.registered_completions,1);
  assert.equal(result.lessons.length,7);
  assert.equal(result.lessons[0].video,100);
  assert.equal(result.lessons[0].attempts,2);
  const scores=result.history.filter(e=>e.lesson===1 && e.kind==="submitted").map(e=>[e.correct,e.total]);
  assert.deepEqual(scores,[[3,3],[2,3]]);
  const website=await one("select public.marketing_website_report_v1(now()-interval '1 hour',statement_timestamp()+interval '1 hour')");
  const ev=website.batches.flatMap(b=>b.events).filter(e=>e.section==="lesson-1");
  assert.equal(ev.filter(e=>e.kind==="submitted").length,2);
  assert.equal(ev.filter(e=>e.kind==="passed").length,1);
  assert.equal(ev.filter(e=>e.kind==="completed").length,1);
  assert.ok(!JSON.stringify(website).includes('"score"'));
  console.log("PASS combined 2/3 and 3/3 reconcile to two submissions, one pass and one completion. No score in website batches");
  assert.equal(result.lessons[0].passes,1);
  assert.equal(result.history.filter(e=>e.kind==="submitted").length,6);
  assert.equal(result.history.filter(e=>e.kind==="completed").length,7);
  assert.ok(result.lessons.every(e=>e.views===1));
  assert(!JSON.stringify(received).includes("correct_answer"));
  console.log("PASS seven lesson views and saves, real video playback to 100%, failed quiz, retry, five passes, overall completion");
  consent=false;
  await p.reload();
  await p.locator('[data-pwn-chapter="7"]').waitFor();
  await p.waitForTimeout(300);
  const n=received.length;
  await p.waitForTimeout(2500);
  assert.equal(received.length,n);
  await p.evaluate(({member,now})=>localStorage.setItem("sb-127-auth-token",JSON.stringify({
    access_token:"local-admin",refresh_token:"fixture",token_type:"bearer",expires_at:now+3600,expires_in:3600,
    user:{id:member,email:"admin@example.test",role:"authenticated",app_metadata:{},user_metadata:{}}})),{member,now});
  await p.setViewportSize({width:390,height:844});
  await p.goto(base+"/admin/webinars");
  await p.getByText(/Registrations and progress/).click();
  await p.getByText(/1 customer registration/).waitFor();
  const filter=p.getByLabel("Participant type");
  await filter.selectOption("qa");
  await p.getByText(/rehearsal@example.org/).waitFor();
  assert.equal(await p.getByText(/customer@example.org/).count(),0);
  await filter.selectOption("customer");
  await p.getByText("View lesson activity").click();
  await p.getByText(/Quiz submitted · 2\/3 · Retry needed/).waitFor();
  await p.getByText(/Quiz submitted · 3\/3 · Passed/).first().waitFor();
  await p.getByText(/Lesson video 100%/).waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.deepEqual(errors,[]);
  console.log("PASS reload, opt-out, mobile admin search filters, individual history, scores and video milestone");
} catch(e){console.error(errors);throw e;}
finally {await browser?.close();server?.kill();api.close();await close();}
