// Fully intercepted synthetic clients; refuses non-local website URLs.
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {gunzipSync}=require("node:zlib");
const typedFixtures=JSON.parse(gunzipSync(readFileSync(require("node:path").join(__dirname,"fixtures/vip-training/typed-programmes.json.gz"))));
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base=process.env.VIP_BASE_URL || "http://127.0.0.1:4298";
assert.ok(["localhost","127.0.0.1"].includes(new URL(base).hostname));
const owner="00000000-0000-4000-8000-000000000001", id="00000000-0000-4000-8000-000000000003";
const client={user_id:id,full_name:"Avery Fixture",email:"avery@example.test",designated_at:"2026-11-28"};
const library={id:"00000000-0000-4000-8000-000000000004",name:"Fixture Split Squat",display_name:null,load_prescription_type:"dumbbell_load",bilateral_unilateral:"unilateral",exercise_family:null,movement_pattern:null,instructions:null,video_url:null,thumbnail_url:null};
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
 const context=await browser.newContext(); const errors=[],unexpected=[]; let saves=0,accessCalls=0,denied=false,failSave=false;
 let libraryItems=[library];
 let programme={profile:null,enrollment:null,exercises:[],conditioning:[],locked:[],version:"a".repeat(32),publishing_protocol:3,draft_editable:true,editable:true,manual:false,reason:null};
 const now=Math.floor(Date.now()/1000); const user={id:owner,email:"admin@example.test",aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{},created_at:"2026-01-01T00:00:00Z"};
 const token=`${Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")}.${Buffer.from(JSON.stringify({sub:owner,aud:"authenticated",exp:now+3600})).toString("base64url")}.fixture`;
 await context.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url()); const json=(body,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify(body)});
  if (url.origin === new URL(base).origin && url.pathname === "/api/marketing/status" && req.method() === "GET")
    return json({consent:null,withdrawalPending:false});
  if(url.hostname === "vip-fixture.invalid" || url.hostname.endsWith(".supabase.co")) {
   if(url.pathname==="/auth/v1/token") return json({access_token:token,refresh_token:"fixture-refresh",token_type:"bearer",expires_in:3600,expires_at:now+3600,user});
   if(url.pathname==="/auth/v1/user") return json(user);
   if(url.pathname==="/rest/v1/User") return json({...user,role:"admin"});
   if(url.pathname==="/auth/v1/logout") return route.fulfill({status:204});
   unexpected.push(url.pathname); return route.abort();
  }
  if(url.origin!==new URL(base).origin) return route.abort();
  if(url.pathname.startsWith("/api/admin/vip-clients")) {
   assert.match(req.headers().authorization || "",/^Bearer /);
   const tail=url.pathname.slice("/api/admin/vip-clients".length);
   if(tail==="/access") { accessCalls++; return denied?json({error:"Administrator access required."},403):json({actorId:owner}); }
   if(tail==="/users") return json({items:[{...client,is_designated:true}],page:1,hasMore:false});
   if(tail===`/${id}/exercises`) return json({items:libraryItems});
   if(tail===`/${id}/training`) {
    if(req.method()==="PUT") {
     if(failSave) return json({error:"Synthetic conflict. Your draft is kept."},409);
     const body=req.postDataJSON(); assert.equal(body.version,programme.version); saves++;
     programme={...body.document,profile:{...body.document.profile,id:"00000000-0000-4000-8000-000000000005"},locked:[],version:String(saves).repeat(32),publishing_protocol:3,draft_editable:true,editable:true,manual:true,reason:null};
    }
    return json({programme});
   }
   if(tail===`/${id}`) return json({client});
   if(tail==="") return json({items:[client],page:1,hasMore:false});
   unexpected.push(url.pathname);return route.abort();
  }
  if(url.pathname.startsWith("/api/")){unexpected.push(url.pathname);return route.abort();}
  return route.continue();
 });
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on("pageerror",e=>errors.push(e.message));
 page.on("dialog",dialog=>dialog.accept());
 try {
  await page.goto(`${base}/login`);
  await page.waitForFunction(()=>{const el=document.querySelector('input[type="email"]');return el&&Object.keys(el).some(k=>k.startsWith("__reactProps"));});
  await page.getByLabel("Email",{exact:true}).fill("admin@example.test");await page.getByLabel("Password",{exact:true}).fill("fixture-password");
  await page.getByRole("button",{name:"Log in",exact:true}).click();await page.waitForURL("**/admin/portal");
  await page.goto(`${base}/admin/vip-clients`);
  const search=page.getByLabel("Search existing users by name or email");await search.fill("Avery");await page.getByRole("button",{name:"Search users"}).click();
  await page.getByText("Already designated",{exact:true}).waitFor();
  const beforeFocus=accessCalls;
  await page.evaluate(()=>window.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(()=>document.querySelector('input[type="search"]')?.value==="Avery");
  await page.getByRole("link",{name:"Open programming for Avery Fixture"}).click();
  await page.getByRole("button",{name:"Create training programme",exact:true}).click();
  await page.getByLabel("Programme name",{exact:true}).fill("Coach’s training draft");
  await page.getByLabel("Duration (weeks)").fill("2");await page.getByLabel("Sessions per week").fill("2");
  await page.getByRole("button",{name:"Add exercise block",exact:true}).click();
  await page.getByLabel("Search exercise library").fill("Squat");await page.getByRole("button",{name:"Add Fixture Split Squat",exact:true}).click();
  await page.getByLabel("Repetitions per side").fill("12");await page.getByLabel("Exercise instructions",{exact:true}).fill("Control each repetition");
  await page.getByRole("button",{name:"Add exercise to block",exact:true}).click();await page.getByLabel("Search exercise library").fill("Squat");await page.getByRole("button",{name:"Add Fixture Split Squat",exact:true}).click();
  await page.getByRole("button",{name:"Move Fixture Split Squat up",exact:true}).nth(1).click();assert.equal(await page.getByLabel("Repetitions per side").first().inputValue(),"8");
  await page.getByRole("button",{name:"Remove exercise",exact:true}).first().click();assert.equal(await page.getByLabel("Repetitions per side").inputValue(),"12");
  await page.getByLabel("Session name",{exact:true}).fill("Lower body coached");
  await page.getByLabel("Destination week").fill("1");await page.getByRole("button",{name:"Copy this session",exact:true}).click();
  await page.getByRole("navigation",{name:"Training sessions"}).getByRole("button").nth(1).click();assert.equal(await page.getByLabel("Repetitions per side").inputValue(),"12");
  await page.getByLabel("Destination week").fill("2");
  await page.getByLabel("Destination session").fill("1");await page.getByRole("button",{name:"Copy this week",exact:true}).click();
  await page.getByLabel("Training week").selectOption("2");
  assert.equal(await page.getByLabel("Repetitions per side").inputValue(),"12");
  // Capture a DOM identity and scroll position: focus revalidation must not remount.
  await page.getByLabel("Programme name",{exact:true}).evaluate(el=>el.dataset.retention="same-node");
  await page.evaluate(()=>window.scrollTo(0,350));const scroll=await page.evaluate(()=>scrollY);
  await page.evaluate(()=>window.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(350);
  assert.equal(await page.getByLabel("Programme name",{exact:true}).getAttribute("data-retention"),"same-node");
  assert.equal(await page.evaluate(()=>scrollY),scroll);
  assert.ok(accessCalls>beforeFocus,"Actual Supabase visibility recovery revalidates the VIP access endpoint");
  await page.getByRole("link",{name:"Nutrition Programme",exact:true}).click();await page.getByRole("heading",{name:"Nutrition Programme",exact:true}).waitFor();
  await page.getByRole("link",{name:"Training Programme",exact:true}).click();
  assert.equal(await page.getByLabel("Programme name",{exact:true}).inputValue(),"Coach’s training draft");assert.equal(await page.getByLabel("Training week").inputValue(),"2");assert.equal(await page.getByRole("navigation",{name:"Training sessions"}).getByRole("button").nth(1).getAttribute("aria-current"),"step");
  await page.getByRole("link",{name:"← VIP Clients",exact:true}).click();assert.equal(await search.inputValue(),"Avery");await page.getByText("Already designated",{exact:true}).waitFor();
  await page.getByRole("link",{name:"Open programming for Avery Fixture"}).click();
  assert.equal(await page.getByLabel("Training week").inputValue(),"2");
  failSave=true;await page.getByRole("button",{name:"Save programme",exact:true}).click();await page.getByText("Synthetic conflict. Your draft is kept.").waitFor();
  assert.equal(await page.getByLabel("Repetitions per side").inputValue(),"12");
  failSave=false;await page.getByRole("button",{name:"Save programme",exact:true}).click();await page.getByText("Saved. The programme is available through the existing mobile workout screens.").waitFor();assert.equal(saves,1);
  await page.getByRole("button",{name:"Add conditioning",exact:true}).click();await page.getByLabel("Conditioning format",{exact:true}).selectOption("amrap");
  await page.getByLabel("Duration / cap (minutes)").fill("10");await page.getByLabel("Conditioning instructions").fill("10 minute AMRAP; smooth pace");
  await page.getByRole("button",{name:"Add movement from library",exact:true}).click();await page.getByLabel("Search exercise library").fill("Squat");await page.getByRole("button",{name:"Add Fixture Split Squat",exact:true}).click();
  await page.getByRole("button",{name:"Save programme",exact:true}).click();await page.getByText("Saved. The programme is available through the existing mobile workout screens.").waitFor();assert.equal(programme.conditioning.length,1);
  await page.getByLabel("Programme name",{exact:true}).fill("Recovered tab draft");await page.reload();assert.equal(await page.getByLabel("Programme name",{exact:true}).inputValue(),"Recovered tab draft");
  for(const width of [1440,768,390,320]) {await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`Overflow at ${width}`);await page.evaluate(()=>window.scrollTo(0,0));if(process.env.VIP_SCREENSHOT_DIR) await page.screenshot({path:`${process.env.VIP_SCREENSHOT_DIR}/training-${width}.png`,fullPage:true});}
  await page.setViewportSize({width:1440,height:1000});
  for(const kind of ["fl","fat"]) {
   programme=typedFixtures[kind];
   await page.evaluate(()=>{for(const key of Object.keys(sessionStorage))if(key.startsWith("elite:vip-coaching:"))sessionStorage.removeItem(key);});
   await page.reload();
   const field=page.getByLabel(kind==="fl"?"Preparation allowance (seconds)":"Repetitions per side",{exact:true}).first();
   await field.waitFor();assert.equal(await field.inputValue(),kind==="fl"?"60":"8");assert.equal(await field.isDisabled(),true,"Recorded session stays locked");
   await page.getByLabel("Training week").selectOption("2");assert.equal(await field.isEnabled(),true);
   await field.fill(kind==="fl"?"75":"10");
   assert.equal(await page.getByRole("button",{name:"Save programme",exact:true}).isDisabled(),true,"Typed live writes stay blocked");
   assert.equal(await page.getByRole("button",{name:"Copy this week",exact:true}).isEnabled(),true,"Typed week duplication is available");
   assert.equal(await page.getByText(/recovery is unavailable|Browser storage is full|Tab recovery is unavailable/).count(),0);
   await page.evaluate(()=>window.dispatchEvent(new Event("visibilitychange")));
   await page.waitForTimeout(300);
   await page.getByRole("link",{name:"Nutrition Programme",exact:true}).click();
   await page.getByRole("heading",{name:"Nutrition Programme",exact:true}).waitFor();
   await page.getByRole("link",{name:"Training Programme",exact:true}).click();
   assert.equal(await field.inputValue(),kind==="fl"?"75":"10");
   await page.reload();assert.equal(await field.inputValue(),kind==="fl"?"75":"10");
   assert.equal(await page.getByLabel("Training week").inputValue(),"2");
   // Real browser quota, using only an isolated synthetic programme.
   if(kind==="fl") {
    const quota=await page.evaluate(programme=>{
     const raw=JSON.stringify({snapshot:programme,document:programme});
     try{sessionStorage.setItem("quota-reproduction",raw);sessionStorage.removeItem("quota-reproduction");return "unexpected success";}catch(e){return e.name;}
    },programme);
    assert.equal(quota,"QuotaExceededError");
    const encodedBytes=await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.includes(":training:")).reduce((n,k)=>n+sessionStorage.getItem(k).length,0));
    assert.ok(encodedBytes<2*1024*1024);console.log(`PASS actual browser quota reproduction and recovered FL draft: ${encodedBytes} stored characters`);
   }
   await page.getByRole("button",{name:"New programme",exact:true}).click();
   await page.getByLabel("Programme name",{exact:true}).fill("Pre-release local programme");
   assert.equal(await page.getByRole("button",{name:"Add exercise block",exact:true}).isEnabled(),true);
   assert.equal(await page.getByRole("button",{name:"Save programme",exact:true}).isDisabled(),true);
  }
  // Synthetic enabled release: replace/reorder/duplicate and publish both typed formats.
  for(const kind of ["fl","fat"]) {
   programme={...structuredClone(typedFixtures[kind]),publishing_protocol:3,draft_editable:true,editable:true,reason:null};
   const source=programme.exercises.find(r=>r.week_number===2&&r.block_type===(kind==="fl"?"main_strength":"main"));
   libraryItems=[{...source.library,id:source.exercise_id,name:source.exercise_name,fl_prescription:source.prescription_json,fat_loss_binding:source.prescription_json}];
   await page.evaluate(()=>{for(const key of Object.keys(sessionStorage))if(key.startsWith("elite:vip-coaching:"))sessionStorage.removeItem(key);});await page.reload();
   await page.getByLabel("Training week").selectOption("2");
   await page.getByRole("button",{name:"Replace exercise",exact:true}).first().click();
   await page.getByLabel("Search exercise library").fill(source.exercise_name);
   await page.getByRole("button",{name:`Add ${source.exercise_name}`,exact:true}).click();
   await page.getByLabel("Destination week").fill("3");await page.getByRole("button",{name:"Copy this week",exact:true}).click();
   await page.getByRole("button",{name:"Save programme",exact:true}).click();
   await page.getByText("Saved. The programme is available through the existing mobile workout screens.").waitFor();
   assert.ok(programme.exercises.some(r=>r.week_number===3&&r.exercise_id===source.exercise_id));
   assert.ok(programme.exercises.every(r=>!r.library&&!r.resolved),"Only canonical rows sent to publisher");
   console.log(`PASS ${kind} exercise replacement, week duplication and typed publishing`);
  }
  libraryItems=[library];
  // No active programme + release disabled: build a complete draft before rollout.
  programme={profile:null,enrollment:null,exercises:[],conditioning:[],locked:[],version:"a".repeat(32),editable:false,manual:false,reason:"Manual assignment is locked until the compatible mobile release is enabled and this client opens its Training screen (within 10 minutes)."};
  await page.evaluate(()=>{for(const key of Object.keys(sessionStorage))if(key.startsWith("elite:vip-coaching:"))sessionStorage.removeItem(key);});
  await page.reload();await page.getByRole("button",{name:"Create training programme",exact:true}).click();
  await page.getByLabel("Duration (weeks)").fill("1");await page.getByLabel("Sessions per week").fill("1");
  await page.getByRole("button",{name:"Add exercise block",exact:true}).click();await page.getByLabel("Search exercise library").fill("Squat");await page.getByRole("button",{name:"Add Fixture Split Squat",exact:true}).click();
  await page.getByLabel("Repetitions per side").fill("9");assert.equal(await page.getByRole("button",{name:"Save programme",exact:true}).isDisabled(),true);
  await page.reload();assert.equal(await page.getByLabel("Repetitions per side").inputValue(),"9");
  assert.equal(saves,4,"Only the enabled synthetic publications reached the saving API");
  console.log("PASS FL and Fat Loss V2 mapping, locked history, local editing before release, all-draft reload/focus/section retention and no live assignment calls.");
  const issueCount=await page.locator('nextjs-portal').evaluateAll(nodes=>nodes.map(n=>n.shadowRoot?.textContent || "").join(" "));
  assert.doesNotMatch(issueCount,/\b[1-9]\d* Issues?\b/);
  denied=true;await page.evaluate(()=>window.dispatchEvent(new Event("visibilitychange")));await page.getByText("Administrator access required.",{exact:true}).waitFor();assert.equal(await page.getByLabel("Programme name",{exact:true}).count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log("PASS browser: search retention, real focus/auth revalidation without remount, editor creation, library, per-side prescription, week copy, navigation, scroll, conflict retention, save, conditioning, reload recovery, responsive layout, revoked access and no Next issue indicator.");
 } catch(error) { console.error({errors,unexpected}); console.error((await page.locator("main").innerText()).slice(-6500)); await page.screenshot({path:"/private/tmp/ept-vip-stage3-ugozhqe6/browser-failure.png",fullPage:true}); throw error; } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
