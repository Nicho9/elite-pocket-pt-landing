// Run only through scripts/test-consultation-account-free.py. Local SQL and mocked providers.
/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS browser runner loads the installed Playwright path supplied by the local harness. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const base=process.env.CONSULTATION_TEST_BASE,api=process.env.CONSULTATION_TEST_API,output=process.env.CONSULTATION_TEST_OUTPUT;
assert.equal(new URL(base).hostname,'127.0.0.1');assert.equal(new URL(api).hostname,'127.0.0.1');
fs.mkdirSync(output,{recursive:true});
const checks=[];const passed=label=>{checks.push(label);console.log('PASS:',label);};
async function signedContext(browser,email,route='/admin/consultations'){
  const context=await browser.newContext();
  await context.route('**/*',r=>{const u=new URL(r.request().url());return [new URL(base).origin,new URL(api).origin].includes(u.origin)?r.continue():r.abort();});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  page.on('response',async response=>{if(response.url().includes('/api/consultations/')&&response.status()>=400){const body=await response.json().catch(()=>({}));console.log('Synthetic API response:',new URL(response.url()).pathname,response.status(),body.error?.code);}});
  await page.goto(base+route);await page.getByLabel('Email address',{exact:true}).fill(email);await page.getByLabel('Password',{exact:true}).fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
  return {page,context};
}
async function apiCall(page,action,payload){return page.evaluate(async({action,payload})=>{const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k)),session=JSON.parse(localStorage.getItem(key));const r=await fetch(`/api/consultations/${action}`,{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify(payload)});return {status:r.status,body:await r.json()};},{action,payload});}
async function saved(page){await page.locator('[data-draft-status="saved"]').waitFor();}
async function refreshAuth(page){await page.evaluate(()=>{const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k));const channel=new BroadcastChannel(key);channel.postMessage({event:'SIGNED_IN',session:JSON.parse(localStorage.getItem(key))});setTimeout(()=>channel.close(),100);});}
async function fits(page,name,width){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} overflow at ${width}`);await page.screenshot({path:path.join(output,`${name}-${width}.png`),fullPage:true});}
async function mailState(){return (await fetch(api+'/test/mail-state')).json();}
async function mailMode(mode){await fetch(api+'/test/mail-control',{method:'POST',body:JSON.stringify({mode})});}
async function webhook(email,key,valid=true){const body=JSON.stringify({type:'email.delivered',created_at:new Date().toISOString(),data:{email_id:email.id,to:email.to,tags:Object.fromEntries(email.tags.map(t=>[t.name,t.value]))}}),timestamp=String(Math.floor(Date.now()/1000));const signature=crypto.createHmac('sha256',Buffer.from(process.env.CONSULTATION_RESEND_WEBHOOK_SECRET.slice(6),'base64')).update(`${key}.${timestamp}.${body}`).digest('base64');return fetch(base+'/api/consultations/resend-webhook',{method:'POST',body,headers:{'svix-id':key,'svix-timestamp':timestamp,'svix-signature':`v1,${valid?signature:'invalid'}`}});}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE});
 const fixture=JSON.parse(process.env.CONSULTATION_TEST_FIXTURE);
 try{
  const {page:admin,context:adminContext}=await signedContext(browser,'owner@example.test');
  await admin.getByRole('heading',{name:'Consultations',exact:true}).waitFor();
  const clientContext=await browser.newContext();const clientRequests=[];
  await clientContext.route('**/*',r=>{const u=new URL(r.request().url());clientRequests.push(u.pathname);return [new URL(base).origin,new URL(api).origin].includes(u.origin)?r.continue():r.abort();});
  const client=await clientContext.newPage();client.setDefaultTimeout(20000);
  await client.goto(base+'/consultations/register#token='+fixture.invitation.token);
  await client.getByRole('heading',{name:'Before we begin'}).waitFor();
  assert.equal(await client.locator('input[type=password]').count(),0);
  assert.equal(await client.locator('input[type=checkbox]:checked').count(),0);
  assert.equal(await client.getByRole('button',{name:'Complete registration'}).isDisabled(),true);
  await client.getByLabel('Email address that received your invitation').fill('new-client@example.test');
  for(let i=0;i<4;i++)await client.locator('input[type=checkbox]').nth(i).check();
  await client.getByLabel('First name',{exact:true}).fill('Alex');await client.getByLabel('Surname',{exact:true}).fill('Synthetic');
  await client.getByLabel('Date of birth',{exact:true}).fill('1996-06-15');await client.getByLabel('Sex for assessment calculations').selectOption('male');
  for(const label of ['Any relevant health conditions?','Taking any relevant medications?','Have you been unwell recently?'])await client.getByLabel(label).selectOption('No');
  for(const width of [1440,390])await fits(client,'registration',width);
  let lost=false,submitted,receipt;
  await client.route('**/api/consultations/register',async route=>{
   submitted=route.request().postDataJSON();
   if(lost)return route.continue();lost=true;const response=await route.fetch();assert.equal(response.status(),200);receipt=await response.json();await route.abort();
  });
  await client.getByRole('button',{name:'Complete registration'}).click();
  await client.getByRole('button',{name:'Retry same registration'}).waitFor();
  assert.equal(await client.getByLabel('First name',{exact:true}).isDisabled(),true);
  await client.getByRole('button',{name:'Retry same registration'}).click();
  await client.getByRole('heading',{name:'You’re registered'}).waitFor();
  assert.equal(clientRequests.some(p=>p.startsWith('/auth/')||p.includes('register-account')),false);
  assert.doesNotMatch(await client.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}})),/Alex|Synthetic|auth-token|healthScreening/);
  const repeat=await client.evaluate(async input=>{const r=await fetch('/api/consultations/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});return {status:r.status,body:await r.json()};},submitted);
  assert.equal(repeat.status,200);assert.deepEqual(repeat.body,receipt);
  const substituted=await client.evaluate(async input=>{const r=await fetch('/api/consultations/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,command:crypto.randomUUID()})});return r.status;},submitted);
  assert.equal(substituted,400);
  assert.equal((await fetch(base+'/api/consultations/register-account',{method:'POST'})).status,410);
  assert.equal((await fetch(base+'/api/consultations/overview',{method:'POST'})).status,401);
  passed('invitation opens ProfileForm without Auth; optional newsletter starts unchecked; lost registration acknowledgement retries the identical command; duplicate registration is prevented');

  const overview=(await apiCall(admin,'overview',{})).body.data;
  const customer=overview.clients.find(c=>c.verified_email==='new-client@example.test');assert.ok(customer);assert.equal(customer.auth_user_id,null);assert.equal(customer.profile.firstName,'Alex');
  await admin.reload();await admin.getByRole('tab',{name:'Clients',exact:true}).click();await admin.getByText('Alex Synthetic',{exact:true}).first().waitFor();
  passed('existing authenticated consultation admin portal lists the account-free client and saved consent');
  async function ok(action,data){const r=await apiCall(admin,action,data);assert.equal(r.status,200,JSON.stringify({action,body:r.body}));return r.body.data;}
  const appt=await ok('appointment',{command:crypto.randomUUID(),invitation:fixture.invitation.invitationId,expected:0,start:'2026-11-27T08:00:00Z',minutes:40,recording:30,status:'scheduled',payment:'not_required'});
  const assessment=await ok('create-assessment',{command:crypto.randomUUID(),appointment:appt.id??appt.appointmentId,date:'2026-11-27'});
  const assessmentId=assessment.assessmentId;
  let a=await ok('assessment',{assessment:assessmentId});
  await ok('draft',{command:crypto.randomUUID(),assessment:assessmentId,expected:a.head_revision,document:fixture.document});
  a=await ok('assessment',{assessment:assessmentId});
  const calc=await ok('calculate',{assessment:assessmentId,expected:a.head_revision});
  assert.equal((await mailState()).calls.length,0);
  const approved=await ok('approve',{command:crypto.randomUUID(),assessment:assessmentId,expected:a.head_revision,calculationHash:calc.calculationHash});
  const reportId=approved.reportId,result=await ok('report',{report:reportId});assert.ok(result.artifact);assert.equal(result.releasedAt,null);
  assert.equal((await mailState()).calls.length,0);
  assert.equal((await fetch(api+`/storage/v1/object/public/consultation-reports/consultation/${reportId}/approved.pdf`)).status,403);
  const {page:other,context:otherContext}=await signedContext(browser,'other@example.test');
  assert.equal((await apiCall(other,'overview',{})).status,403);
  assert.equal((await apiCall(other,'report',{report:reportId})).status,403);
  assert.equal((await apiCall(other,'pdf-download',{report:reportId})).status,403);
  assert.equal((await apiCall(other,'release',{command:crypto.randomUUID(),report:reportId,pdfHash:result.artifact.sha256})).status,403);
  await admin.goto(base+'/admin/consultations/reports/'+reportId);await admin.locator('[data-consultation-report]').waitFor();
  const releaseButton=admin.getByRole('button',{name:'Release assessment & send results email',exact:true});assert.equal(await releaseButton.isDisabled(),true);
  await admin.getByRole('button',{name:'Review final PDF',exact:true}).click();await admin.getByText('Private PDF loaded and integrity checked.',{exact:false}).waitFor();
  await admin.getByLabel(/I have reviewed this exact final PDF/).check();
  await mailMode('reject');await releaseButton.click();await admin.locator('[data-delivery-status="failed"]').waitFor();
  assert.equal((await mailState()).calls.length,1);assert.equal((await mailState()).emails.length,0);
  passed('real SQL assessment/calculation/approval generates the private PDF; admin review gates release; other identities and public storage access are denied');

  let job=(await ok('delivery-status',{report:reportId}))[0];
  for(const mode of ['missing','corrupt']){
   await fetch(api+'/test/storage-control',{method:'POST',body:JSON.stringify({mode})});
   await ok('delivery',{command:crypto.randomUUID(),delivery:job.id,mode:'retry'});
   job=(await ok('delivery-status',{report:reportId}))[0];assert.equal(job.status,'failed');assert.equal((await mailState()).calls.length,1);
  }
  await ok('delivery',{command:crypto.randomUUID(),delivery:job.id,mode:'retry'});
  let mail=await mailState();assert.equal(mail.calls.length,2);assert.equal(mail.emails.length,1);assert.equal(mail.calls[0].key,mail.calls[1].key);
  const initial=mail.emails[0];assert.deepEqual(initial.to,['new-client@example.test']);assert.equal(initial.attachments.length,1);
  const attachment=initial.attachments[0];assert.equal(attachment.filename,'elite-pocket-pt-assessment.pdf');assert.equal(attachment.content_type,'application/pdf');assert.equal(attachment.path,undefined);assert.equal(attachment.content_id,undefined);
  const bytes=Buffer.from(attachment.content,'base64');assert.equal(bytes.length,result.artifact.byteLength);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),result.artifact.sha256);assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
  assert.doesNotMatch(initial.html+initial.text,/dashboard|sign.in|login|href=|storage\/v1|PRIVATE_SENTINEL|1,800/i);
  fs.writeFileSync(path.join(output,'synthetic-approved-assessment.pdf'),bytes);fs.writeFileSync(path.join(output,'synthetic-results-email.html'),initial.html);
  const repeated=await Promise.all([ok('release',{command:crypto.randomUUID(),report:reportId,pdfHash:result.artifact.sha256}),ok('release',{command:crypto.randomUUID(),report:reportId,pdfHash:result.artifact.sha256})]);assert.equal(repeated.length,2);assert.equal((await mailState()).calls.length,2);
  assert.equal((await webhook(initial,'msg_synthetic_initial',false)).status,400);
  assert.equal((await webhook(initial,'msg_synthetic_initial')).status,204);assert.equal((await webhook(initial,'msg_synthetic_initial')).status,204);
  assert.equal((await ok('delivery-status',{report:reportId}))[0].status,'delivered');
  passed('missing/corrupt storage sends nothing; definite failures retry with the same key; Resend receives a normal PDF attachment identical to the reviewed artifact; duplicate release/webhooks are safe');

  await mailMode('unknown');await ok('delivery',{command:crypto.randomUUID(),delivery:job.id,mode:'resend'});
  const unknown=(await ok('delivery-status',{report:reportId})).find(d=>d.status==='unknown');assert.ok(unknown);mail=await mailState();assert.equal(mail.emails.length,2);
  assert.equal((await apiCall(admin,'delivery',{command:crypto.randomUUID(),delivery:unknown.id,mode:'retry'})).status,400);
  await ok('process-deliveries',{});assert.equal((await mailState()).calls.length,3);
  assert.equal((await webhook(mail.emails[1],'msg_synthetic_resend')).status,204);
  assert.equal((await ok('delivery-status',{report:reportId})).every(d=>d.status==='delivered'),true);
  assert.equal((await fetch(base+'/api/consultations/worker',{method:'POST'})).status,401);
  await ok('withdraw',{report:reportId,reason:'Synthetic withdrawal check'});
  assert.equal((await apiCall(admin,'delivery',{command:crypto.randomUUID(),delivery:job.id,mode:'resend'})).status,400);
  const deniedPdf=await admin.evaluate(async id=>{const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k)),session=JSON.parse(localStorage.getItem(key));return (await fetch('/api/consultations/pdf-download',{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({report:id})})).status;},reportId);assert.equal(deniedPdf,409);
  assert.equal((await ok('report',{report:reportId})).artifact.sha256,result.artifact.sha256);
  passed('unknown provider responses cannot be retried blindly; signed reconciliation preserves tracking; withdrawal prevents further sends and downloads without deleting the approved artifact');
  await clientContext.close();await otherContext.close();await adminContext.close();
  console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
