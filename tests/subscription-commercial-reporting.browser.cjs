// Local end-to-end test: real Next.js page, GET adapter, existing admin auth and
// Supabase SDK against a loopback-only fixture. No production credentials/network.
// REPORTING_SITE_DIR must be an isolated source copy with no dotenv files.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const site = process.env.REPORTING_SITE_DIR;
assert.ok(site && path.resolve(site) !== path.resolve(__dirname, ".."), "An isolated source copy is required");
assert.ok(fs.readdirSync(site).every(name => !name.startsWith(".env")), "No environment files are allowed");
const out = process.env.REPORTING_EVIDENCE_DIR;
const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const adminId = uid(999);
const token = id => `${Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")}.${Buffer.from(JSON.stringify({sub:id,role:"authenticated",aud:"authenticated",exp:Math.floor(Date.now()/1000)+3600})).toString("base64url")}.local-fixture`;
const adminToken = token(adminId);
const memberToken = token(uid(998));
const user = id => ({id,email:"fixture@example.test",aud:"authenticated",role:"authenticated",app_metadata:{},user_metadata:{},created_at:"2026-01-01T00:00:00Z"});
const users = Array.from({length:12},(_,i)=>({id:uid(i+1),full_name:`Reporting customer ${String(i+1).padStart(2,"0")}`,email:`customer${i+1}@example.test`,has_app_access:true,lifecycle_status:"active",onboarding_completed:true,engagement_status:"active_today",activation_status:"activated",last_activity_at:"2026-12-04T01:00:00Z"}));
const calls = [], unexpected = [], errors = [];
let blockedAnalytics = 0;
let mode = "apple_google";
function ledger(n, extra={}) {
 const paying = n <= 9;
 return {schema_version:1,verification:"verified",lineage_key:n.toString(16).padStart(64,"0"),user_id:uid(n),provider:"apple",environment:"Production",kind:paying?"full_price":"unknown",payment_status:paying?"paid":"unknown",provider_access_active:paying,paying,paying_at_read:paying,transaction_refunded:false,period_end:"2099-01-01T00:00:00Z",...extra};
}
const appleGoogle = [...Array.from({length:500},(_,i)=>ledger(i+1)),ledger(501,{user_id:uid(1),kind:"full_price",payment_status:"paid",provider_access_active:true,paying:true,paying_at_read:true}),ledger(502,{user_id:uid(10),provider:"google",kind:"discounted",payment_status:"paid",provider_access_active:true,paying:true,paying_at_read:true})];
const paidStripe = (n, extra={}) => ledger(n,{provider:"stripe",kind:"full_price",payment_status:"paid",provider_access_active:true,paying:true,paying_at_read:true,...extra});
const dataset = [...appleGoogle,
 paidStripe(503,{user_id:uid(11)}),paidStripe(504,{user_id:uid(11)}),
 paidStripe(505,{user_id:uid(1),kind:"discounted"}),
 // This customer's access remains valid; an unpaid renewal or historical invoice is not a current payment.
 ledger(506,{user_id:uid(12),provider:"stripe",has_app_access:true,role:"vip",facts:{invoice_status:"open"},money:{status:"unavailable",reason:"invoice_not_paid"}}),
 paidStripe(507,{user_id:uid(12),provider_access_active:false,paying:false,paying_at_read:false,period_end:"2026-01-01T00:00:00Z"}),
 paidStripe(508,{user_id:uid(12),kind:"introductory_trial",payment_status:"free",paying:false,paying_at_read:false}),
 paidStripe(509,{user_id:uid(12),kind:"free_voucher",payment_status:"free",paying:false,paying_at_read:false}),
 paidStripe(510,{user_id:uid(12),transaction_refunded:true,paying:false,paying_at_read:false}),
];
const fixture = http.createServer((req,res)=>{
 try {
  const url = new URL(req.url,"http://127.0.0.1"),auth=req.headers.authorization||"";
  res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Headers","authorization,apikey,x-client-info,content-type");
  if(req.method==="OPTIONS"){res.writeHead(204);res.end();return;}
  const json=(body,status=200)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(body));};
  calls.push({method:req.method,path:url.pathname,after:url.searchParams.get("p_after")});
  if(req.method==="POST" && ["/rest/v1/rpc/admin_directory_snapshot_v1","/rest/v1/rpc/admin_membership_snapshot_v1","/rest/v1/rpc/admin_finance_snapshot_v1","/rest/v1/rpc/is_admin"].includes(url.pathname)){
   assert.equal(auth,"Bearer fixture-service");
   if(url.pathname.endsWith("/is_admin"))return json(true);
   const asOf=new Date().toISOString();
   if(url.pathname.endsWith("/admin_finance_snapshot_v1"))return json({asOf,entries:[],sales:[],ads:[]});
   const people=users.map(profile=>({id:profile.id,profile,eligible:true,registered:"2026-01-01T00:00:00Z",access:true}));
   if(url.pathname.endsWith("/admin_directory_snapshot_v1"))return json({people,asOf});
   if(mode==="failure")return json({},403);
   const rows=mode==="empty"?[]:mode==="apple_google"?appleGoogle:dataset;
   const terms=rows.filter(r=>people.some(p=>p.id===r.user_id)).map(r=>({
    id:r.user_id,product:"app",plan:"monthly",verified:!["incompatible","sandbox"].includes(mode),key:r.lineage_key,provider:r.provider,kind:r.kind,status:r.payment_status,
    paying:r.paying,active:r.provider_access_active,refund:r.transaction_refunded,end:r.period_end
   }));
   return json({people,asOf,terms,history:[],payments:[]});
  }
  assert.equal(req.method,"GET","Fixture forbids all database/provider writes");
  if(url.pathname==="/auth/v1/user") return auth===`Bearer ${adminToken}`?json(user(adminId)):auth===`Bearer ${memberToken}`?json(user(uid(998))):json({message:"Invalid session"},401);
  if(url.pathname==="/rest/v1/User") return json({role:auth===`Bearer ${adminToken}`?"admin":"user"});
  if(url.pathname==="/rest/v1/admin_dashboard_kpis") return json({total_users:12,active_subscriptions:12,stripe_subscribers:3,users_active_today:12,paid_active_users:400,apple_subscribers:400,google_subscribers:400});
  if(url.pathname==="/rest/v1/admin_user_activity_overview")return json(users);
  if(url.pathname==="/rest/v1/rpc/commercial_subscription_report_v1") {
   assert.equal(auth,"Bearer fixture-service");assert.equal(url.searchParams.get("p_environment"),"Production");assert.equal(url.searchParams.get("p_limit"),"500");
   if(mode==="failure")return json({message:"isolated permission failure"},403);
   const after=url.searchParams.get("p_after")||"",rows=mode==="empty"?[]:(mode==="apple_google"?appleGoogle:dataset).filter(r=>r.lineage_key>after).slice(0,500);
   return json({schema_version:mode==="incompatible"?2:1,environment:mode==="sandbox"?"Sandbox":"Production",access_authority:false,snapshot_at:new Date().toISOString(),rows,next_cursor:rows.length===500?rows.at(-1).lineage_key:null});
  }
  unexpected.push(url.pathname);return json({error:"Unexpected fixture path"},404);
 } catch(error){errors.push(error.message);res.writeHead(500);res.end("Fixture assertion failed");}
});
async function listen(server,port=0){await new Promise(resolve=>server.listen(port,"127.0.0.1",resolve));return server.address().port;}
async function main(){
 const backendPort=await listen(fixture),backend=`http://127.0.0.1:${backendPort}`;
 const reserve=http.createServer(),port=await listen(reserve);await new Promise(resolve=>reserve.close(resolve));
 const base=`http://127.0.0.1:${port}`;
 const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,NEXT_TELEMETRY_DISABLED:"1",NEXT_FONT_GOOGLE_MOCKED_RESPONSES:path.resolve(__dirname,"analysis/fonts.cjs"),VIP_COACHING_ADMIN_IDS:adminId,NEXT_PUBLIC_SUPABASE_URL:backend,NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-anon",SB_URL:backend,SB_ANON_KEY:"fixture-anon",SB_SERVICE_ROLE_KEY:"fixture-service"};
 const next=spawn(process.execPath,[require.resolve("next/dist/bin/next"),"dev","--webpack","--hostname","127.0.0.1","--port",String(port)],{cwd:site,env,stdio:["ignore","pipe","pipe"]});
 let logs="";next.stdout.on("data",data=>logs+=data);next.stderr.on("data",data=>logs+=data);
 let browser;
 try {
  for(let i=0;;i++){
   if(next.exitCode!==null)throw new Error(`Local server exited: ${logs}`);
   try{const response=await fetch(base+"/admin");if(response.ok)break;}catch{}
   if(i>90)throw new Error(`Local server unavailable: ${logs}`);
   await new Promise(resolve=>setTimeout(resolve,500));
  }
  browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
  const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:"block"});
  await context.route("**/*",route=>{
   const url=new URL(route.request().url());
   if([base,backend].includes(url.origin))return route.continue();
   if(url.origin==="https://va.vercel-scripts.com"){blockedAnalytics++;return route.abort();}
   unexpected.push(`Blocked external request ${url.origin}`);return route.abort();
  });
  await context.addInitScript(({adminToken,user})=>{
   localStorage.setItem("sb-127-auth-token",JSON.stringify({access_token:adminToken,refresh_token:"fixture-refresh",token_type:"bearer",expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,user}));
  },{adminToken,user:user(adminId)});
  const page=await context.newPage();page.setDefaultTimeout(60_000);
  page.on("pageerror",error=>errors.push(error.message));
  const card=label=>page.locator("main button[aria-expanded]").filter({hasText:label});
  const count=async(label,expected)=>{await card(label).filter({hasText:String(expected)}).waitFor();};
  const report=async(status=200)=>{
    const r=await context.request.get(base+"/api/admin/subscriptions/summary",{headers:{Authorization:"Bearer "+adminToken}});
    assert.equal(r.status(),status);return (await r.json()).counts;
  };
  const scenarios=[];
  const check=async(n,stripe)=>{
    const old=await report();
    assert.deepEqual([old.apple_paying_subscribers,old.google_paying_subscribers,old.stripe_paying_subscribers,old.paying_subscribers],[9,1,stripe,n]);
    await count("Paid Users",n);await count("App Access",12);await count("Total Users",12);
    await card("Paid Users").click();
    const detail=page.locator("#member-detail");
    for(const [name,total] of [["Apple / iOS production",9],["Google",1],["Stripe",stripe]]){
      const facet=detail.getByRole("button").filter({hasText:name});await facet.waitFor();
      assert.equal(await facet.locator("b").textContent(),String(total));
      await facet.click();await detail.getByText(total+" of "+n+" records",{exact:true}).waitFor();
      assert.equal(await detail.locator('details:has(> summary > span > b)').count(),total);
      assert.equal(await detail.getByText("Reporting customer 12",{exact:true}).count(),0);
    }
    await detail.getByRole("button",{name:"Clear filters",exact:true}).click();
    await detail.getByText(n+" of "+n+" records",{exact:true}).waitFor();
  };
  await page.goto(base+"/admin");await check(10,0);
  scenarios.push("Apple and Google with verified Stripe zero");
  mode="normal";await page.reload();await check(11,2);
  assert.ok(calls.some(c=>c.after===(500).toString(16).padStart(64,"0")),"Original adapter must retrieve page two");
  if(out)await page.screenshot({path:path.join(out,"dashboard-verified.png"),fullPage:true});
  scenarios.push("Provider filters, verified overlap, expiry, trial, voucher, refund and independent access");
  for(const failure of ["failure","incompatible","sandbox"]){
    mode=failure;await page.reload();await report(503);
    for(const name of ["Paid Users","Monthly Paid","Yearly Paid","Cancelled"])await count(name,"Unavailable");
    await count("App Access",12);await card("Total Users").click();
    await page.getByText("12 of 12 records",{exact:true}).waitFor();
    assert.equal(await page.locator('option[value="trial_active"]').evaluate(option=>option.disabled),true);
    await page.getByPlaceholder("Name or email").fill("Reporting customer 01");
    await page.getByText("1 of 12 records",{exact:true}).waitFor();
    if(out&&failure==="failure")await page.screenshot({path:path.join(out,"dashboard-unavailable.png"),fullPage:true});
    scenarios.push(failure+": payment totals unavailable with working profile directory");
  }
  mode="empty";await page.reload();assert.equal((await report()).paying_subscribers,0);
  await count("Paid Users",0);await card("Paid Users").click();await page.getByText("No matching confirmed records.",{exact:true}).waitFor();
  scenarios.push("Empty verified report gives genuine zero");
  mode="normal";await page.reload();await check(11,2);
  await page.setViewportSize({width:390,height:844});if(out)await page.screenshot({path:path.join(out,"dashboard-mobile.png"),fullPage:true});
  scenarios.push("Recovered report, counts and filters");
  const routes=["/subscriptions/summary","/members","/vip-clients/reconciliation","/finance?target=AED&view=Earned&from=2026-01-01&to=2026-01-02"];
  for(const route of routes){
    const ok=await context.request.get(base+"/api/admin"+route,{headers:{Authorization:"Bearer "+adminToken}});
    assert.equal(ok.status(),200,route);
    assert.ok(!(await ok.text()).includes("fixture-service"));
  }
  const before=calls.filter(c=>c.path.includes("/rpc/")).length;
  for(const [authorization,status] of [[null,401],["Bearer invalid",401],[`Bearer ${memberToken}`,403]]){
   for(const route of routes){
   const response=await context.request.get(base+"/api/admin"+route,{headers:authorization?{Authorization:authorization}:{}});assert.equal(response.status(),status);assert.match(response.headers()["cache-control"],/private, no-store/);
   }
   const deniedWrite=await context.request.post(base+"/api/admin/finance",{headers:authorization?{Authorization:authorization}:{},data:{}});
   assert.equal(deniedWrite.status(),status);
  }
  assert.equal(calls.filter(c=>c.path.includes("/rpc/")).length,before);
  const denied=await context.request.post(base+"/api/admin/subscriptions/summary");assert.equal(denied.status(),405);
  scenarios.push("All four routes deny missing, invalid and ordinary sessions. Unauthorized finance writes rejected");
  assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
  console.log(JSON.stringify({passed:scenarios.length,scenarios,externalRequestsAllowed:0,blockedAnalytics,productionConnections:0,fixtureWrites:0,pageErrors:errors},null,2));
 } finally {
  if(browser)await browser.close();next.kill("SIGTERM");await new Promise(resolve=>fixture.close(resolve));
  if(out)fs.writeFileSync(path.join(out,"local-server.log"),logs);
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;fixture.close();});
