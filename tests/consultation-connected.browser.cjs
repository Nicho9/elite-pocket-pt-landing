// Run only through scripts/test-consultation-isolated.py. Real SQL, fictional Auth.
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
  try{
    const {page:admin,context:adminContext}=await signedContext(browser,'owner@example.test');
    const tab=name=>admin.getByRole('tab',{name,exact:true}).click();
    await admin.getByRole('heading',{name:'Consultations',exact:true}).waitFor();
    passed('independent administrator signs in without an app User row');
    await tab('Invitations');assert.equal(await admin.getByLabel('Invitation offer').inputValue(),'complimentary');
    await admin.getByLabel('Recipient email').fill('alex@example.test');await admin.getByRole('button',{name:'Create invitation',exact:true}).click();
    await admin.getByLabel('Private invitation link').waitFor();const invitationLink=await admin.getByLabel('Private invitation link').inputValue();assert.match(await admin.locator('[role=tabpanel]').innerText(),/AED 0.00/);
    await admin.getByLabel('Recipient email').fill('other@example.test');await admin.getByLabel('Invitation offer').selectOption('standard');await admin.getByRole('button',{name:'Create invitation',exact:true}).click();await admin.getByRole('heading',{name:'Invitation created · AED 499.00'}).waitFor();const otherInvitationLink=await admin.getByLabel('Private invitation link').inputValue();
    passed('complimentary default and AED 499 standard invitations persist with manual one-time links');
    const {page:client,context:clientContext}=await signedContext(browser,'alex@example.test',invitationLink.slice(base.length));
    await client.getByRole('button',{name:'Accept consultation invitation'}).click();await client.getByRole('heading',{name:'Your consent choices'}).waitFor();
    assert.equal(await client.locator('input[type=checkbox]:checked').count(),0);
    for(let i=0;i<4;i++)await client.locator('input[type=checkbox]').nth(i).check();
    await client.getByRole('button',{name:'Save consent choices'}).click();await client.getByRole('status').filter({hasText:'Consent choices saved'}).waitFor();
    await client.getByLabel('First name',{exact:true}).fill('Alex');await client.getByLabel('Surname',{exact:true}).fill('Sample');await client.getByLabel('Date of birth',{exact:true}).fill('1996-06-15');await client.getByLabel('Sex classification for equations').selectOption('male');
    await client.getByRole('button',{name:'Save consultation profile'}).click();await client.getByRole('status').filter({hasText:'Consultation profile saved'}).waitFor();
    const me=await apiCall(client,'me',{});assert.equal(me.body.data.consents.find(c=>c.purpose==='marketing').granted,false);
    assert.equal((await apiCall(client,'overview',{})).status,403);
    assert.equal(new URL(client.url()).hash,'');await fits(client,'registration',390);
    passed('verified recipient redeems, explicit consent enables profile, marketing declined, no app entitlement or administrator access');
    await admin.getByRole('button',{name:'Refresh records'}).click();await tab('Clients');await admin.getByRole('cell',{name:'Alex Sample',exact:true}).waitFor();
    await tab('Appointments');const overview=(await apiCall(admin,'overview',{})).body.data;const invitation=overview.invitations.find(i=>i.recipient_email==='alex@example.test');
    await admin.getByLabel('Redeemed invitation').selectOption(invitation.id);await admin.getByLabel('Appointment (Dubai time)').fill('2026-12-01T08:00');
    await admin.getByRole('button',{name:'Save appointment',exact:true}).click();await admin.getByRole('status').filter({hasText:'Appointment saved'}).waitFor();
    await admin.getByLabel('Assessment date for a new assessment').fill('2026-11-27');await admin.getByRole('button',{name:'Create assessment',exact:true}).click();
    await admin.waitForURL(/\/admin\/consultations\/assessments\//);const assessmentUrl=admin.url(),assessmentId=assessmentUrl.split('/').pop();await admin.getByLabel('Bodyweight (kg)',{exact:true}).waitFor();
    assert.equal(await admin.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'');
    for(const [label,value] of [['Bodyweight (kg)','80'],['Height (cm)','180'],['Waist (cm)','82'],['Hip (cm)','98']])await admin.getByLabel(label,{exact:true}).fill(value);
    const sites=['chest','midaxillary','triceps','subscapular','abdominal','suprailiac','thigh'],readings=[12,14,10,16,18,14,16];
    for(let i=0;i<sites.length;i++)for(let n=1;n<=2;n++)await admin.getByLabel(`${sites[i]} reading ${n} (mm)`,{exact:true}).fill(String(readings[i]));
    await admin.getByLabel('Caliper / equipment identifier').fill('SYNTHETIC CALIPER');await admin.getByLabel('Calibration record reference').fill('SYNTHETIC CALIBRATION');await admin.getByLabel('Measurement time',{exact:true}).fill('2026-11-27T08:00');await admin.getByLabel('Approved caliper maximum (mm)').fill('80');await saved(admin);
    await refreshAuth(admin);assert.equal(await admin.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'80');
    await tab('Calibre');await admin.getByLabel('Assessment date and time').fill('2026-11-27T08:00');
    for(const [label,value] of [['Actual recording duration (seconds)','1800'],['Analysis start (seconds)','600'],['Analysis end (seconds)','900'],['Analysis-window average (kcal/min)','1.25'],['Window VO₂ CV (%)','5'],['Window VCO₂ CV (%)','6'],['Average fat utilisation (%)','61.123456789'],['Average carbohydrate utilisation (%)','60.987654321']])await admin.getByLabel(label,{exact:true}).fill(value);
    await admin.getByLabel('Steady-state evidence source').selectOption('validated_export');await admin.getByLabel('Evidence reference',{exact:true}).fill('SYNTHETIC EVIDENCE ONLY');
    for(const label of ['Test preparation','Test conditions','Calibration information'])await admin.getByLabel(label,{exact:true}).fill(`Synthetic ${label}`);
    for(const label of ['Preparation reviewed','Calibration reviewed','Coach quality review complete'])await admin.getByLabel(label,{exact:true}).check();
    await tab('Interpretation');for(const label of ['Body composition interpretation','Resting metabolism interpretation','Fuel utilisation interpretation','Assessment limitations','Assessment follow-up'])await admin.getByLabel(label,{exact:true}).fill(`Synthetic professional ${label}. Assessment only.`);
    await admin.getByLabel('Private notes — excluded from client reports').fill('PRIVATE_SENTINEL');await saved(admin);
    await admin.reload();await admin.getByLabel('Bodyweight (kg)',{exact:true}).waitFor();assert.equal(await admin.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'80');
    passed('appointment defaults preserved; all raw measurements and interpretation save and recover across auth refresh and reload');
    await tab('Interpretation');await adminContext.setOffline(true);await admin.getByLabel('Private notes — excluded from client reports').fill('OFFLINE_PRIVATE_SENTINEL');await admin.getByRole('button',{name:'Save now / retry'}).click();await admin.locator('[data-draft-status="offline"]').waitFor();
    await adminContext.setOffline(false);await saved(admin);await admin.reload();await tab('Interpretation');assert.equal(await admin.getByLabel('Private notes — excluded from client reports').inputValue(),'OFFLINE_PRIVATE_SENTINEL');
    // The database commits, but the browser loses the first acknowledgement.
    const beforeLost=(await apiCall(admin,'assessment',{assessment:assessmentId})).body.data.head_revision;
    let lost=false;await admin.route('**/api/consultations/draft',async route=>{if(lost)return route.continue();lost=true;await route.fetch();await route.abort();});
    await admin.getByLabel('Private notes — excluded from client reports').fill('LOST_ACK_PRIVATE_SENTINEL');await admin.locator('[data-draft-status="error"]').waitFor();await admin.getByRole('button',{name:'Save now / retry'}).click();await saved(admin);await admin.unroute('**/api/consultations/draft');
    assert.equal((await apiCall(admin,'assessment',{assessment:assessmentId})).body.data.head_revision,beforeLost+1);
    passed('offline save recovery and lost server acknowledgement retry without duplicate revision');
    const second=await adminContext.newPage();await second.goto(assessmentUrl);await second.getByRole('tab',{name:'Interpretation',exact:true}).click();
    await admin.getByLabel('Private notes — excluded from client reports').fill('FIRST_TAB');await saved(admin);
    await second.getByLabel('Private notes — excluded from client reports').fill('SECOND_TAB_RETAINED');await second.locator('[data-draft-status="conflict"]').waitFor();assert.equal(await second.getByLabel('Private notes — excluded from client reports').inputValue(),'SECOND_TAB_RETAINED');
    second.once('dialog',dialog=>dialog.accept());await second.getByRole('button',{name:'Save my edits as the next revision'}).click();await saved(second);await second.close();
    await admin.reload();await tab('Interpretation');assert.equal(await admin.getByLabel('Private notes — excluded from client reports').inputValue(),'SECOND_TAB_RETAINED');
    passed('two-tab conflict preserves edits and requires explicit reconciliation');
    await tab('Client report');await admin.getByRole('button',{name:'Save & calculate on server'}).click();await admin.locator('[data-consultation-report]').waitFor();
    assert.doesNotMatch(await admin.locator('[data-consultation-report]').innerText(),/PRIVATE_SENTINEL|SECOND_TAB_RETAINED/);assert.match(await admin.locator('[data-consultation-report]').innerText(),/1,800/);
    await admin.getByRole('button',{name:'Continue to approval'}).click();await admin.getByLabel(/I have reviewed the client association/).check();await admin.getByRole('button',{name:'Approve private report snapshot'}).click();await admin.getByRole('link',{name:'View approved report',exact:true}).waitFor();
    const reportUrl=await admin.getByRole('link',{name:'View approved report',exact:true}).getAttribute('href'),reportId=reportUrl.split('/').pop();
    const result=(await apiCall(admin,'report',{report:reportId})).body.data;assert.equal(result.snapshot.rmr.value,1800);assert.equal(result.snapshot.device.fatPercent,61.123456789);assert.equal(result.snapshot.device.carbPercent,60.987654321);assert.equal(result.releasedAt,null);
    assert.equal((await apiCall(client,'report',{report:reportId})).status,403);assert.deepEqual((await apiCall(client,'reports',{})).body.data,[]);
    const {page:other,context:otherContext}=await signedContext(browser,'other@example.test','/account/consultations');await other.getByRole('heading',{name:'No released assessment reports yet'}).waitFor();assert.equal((await apiCall(other,'redeem',{command:crypto.randomUUID(),token:new URLSearchParams(new URL(otherInvitationLink).hash.slice(1)).get('token')})).status,200);assert.equal((await apiCall(other,'report',{report:reportId})).status,403);
    assert.equal((await apiCall(client,'report',{report:assessmentId})).status,403);
    assert.equal((await apiCall(client,'pdf-download',{report:reportId})).status,403);
    assert.equal((await apiCall(other,'pdf-download',{report:reportId})).status,403);
    assert.ok(result.artifact);assert.equal((await mailState()).calls.length,0);
    passed('approval automatically generates a private PDF; unapproved/unreleased client report and PDF access denied; no email yet');
    await admin.goto(base+reportUrl);await admin.locator('[data-consultation-report]').waitFor();for(const width of [1440,390,320])await fits(admin,'approved-report',width);
    const storage=await admin.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));assert.doesNotMatch(storage,/PRIVATE_SENTINEL|SECOND_TAB_RETAINED|SYNTHETIC CALIPER/);
    const revisions=(await apiCall(admin,'assessment',{assessment:assessmentId})).body.data.revisions;assert.ok(revisions.length>=5);assert.equal(revisions.at(-1).document.privateNotes,'SECOND_TAB_RETAINED');
    const originalRevisions=JSON.stringify(revisions),originalSnapshot=JSON.stringify(result.snapshot);
    await admin.setViewportSize({width:1440,height:1000});
    const releaseButton=admin.getByRole('button',{name:'Release assessment & send results email',exact:true});assert.equal(await releaseButton.isDisabled(),true);
    await admin.getByRole('button',{name:'Review final PDF',exact:true}).click();await admin.getByText('Private PDF loaded and integrity checked.',{exact:false}).waitFor();
    await admin.getByLabel(/I have reviewed this exact final PDF/).check();
    await mailMode('reject');await releaseButton.click();await admin.locator('[data-delivery-status="failed"]').waitFor();
    const state1=await mailState();assert.equal(state1.calls.length,1);assert.equal(state1.emails.length,0);
    const clientReport=(await apiCall(client,'report',{report:reportId})).body.data;assert.ok(clientReport.releasedAt);assert.equal(JSON.stringify(clientReport.snapshot),originalSnapshot);
    await client.goto(base+'/account/consultations');await client.getByRole('button',{name:'2026-11-27',exact:true}).click();await client.getByRole('button',{name:'Download complete PDF',exact:true}).waitFor();
    const downloadPromise=client.waitForEvent('download');await client.getByRole('button',{name:'Download complete PDF',exact:true}).click();const downloaded=await downloadPromise;const pdfFile=path.join(output,'synthetic-approved-assessment.pdf');await downloaded.saveAs(pdfFile);assert.equal(crypto.createHash('sha256').update(fs.readFileSync(pdfFile)).digest('hex'),result.artifact.sha256);
    assert.equal((await apiCall(other,'report',{report:reportId})).status,403);assert.equal((await apiCall(other,'pdf-download',{report:reportId})).status,403);
    assert.equal((await fetch(api+`/storage/v1/object/public/consultation-reports/consultation/${reportId}/approved.pdf`)).status,403);
    passed('final-PDF review gates release; released dashboard and exact private PDF available only to the owning client even when email fails');
    await admin.getByRole('button',{name:'Retry failed delivery',exact:true}).click();await admin.locator('[data-delivery-status="accepted"]').waitFor();
    let mail=await mailState();assert.equal(mail.calls.length,2);assert.equal(mail.emails.length,1);assert.equal(mail.calls[0].key,mail.calls[1].key);
    const initial=mail.emails[0];assert.equal(initial.to[0],'alex@example.test');assert.doesNotMatch(initial.html,/PRIVATE_SENTINEL|SECOND_TAB_RETAINED|SYNTHETIC CALIPER|1,800|\/api\/newsletter|storage\/v1|access_token/);
    const links=[...initial.html.matchAll(/href="([^"]+)"/g)].map(m=>m[1].replaceAll('&amp;','&'));assert.equal(links.length,2);
    fs.writeFileSync(path.join(output,'synthetic-results-email.html'),initial.html);
    // Follow the actual generated email link from a fresh, signed-out browser context.
    const {page:emailClient,context:emailContext}=await signedContext(browser,'alex@example.test',links[1].slice(base.length));await emailClient.getByRole('button',{name:'Download complete PDF',exact:true}).waitFor();await emailClient.getByRole('button',{name:'Review final PDF',exact:true}).click();await emailClient.getByText('Private PDF loaded and integrity checked.',{exact:false}).waitFor();await emailContext.close();
    const repeated=await Promise.all([apiCall(admin,'release',{command:crypto.randomUUID(),report:reportId,pdfHash:result.artifact.sha256}),apiCall(admin,'release',{command:crypto.randomUUID(),report:reportId,pdfHash:result.artifact.sha256})]);assert.ok(repeated.every(r=>r.status===200));assert.equal((await mailState()).calls.length,2);
    assert.equal((await webhook(initial,'msg_synthetic_initial',false)).status,400);assert.equal((await webhook(initial,'msg_synthetic_initial')).status,204);assert.equal((await webhook(initial,'msg_synthetic_initial')).status,204);
    await admin.getByRole('button',{name:'Refresh report & delivery status'}).click();await admin.locator('[data-delivery-status="delivered"]').waitFor();
    passed('definite failure retries with the same provider key; actual emailed links survive sign-in; duplicate concurrent release and verified webhook replay do not duplicate initial delivery');
    await mailMode('unknown');admin.once('dialog',dialog=>dialog.accept());await admin.getByRole('button',{name:'Send another copy',exact:true}).click();await admin.locator('[data-delivery-status="unknown"]').waitFor();
    mail=await mailState();assert.equal(mail.calls.length,3);assert.equal(mail.emails.length,2);
    const jobs=(await apiCall(admin,'delivery-status',{report:reportId})).body.data,uncertain=jobs.find(j=>j.status==='unknown');assert.ok(uncertain);
    assert.equal((await apiCall(admin,'delivery',{command:crypto.randomUUID(),delivery:uncertain.id,mode:'retry'})).status,400);
    assert.equal((await webhook(mail.emails[1],'msg_synthetic_resend')).status,204);
    await admin.getByRole('button',{name:'Refresh report & delivery status'}).click();await admin.getByRole('button',{name:'Check provider status'}).first().click();await admin.getByText(/Provider: delivered/).waitFor();
    assert.equal(JSON.stringify((await apiCall(admin,'assessment',{assessment:assessmentId})).body.data.revisions),originalRevisions);
    assert.equal(JSON.stringify((await apiCall(client,'report',{report:reportId})).body.data.snapshot),originalSnapshot);
    passed('explicit resend is separate; uncertain sends cannot be blindly retried; provider reconciliation works; all assessment revisions and approved snapshot remain unchanged');
    assert.equal((await fetch(base+'/api/consultations/worker',{method:'POST'})).status,401);
    const firstBytes=fs.readFileSync(pdfFile);assert.ok(firstBytes.length>10000);
    // Withdrawal fences both live channels while retaining immutable artifacts/history.
    assert.equal((await apiCall(admin,'withdraw',{report:reportId,reason:'Synthetic withdrawal validation'})).status,200);
    assert.equal((await apiCall(client,'report',{report:reportId})).status,403);assert.equal((await apiCall(client,'pdf-download',{report:reportId})).status,403);
    assert.deepEqual((await apiCall(client,'reports',{})).body.data,[]);
    passed('withdrawal removes client viewing/downloading without deleting historical data; scheduled worker requires its own secret');
    const previewResponse=await admin.goto(base+'/admin/consultations/preview');assert.equal(previewResponse.status(),404);assert.equal(await admin.getByRole('button',{name:'Open synthetic assessment',exact:true}).count(),0);
    passed('no plaintext assessment browser storage; approved report responsive; synthetic studio excluded from production release');
    await clientContext.close();await otherContext.close();await adminContext.close();
    console.log(JSON.stringify({passed:checks.length,checks},null,2));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
