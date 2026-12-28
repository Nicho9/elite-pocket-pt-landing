// Synthetic only: launch through scripts/test-consultation-isolated.py --registration.
/* eslint-disable @typescript-eslint/no-require-imports -- Local standalone Playwright runner. */
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const base=process.env.CONSULTATION_TEST_BASE,api=process.env.CONSULTATION_TEST_API;
assert.equal(new URL(base).hostname,'127.0.0.1');assert.equal(new URL(api).hostname,'127.0.0.1');
async function call(page,action,payload){return page.evaluate(async({action,payload})=>{const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k));const session=key&&JSON.parse(localStorage.getItem(key));const r=await fetch(`/api/consultations/${action}`,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session.access_token}`}:{})},body:JSON.stringify(payload)});return {status:r.status,body:await r.json()};},{action,payload});}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE});
  try{
    async function page(){const context=await browser.newContext();await context.route('**/*',r=>[new URL(base).origin,new URL(api).origin].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await context.newPage();p.setDefaultTimeout(20000);return p;}
    const owner=await page();await owner.goto(base+'/admin/consultations');await owner.getByLabel('Email address',{exact:true}).fill('owner@example.test');await owner.getByLabel('Password',{exact:true}).fill('synthetic-password');await owner.getByRole('button',{name:'Sign in',exact:true}).click();await owner.getByRole('heading',{name:'Consultations',exact:true}).waitFor();
    async function invite(email){const r=await call(owner,'invite',{command:crypto.randomUUID(),email,expires:new Date(Date.now()+86400000).toISOString(),adjustment:'complimentary',value:0});assert.equal(r.status,200);assert.equal(r.body.data.emailDelivery.status,'accepted');return r.body.data.token;}
    const requests=[];
    const guest=await page();guest.on("request",r=>requests.push(new URL(r.url()).pathname));
    await guest.goto(base+'/consultations/register');
    await guest.getByText('Open the personal invitation in your email to complete your registration.').waitFor();
    assert.equal(await guest.locator('input,form').count(),0);
    for(const email of ['new-client@example.test','alex@example.test']){
      const token=await invite(email);
      const {emails}=await (await fetch(api+'/test/mail-state')).json();
      const sent=emails.find(m=>m.to.includes(email));
      assert.ok(sent.text.includes('/consultations/register#token='+token));
      const client=await page();client.on("request",r=>requests.push(new URL(r.url()).pathname));
      await client.goto(base+'/consultations/register#token='+token);
      await client.getByRole('heading',{name:'Before we begin'}).waitFor();
      assert.equal(await client.locator('input[type=password],input:checked').count(),0);
      const submit=client.getByRole('button',{name:'Complete registration'});
      assert.ok(await submit.isDisabled());
      await client.getByLabel('Email address that received your invitation').fill('wrong@example.test');
      for(let i=0;i<4;i++)await client.locator('input[type=checkbox]').nth(i).check();
      await client.getByLabel('First name',{exact:true}).fill('Alex');await client.getByLabel('Surname',{exact:true}).fill('Synthetic');
      await client.getByLabel('Date of birth',{exact:true}).fill('1996-06-15');await client.getByLabel('Sex for assessment calculations').selectOption('male');
      for(const label of ['Any relevant health conditions?','Taking any relevant medications?','Have you been unwell recently?'])await client.getByLabel(label).selectOption('No');
      const attempt=async()=>{const done=client.waitForResponse(r=>r.url()===base+'/api/consultations/register');await submit.click();return done};
      assert.equal((await attempt()).status(),400);
      await client.getByLabel('Email address that received your invitation').fill(email);
      const r=await attempt();assert.equal(r.status(),200);
      assert.deepEqual((await r.json()).data,{state:'registered',marketingRequested:false,finalPriceFils:0});
      await client.getByRole('heading',{name:'You’re registered'}).waitFor();
      assert.equal(new URL(client.url()).hash,'');
      const storage=await client.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));
      assert.ok(!storage.includes(token));assert.doesNotMatch(storage,/auth-token|Synthetic|healthScreening|@example.test/);
      assert.equal((await call(client,'overview',{})).status,401);
      assert.equal((await call(client,'reports',{})).status,401);
      const submitted=r.request().postDataJSON();
      assert.equal((await call(client,'register',submitted)).status,200);
      assert.equal((await call(client,'register',{...submitted,command:crypto.randomUUID()})).status,400);
      console.log("PASS: invitation requires matching email, prevents duplicate redemption and leaves optional marketing off");
    }
    assert.equal(requests.some(p=>p.startsWith('/auth/')||p.includes('register-account')),false);
    assert.equal((await call(guest,'register-account',{})).status,410);
    const overview=(await call(owner,'overview',{})).body.data;
    for(const email of ['alex@example.test','new-client@example.test']){
      const matches=overview.clients.filter(c=>c.verified_email===email);
      assert.equal(matches.length,1);assert.equal(matches[0].auth_user_id,null);
    }
    console.log('PASS: new and existing emails require no new Auth identity, login or linking to app records');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
