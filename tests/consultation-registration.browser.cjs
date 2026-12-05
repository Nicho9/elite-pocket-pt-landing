// Synthetic only: launch through scripts/test-consultation-isolated.py --registration.
/* eslint-disable @typescript-eslint/no-require-imports -- Local standalone Playwright runner. */
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const base=process.env.CONSULTATION_TEST_BASE,api=process.env.CONSULTATION_TEST_API;
assert.equal(new URL(base).hostname,'127.0.0.1');assert.equal(new URL(api).hostname,'127.0.0.1');
async function call(page,action,payload){return page.evaluate(async({action,payload})=>{const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k));const session=key&&JSON.parse(localStorage.getItem(key));const r=await fetch(`/api/consultations/${action}`,{method:'POST',headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session.access_token}`}:{})},body:JSON.stringify(payload)});return {status:r.status,body:await r.json()};},{action,payload});}
async function state(){return (await fetch(api+'/test/registration-state')).json();}
async function fixture(action,payload){return (await fetch(api+'/test/'+action,{method:'POST',body:JSON.stringify(payload)})).json();}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE});
  try{
    async function page(){const context=await browser.newContext();await context.route('**/*',r=>[new URL(base).origin,new URL(api).origin].includes(new URL(r.request().url()).origin)?r.continue():r.abort());const p=await context.newPage();p.setDefaultTimeout(20000);return p;}
    const owner=await page();await owner.goto(base+'/admin/consultations');await owner.getByLabel('Email address',{exact:true}).fill('owner@example.test');await owner.getByLabel('Password',{exact:true}).fill('synthetic-password');await owner.getByRole('button',{name:'Sign in',exact:true}).click();await owner.getByRole('heading',{name:'Consultations',exact:true}).waitFor();
    async function invite(email){const r=await call(owner,'invite',{command:crypto.randomUUID(),email,expires:new Date(Date.now()+86400000).toISOString(),adjustment:'complimentary',value:0});assert.equal(r.status,200);return r.body.data.token;}
    const token=await invite('new-client@example.test'),link=base+'/consultations/register#token='+token;
    const client=await page();await client.goto(base+'/consultations/register');await client.getByRole('button',{name:'Sign in',exact:true}).waitFor();assert.equal(await client.getByRole('button',{name:'Create consultation account',exact:true}).count(),0);
    await client.goto(link);await client.reload();await client.getByRole('heading',{name:'Create a consultation website account'}).waitFor();assert.equal(new URL(client.url()).hash,'');
    await client.getByLabel('Invitation email address').fill('new-client@example.test');await client.getByLabel('New consultation password').fill('synthetic-password');await client.getByRole('button',{name:'Create consultation account',exact:true}).click();await client.getByRole('status').filter({hasText:'verification email has been requested'}).waitFor();
    let data=await state();assert.equal(data.created.length,1);assert.equal(data.confirmations.length,1);assert.equal(data.confirmations[0].redirect,base+'/consultations/confirm');
    assert.equal(await client.getByLabel('New consultation password').inputValue(),'');
    const storage=await client.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.ok(!storage.includes(token));assert.doesNotMatch(storage,/synthetic-password/);
    await client.getByLabel('Email address',{exact:true}).fill('new-client@example.test');await client.getByLabel('Password',{exact:true}).fill('synthetic-password');await client.getByRole('button',{name:'Sign in',exact:true}).click();await client.getByRole('alert').filter({hasText:'Sign-in failed'}).waitFor();
    console.log('PASS: invitation-only form creates unverified Auth identity; no session before verification; credentials/invitation not persisted in browser storage.');
    await client.getByRole('button',{name:'Resend consultation verification'}).click();await client.getByRole('alert').filter({hasText:'Please wait at least one minute'}).waitFor();assert.equal((await state()).confirmations.length,1);
    await fixture('registration-clock',{email:'new-client@example.test'});await client.getByRole('button',{name:'Resend consultation verification'}).click();await client.getByRole('status').filter({hasText:'verification email has been requested'}).waitFor();data=await state();assert.equal(data.created.length,1);assert.equal(data.confirmations.length,2);
    const verification=await fixture('confirm-registration',{token:data.confirmations[1].token});
    await client.goto(verification.redirect);await client.getByRole('heading',{name:'Consultation email verification'}).waitFor();
    await client.waitForFunction(()=>!window.location.hash);
    await client.goto(link);await client.getByRole('button',{name:'Accept consultation invitation'}).click();await client.getByRole('heading',{name:'Your consent choices'}).waitFor();
    assert.equal(await client.locator('input[type=checkbox]:checked').count(),0);
    await client.getByRole('button',{name:'Save consent choices'}).click();await client.getByRole('status').filter({hasText:'Consent choices saved'}).waitFor();
    const me=await call(client,'me',{});assert.equal(me.status,200);assert.equal(me.body.data.verified_email,'new-client@example.test');assert.equal(me.body.data.consents.find(c=>c.purpose==='marketing').granted,false);
    assert.equal((await call(client,'overview',{})).status,403);assert.deepEqual((await call(client,'reports',{})).body.data,[]);
    console.log('PASS: resend reuses one account; verified recipient redeems, consent remains unchecked, marketing decline saved, no admin authority or foreign reports.');
    const existingToken=await invite('alex@example.test'),collision=await page();await collision.goto(base+'/consultations/register#token='+existingToken);await collision.getByRole('heading',{name:'Create a consultation website account'}).waitFor();
    const result=await call(collision,'register-account',{token:existingToken,email:'alex@example.test',password:'different-password'});assert.equal(result.status,200);assert.equal((await state()).created.length,1);assert.equal((await state()).confirmations.length,2);
    await collision.getByLabel('Email address',{exact:true}).fill('alex@example.test');await collision.getByLabel('Password',{exact:true}).fill('synthetic-password');await collision.getByRole('button',{name:'Sign in',exact:true}).click();await collision.getByRole('button',{name:'Accept consultation invitation'}).click();await collision.getByRole('heading',{name:'Your consent choices'}).waitFor();
    console.log('PASS: existing-account collision creates nothing, sends nothing, preserves old password, and existing registration still works.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
