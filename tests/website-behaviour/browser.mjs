import { fixture, receiptChecks, admin, customer } from "./fixture.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {randomUUID} from "node:crypto";
const require = createRequire(import.meta.url);
const {chromium,devices,webkit}=require(process.env.PLAYWRIGHT_MODULE ||
  process.env.HOME+"/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const base="http://localhost:3000";
assert.match(fs.readFileSync(".env.local","utf8"),/^SB_URL=http:\/\/127\.0\.0\.1:43129$/m);
const web="/vip-webinars/post-workout-nutrition";
const path="/api/marketing/behaviour";
const report="/api/admin/marketing/behaviour";
const out=process.env.REVIEW_OUTPUT || "/private/tmp/eppt-f4c902-output";
fs.mkdirSync(out,{recursive:true});
const source=JSON.parse(fs.readFileSync("tests/fixtures/post-workout-webinar.json","utf8"));
for (const block of source.contentBlocks) if (block.content_type==="video") block.media_url=base+"/fixture.mp4";
const clip=out+"/fixture.mp4";
execFileSync("ffmpeg",["-loglevel","error","-y","-f","lavfi","-i","testsrc2=size=320x180:rate=24:duration=5","-vcodec","libx264","-movflags","+faststart",clip]);
const f=await fixture();
let browser, iphoneBrowser;
const progress=[], writes=[], posted=[], problems=[];
const adminHeaders={Authorization:"Bearer fixture-admin"};
const today=new Date(Date.now()+14400000).toISOString().slice(0,10);
const session = role => ({
  access_token:"fixture-"+role,refresh_token:"fixture-refresh",token_type:"bearer",expires_at:Date.now()/1000+3600,
  user:{id:role==="admin"?admin:customer,role:"authenticated",email:role+"@example.invalid",aud:"authenticated",app_metadata:{},user_metadata:{}},
});
async function open(profile,role) {
  const engine=profile==="iPhone" && iphoneBrowser ? iphoneBrowser : browser;
  const preset=profile==="desktop"?{viewport:{width:1440,height:1024}}:devices[profile==="iPhone"?"iPhone 13":"Pixel 7"];
  const ctx=await engine.newContext({...preset,serviceWorkers:"block",deviceScaleFactor:1});
  // Keep development hot refresh from navigating a profile during the redirect.
  await ctx.routeWebSocket("**/_next/webpack-hmr**",()=>{});
  await ctx.route("**/*",async r=>{
    const u=new URL(r.request().url());
    if (u.pathname.endsWith(".mp4")) {
      const data=fs.readFileSync(clip);
      const range=r.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
      const start=Number(range?.[1]||0), end=Math.min(data.length-1,Number(range?.[2]||data.length-1));
      return r.fulfill({body:data.subarray(start,end+1),contentType:"video/mp4",status:range?206:200,
        headers:{"Accept-Ranges":"bytes",...(range?{"Content-Range":"bytes "+start+"-"+end+"/"+data.length}:{})}});
    }
    if (r.request().resourceType()==="image") {
      if(role==="admin" && u.origin===base && u.href.includes("icon.")) return r.fulfill({path:"src/app/icon.png"});
      return r.abort();
    }
    if (u.origin==="http://127.0.0.1:43129" && u.pathname.includes("/storage/")) return r.abort();
    if (![base,"http://127.0.0.1:43129"].includes(u.origin)) return r.abort();
    if (u.origin==="http://127.0.0.1:43129" && u.pathname==="/rest/v1/vip_webinars")
      return r.fulfill({json:{...source.webinar,access_tier:"free"}});
    if (u.pathname==="/api/post-workout-webinar" && role==="locked")
      return r.fulfill({status:403,json:{error:"Registration required"}});
    if (u.pathname==="/api/post-workout-webinar")
      return r.fulfill({json:{...source,tracking:true}});
    if (u.pathname==="/api/post-workout-webinar/progress") {
      const {sections}=r.request().postDataJSON();
      if(sections.length) writes.push(sections);
      const saved=await f.progress(sections,null);
      progress.splice(0,progress.length,...saved.sections);
      return r.fulfill({json:{sections:progress,member:true}});
    }
    if (u.pathname==="/api/analysis") return r.fulfill({json:{active:false}});
    if (u.pathname==="/api/vip-coaching/availability") return r.fulfill({status:503,json:{}});
    if (u.pathname==="/api/transformation/registration") return r.fulfill({status:503,json:{}});
    if (u.pathname===path) posted.push(r.request().postDataJSON());
    return r.continue();
  });
  if(role) await ctx.addInitScript(auth=>localStorage.setItem("sb-127-auth-token",JSON.stringify(auth)),session(role));
  const page=await ctx.newPage();
  page.setDefaultTimeout(25000);
  page.on("pageerror",err=>problems.push(err.message));
  page.on("response",r=>{
    if (r.url().includes("/api/marketing/") && r.status()>=400) console.log("HTTP",r.url(),r.status());
  });
  return page;
}
async function choose(page,accept) {
  const toggle=page.getByRole("button",{name:"Privacy preferences"});
  assert.equal(await toggle.getAttribute("aria-expanded"),"false");
  assert.equal(await page.getByRole("region",{name:"Marketing privacy preferences"}).count(),0);
  await toggle.click();
  const panel=page.getByRole("region",{name:"Marketing privacy preferences"});
  await panel.waitFor();
  assert.equal(await panel.evaluate(el=>getComputedStyle(el).position),"static");
  if(accept) await page.getByRole("checkbox",{name:/Allow EPPT/}).check();
  const response=page.waitForResponse(r=>r.url().endsWith("/api/marketing/consent"));
  await page.getByRole("button",{name:accept?"Allow attribution":"Decline optional"}).click();
  assert.equal((await response).status(),200);
}
async function consent(page) {
  await page.goto(base+"/privacy",{waitUntil:"domcontentloaded",timeout:90000});
  await choose(page,true);
}
async function go(page,url) {
  const done=page.waitForResponse(r=>r.url().endsWith(path),{timeout:65000});
  const [response]=await Promise.all([done,page.goto(base+url,{waitUntil:"domcontentloaded",timeout:90000})]);
  assert.equal(response.status(),204);
}
async function summary(page="/",opts={}) {
  const q = new URLSearchParams({page,from:today,to:today,...opts});
  const res=await fetch(base+report+"?"+q,{headers:adminHeaders});
  assert.equal(res.status,200);
  return (await res.json()).data;
}
const results={};
const anonymous=process.env.AGGREGATE_ONLY==="1";
async function home(profile,url,id) {
  const page=await open(profile,anonymous?undefined:"customer");
  if (!anonymous) {
  // Finish consent in a separate tab so WebKit cannot reload /privacy mid-redirect.
  const preferences=await page.context().newPage();
  await consent(preferences);
  await preferences.close();
  }
  await go(page,url);
  if (anonymous) {
    assert.equal(await page.getByRole("button",{name:"Privacy preferences"}).getAttribute("aria-expanded"),"false");
    assert.equal(await page.getByRole("region",{name:"Marketing privacy preferences"}).count(),0);
    assert.equal(await page.locator("dialog[open]").count(),0);
    assert.equal((await page.context().cookies()).filter(c=>c.name.startsWith("eppt_")).length,0);
    await page.evaluate(()=>dispatchEvent(new Event("focus")));
  }
  await page.waitForTimeout(400);
  const link=page.locator('[data-area=hero] a[href="#pricing"]');
  await link.click(); await link.click();
  await page.locator('footer a[href="#pricing"]').click();
  await page.locator('[data-offer=membership] > button').click();
  if(profile==="desktop") {
    for(const store of ["apple","google"]) {
      const dest=page.locator("[data-app-store="+store+"]");
      await dest.evaluate(el=>el.addEventListener("click",e=>e.preventDefault()));
      await dest.click();
    }
    await page.locator('[data-control=web-checkout]').click();
    await page.locator("dialog input").first().fill("secret text never collect");
    await page.locator('dialog [data-control=stripe]').click();
    await page.getByRole("button",{name:"Cancel",exact:true}).click();
  }
  if (profile==="desktop" || anonymous) {
    const hero=page.locator("video[data-auto]");
    await hero.evaluate(v=>v.scrollIntoView());
    await page.waitForFunction(()=>!document.querySelector("video[data-auto]").paused);
    await page.locator('[data-control=hero-play]').click();
    await page.locator('[data-control=hero-play]').click();
    await page.waitForTimeout(5550);
  }
  await page.goto(base+"/privacy",{waitUntil:"domcontentloaded"});
  await page.waitForTimeout(500);
  const data=await summary("/",{ad:id});
  console.log(profile,JSON.stringify({url,id,visits:data.report?.total,clicks:data.report?.controls,video:data.report?.videos,problems:f.problems}));
  assert.equal(data.report.total,1);
  assert.equal(data.report.controls.find(c=>c.name.startsWith("hero / pricing"))?.total,2);
  assert.equal(data.report.controls.find(c=>c.name.startsWith("footer / pricing"))?.total,1);
  if(profile==="desktop" || anonymous) assert.deepEqual(data.report.videos.find(v=>v.name.startsWith("hero / video")).counts.map(c=>c.total),[1,1,1,1,1,1,0]);
  if (anonymous) {
    assert.deepEqual([data.report.anonymous,data.report.visitors,data.report.exits],[1,0,1]);
    assert.deepEqual(data.report.attribution,[{source:"meta",campaign:"7001",ad:id,visitors:0,total:1}]);
    assert.ok(data.report.locations.some(p=>p.device===(profile==="desktop"?"desktop":"mobile")));
    assert.equal(data.report.depth[2],1);
    assert.equal(data.report.steps[0].cta,1);
    assert.equal(data.report.steps[0].start,Number(profile==="desktop"));
    assert.equal(data.report.funnels[0].verified,0);
  }
  results[profile]={visits:data.report.total,pricing:data.report.pricingEntries,clicks:data.report.clicks};
  await page.context().close();
}
async function checkQuiz(learner) {
  await learner.locator("[data-pwn-completion]").click();
  const id=source.sections[0].id;
  const questions=source.quizQuestions.filter(q=>q.section_id===id);
  assert.equal(questions.length,3);
  async function answer(q,wrong=false) {
    const inputs=learner.locator('input[name="'+q.id+'"]');
    await inputs.first().waitFor();
    const values=await inputs.evaluateAll(items=>items.map(i=>i.value));
    await inputs.nth(values.findIndex(v=>wrong?v!==q.correct_answer:v===q.correct_answer)).check();
  }
  for (const [index,question] of questions.entries()) await answer(question,index===2);
  await learner.getByRole("button",{name:"Check answers"}).click();
  await learner.getByText("2/3",{exact:true}).waitFor();
  console.log("Lesson 1 · 2/3, progress writes",writes.length);
  assert.deepEqual(progress,[]);
  await learner.getByRole("button",{name:"Review and try again"}).click();
  await answer(questions[2]);
  await learner.getByRole("button",{name:"Check answers"}).click();
  await learner.getByText("3/3",{exact:true}).waitFor();
  await learner.waitForTimeout(2600);
  assert.deepEqual(progress,[id]);
  console.log("Lesson 1 · 3/3, progress writes",writes.length);
  return id;
}
try {
  await receiptChecks(f);
  browser=await chromium.launch({executablePath:"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",headless:true});
  if(fs.existsSync(webkit.executablePath())) iphoneBrowser=await webkit.launch();
  console.log("iPhone engine",iphoneBrowser?"WebKit":"Chromium");
  assert.equal((await fetch(base+report)).status,401);
  assert.equal((await fetch(base+report,{headers:{Authorization:"Bearer fixture-customer"}})).status,403);
  assert.equal((await fetch(base+report,{headers:adminHeaders})).status,400);
  const q="utm_source=meta&utm_medium=paid_social&campaign_id=7001&ad_id=";
  if (anonymous) {
    const stored=await f.one("select count(*) from marketing_attribution.website_activity");
    await home("desktop","/?"+q+"101&fbclid=discard&email=discard#pricing","101");
    await home("Android","/#pricing?"+q+"102","102");
    await home("iPhone","/go/"+randomUUID()+"?section=pricing&"+q+"103","103");
    const combined=(await summary()).report;
    const video=combined.videos.find(v=>v.name.startsWith("hero / video")).counts.map(c=>c.total);
    console.log("anonymous",JSON.stringify({results,depth:combined.depth,exits:combined.exits,video,steps:combined.steps[0]}));
    assert.deepEqual([combined.total,combined.anonymous,combined.clicks,combined.visitors,combined.pricingEntries],[3,3,23,0,3]);
    assert.deepEqual(video,[3,3,3,3,3,3,0]);
    assert.deepEqual([(await summary("pricing")).report.total,(await summary("/",{campaign:"7001",country:"AE",device:"mobile"})).report.total],[3,2]);
    assert.equal(await f.one("select count(*) from marketing_attribution.website_activity"),stored);
    assert.equal(f.observations.length,0);
    assert.equal(await f.one("select sum(n)::int from marketing_attribution.website_daily where page='/' and metric='view'"),3);
    assert.equal(await f.one("select sum(n)::int from marketing_attribution.website_daily where page='/' and metric like 'click/%'"),23);
    assert.ok(!/secret text|@|answer|email|http:|password|#pricing|ad_id=|discard|fbclid|visit|touch|ago|token|score|events|seq/i.test(JSON.stringify(posted)));
    const management=await open("desktop","admin");
    await management.goto(base+"/admin/marketing?section=behaviour",{waitUntil:"domcontentloaded",timeout:90000});
    await management.locator("[data-map=desktop]").waitFor({timeout:65000});
    for (const device of ["desktop","mobile"]) {
      const n=combined.locations.filter(p=>p.device===device).reduce((a,p)=>a+p.hits,0);
      assert.match(await management.locator("[data-map="+device+"]").innerText(),new RegExp(n+" mapped clicks"));
      assert.ok(n>0);
      console.log(device,n,"rendered map clicks");
    }
    const dashboard=await management.locator("body").innerText();
    assert.match(dashboard,/3 anonymous visits/);
    assert.match(dashboard,/Hero \/ pricing.*6/);
    assert.match(dashboard,/Hero \/ video.*0 \/ 3/);
    for (const ad of ["101","102","103"]) assert.ok(dashboard.includes(ad));
    await management.addStyleTag({content:"nextjs-portal {display:none}"});
    await management.screenshot({path:out+"/aggregate.png",fullPage:true,animations:"disabled"});
    await management.setViewportSize({width:390,height:844});
    assert.ok(await management.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await management.screenshot({path:out+"/aggregate-mobile.png",fullPage:true,animations:"disabled"});
    await management.context().close();
    const headers={origin:base,"content-type":"application/json","x-eppt-counts":"1"};
    const send=async (payload,extra={})=>(await fetch(base+path,{method:"POST",headers:{...headers,...extra},body:JSON.stringify(payload)})).status;
    for (const extra of [{"sec-gpc":"1"},{dnt:"1"},{cookie:"eppt_marketing_consent=v1:declined"},
      {cookie:"eppt_marketing_consent=v1:accepted"},{authorization:"Bearer unneeded"},{origin:"https://example.org"}])
      assert.equal(await send(posted[0],extra),403);
    for (const extra of [{page:web},{email:"forbidden"},{counts:{"quiz/answer":1}},{counts:{purchase:1}},{ad:"private"}])
      assert.equal(await send({...posted[0],...extra}),400);
    const guest=await open("Android","customer");
    const before=posted.length;
    await guest.goto(base+web,{waitUntil:"domcontentloaded",timeout:90000});
    await guest.locator("[data-pwn-chapter='1']").waitFor();
    assert.equal((await guest.context().cookies()).filter(c=>c.name.startsWith("eppt_marketing")).length,0);
    const lesson=await checkQuiz(guest);
    await guest.reload();
    await guest.locator("[data-pwn-chapter='2']").waitFor();
    assert.deepEqual(writes,[[lesson]]);
    assert.equal(posted.length,before);
    await guest.context().close();
    assert.deepEqual(problems,[]);
    assert.deepEqual(f.problems,[]);
    console.log("PASS untouched desktop, Android, iPhone, admin, daily counters and preferences");
  } else {
  if (!process.env.LESSON_ONLY) {
  await home("desktop","/?"+q+"101#pricing","101");
  await home("Android","/#pricing?"+q+"102","102");
  await home("iPhone","/go/"+randomUUID()+"?section=pricing&"+q+"103","103");

  const refused=await open("desktop");
  const before=posted.length;
  await refused.goto(base+"/?ad_id=111");
  await choose(refused,false);
  await refused.locator("[data-area=hero] a").first().click();
  await refused.waitForTimeout(2400);
  assert.equal(posted.length,before);
  assert.equal((await refused.request.post(base+path,{headers:{origin:base},data:{}})).status(),403);
  await refused.context().close();
  const attributionOnly=await open("desktop");
  await attributionOnly.goto(base+"/?ad_id=110");
  const recorded=attributionOnly.waitForResponse(r=>r.url().endsWith("/api/marketing/touch"));
  await attributionOnly.getByRole("button",{name:"Privacy preferences"}).click();
  await attributionOnly.getByRole("button",{name:"Allow attribution"}).click();
  assert.equal((await recorded).status(),200);
  await attributionOnly.waitForTimeout(2400);
  assert.equal(posted.length,before);
  await attributionOnly.context().close();
  const withdrawn=await open("desktop");
  await consent(withdrawn);
  await go(withdrawn,"/?ad_id=104");
  await choose(withdrawn,false);
  const stopped=posted.length;
  await withdrawn.locator("[data-area=hero] a").first().click();
  await withdrawn.waitForTimeout(2400);
  assert.equal(posted.length,stopped);
  assert.equal((await summary("/",{ad:"104"})).report.total,0);
  await withdrawn.context().close();
  for (const [role,suffix] of [["admin",""],["customer","&eppt_test=1"]]) {
    const page=await open("desktop",role);
    await consent(page);
    await go(page,"/?ad_id=108"+suffix);
    await page.context().close();
  }
  assert.equal((await summary("/",{ad:"108"})).report.total,0);
  console.log("PASS refusal, withdrawal, staff and test exclusions");
  const locked=await open("desktop","locked");
  await consent(locked);
  await locked.goto(base+web+"?"+q+"205&email=discard",{waitUntil:"domcontentloaded"});
  await locked.waitForURL(url=>url.pathname===web+"/register" && url.searchParams.get("ad_id")==="205");
  assert.ok(!locked.url().includes("discard"));
  await locked.waitForTimeout(2600);
  assert.equal((await summary(web+"/register",{ad:"205"})).report.total,1);
  await locked.context().close();
  console.log("PASS protected masterclass redirect");
  }
  const learner=await open("desktop","customer");
  await consent(learner);
  for(const route of ["signup","access"]) {
    await go(learner,"/6-week-transformation/"+route+"?"+q+"201&email=discard");
    assert.equal(new URL(learner.url()).searchParams.get("ad_id"),"201");
    assert.ok(!learner.url().includes("discard"));
  }
  await go(learner,"/vip-coaching/apply?ad_id=202");
  await go(learner,"/48-hour-analysis?ad_id=203");
  await go(learner,web+"?ad_id=204");
  await learner.locator("[data-pwn-chapter='1']").waitFor();
  const player=learner.locator("[data-pwn-chapter='1'] video").first();
  await player.evaluate(async v=>{v.muted=true;await v.play();v.currentTime=v.duration-.25;});
  await learner.waitForTimeout(2600);
  console.log("seek evidence",await player.evaluate(v=>({ended:v.ended,duration:v.duration,
    ranges:Array.from({length:v.played.length},(_,i)=>[v.played.start(i),v.played.end(i)])})));
  assert.ok(await player.evaluate(v=>v.ended));
  const skip=(await summary(web)).report;
  console.log("seek",JSON.stringify(skip.videos));
  assert.deepEqual(skip.videos[0].counts.slice(2,6).map(v=>v.total),[0,0,0,0]);
  await player.evaluate(async v=>{v.currentTime=0;await v.play()});
  await learner.waitForTimeout(5550);
  const id=await checkQuiz(learner);
  const checked=(await summary(web)).report;
  console.log("quiz",checked.lessons[0],checked.videos,checked.controls);
  assert.deepEqual(checked.videos[0].counts.map(c=>c.total),[2,0,1,1,1,1,0]);
  assert.deepEqual(checked.lessons[0].map(c=>c.total),[1,1,2,2,1,1,1]);
  await learner.reload();
  await learner.locator("[data-pwn-chapter='2']").waitFor();
  assert.deepEqual(writes,[[id]]);
  const err=learner.locator("[data-pwn-chapter='2'] video").first();
  await err.evaluate(v=>{v.src="data:video/mp4;base64,AAAA";v.load()});
  await learner.waitForTimeout(2650);
  const final=(await summary(web)).report;
  assert.equal(final.videos.find(v=>v.name.startsWith("lesson-2"))?.counts[6].total,1);
  assert.equal(final.lessons[1][0].total,1);
  assert.equal((await learner.request.post(base+path,{headers:{origin:base},data:{...posted.at(-1),email:"forbidden"}})).status(),400);
  assert.equal((await learner.request.post(base+path,{headers:{origin:base},data:{...posted.at(-1),events:[{kind:"purchase"}]}})).status(),400);
  await learner.context().close();
  assert.deepEqual(posted.flatMap(b=>b.events).filter(e=>e.score).map(e=>[e.kind,e.score]),
    [["submitted",{correct:2,total:3}],["submitted",{correct:3,total:3}]]);
  assert.ok(!/secret text|@|answer|email|http:|password|#pricing|ad_id=/.test(JSON.stringify(posted)));
  assert.equal(await f.one("select count(*)::int from marketing_attribution.website_activity where data::text like '%score%'"),0);
  if (process.env.LESSON_ONLY) console.log("PASS lesson");
  else {
  const management=await open("desktop","admin");
  await management.goto(base+"/admin/marketing?section=behaviour",{waitUntil:"domcontentloaded",timeout:90000});
  await management.locator("[data-map=desktop]").waitFor({timeout:65000});
  const snap=async(name)=>management.screenshot({path:out+"/"+name+".png",fullPage:true,animations:"disabled"});
  await management.addStyleTag({content:"nextjs-portal {display:none}"});
  await snap("desktop");
  await management.locator("section").filter({has:management.locator("[data-map=desktop]")}).last().screenshot({path:out+"/click-maps.png"});
  const combined=(await summary()).report;
  console.log("combined",JSON.stringify(combined));
  assert.equal(combined.total,3);
  assert.equal(combined.clicks,19);
  for(const area of ["hero","footer","pricing"]) assert.equal(combined.sections.find(s=>s.name===area).total,3);
  assert.equal(combined.funnels[0].cta,3);
  assert.equal(combined.controls.find(c=>c.name.startsWith("hero / pricing")).total,6);
  assert.equal(combined.controls.find(c=>c.name.startsWith("footer / pricing")).total,3);
  assert.equal((await summary("pricing")).report.total,3);
  assert.equal((await summary("/",{country:"ZZ"})).report.total,3);
  assert.equal((await summary("/",{source:"meta"})).report.total,2);
  assert.equal(combined.visitors,3);
  assert.deepEqual(combined.outbound.map(c=>c.total),[1,1,1]);
  assert.equal(combined.funnels[0].verified,0);
  assert.equal(combined.funnels[0].start,1);
  assert.equal(combined.pricingEntries,3);
  assert.equal(combined.attributed,3);
  assert.equal((await summary("/",{device:"mobile"})).report.total,2);
  assert.equal((await summary("/",{campaign:"7001"})).report.total,3);
  assert.equal((await summary("/",{from:"2020-01-01",to:"2020-01-02"})).state,"history");
  assert.equal((await summary("/",{ad:"missing"})).report.total,0);
  await management.setViewportSize({width:390,height:844});
  await snap("mobile");
  await management.locator("section").filter({has:management.locator("[data-map=mobile]")}).last().screenshot({path:out+"/mobile-maps.png"});
  assert.ok(await management.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await management.setViewportSize({width:1440,height:1024});
  await management.locator('select[aria-label="Page"]').selectOption(web);
  await management.getByRole("button",{name:"Apply filters"}).click();
  await management.getByRole("heading",{name:"Lesson engagement"}).waitFor();
  await snap("webinar");
  await management.locator("section").filter({has:management.getByRole("heading",{name:"Lesson engagement"})}).last().screenshot({path:out+"/lessons.png"});
  fs.writeFileSync(out+"/counts.json",JSON.stringify({results,combined,webinar:final,problems},null,2));
  assert.deepEqual(problems,[]);
  assert.deepEqual(f.problems,[]);
  console.log("PASS dashboard and interactions");
  }
  }
} finally {
  if(f.problems.length || problems.length) console.log("problems",f.problems,problems.slice(0,3));
  await browser?.close(); await iphoneBrowser?.close(); await f.close();
}
