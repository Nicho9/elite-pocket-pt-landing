// Exercises the production Next handlers and real disposable PostgreSQL through
// the localhost transport in scripts/test-newsletter-workflow.py. Email is mocked.
const assert=require('node:assert/strict');
const {setup,fill,refresh,newCampaign}=require('./newsletter-editor.browser.cjs');
const {login,base,chromium}=require('./management-portal.browser.cjs');
const fixtureApi=process.env.NEWSLETTER_FIXTURE_API;
assert.equal(new URL(fixtureApi).hostname,'127.0.0.1');
const state=async()=>fetch(fixtureApi+'/test/state').then(r=>r.json());
const control=async data=>fetch(fixtureApi+'/test/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
async function saved(page){await page.getByLabel('Newsletter draft recovery').getByRole('status').filter({hasText:/^All changes saved$/}).waitFor();}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE});
 try{
  const f=await setup(browser),{page,context,service}=f;
  // Forward only the newsletter persistence and test-send endpoints to real Next.
  // Other portal reads remain isolated fixtures; subscriber delivery is forbidden.
  await context.route('**/api/admin/newsletter/**',async route=>{
   const u=new URL(route.request().url());
   if(/\/drafts(?:\/[^/]+)?$/.test(u.pathname)||u.pathname.endsWith('/test-send'))return route.continue();
   if(u.pathname.endsWith('/recipient-preview'))return route.fulfill({contentType:'application/json',body:JSON.stringify({success:true,targetAudience:'active_members',recipients:[],segmentBreakdown:{},total:0})});
   return route.fallback();
  });
  await login(page);await page.waitForURL(url=>url.pathname==='/admin/portal');await page.getByRole('heading',{name:'Management portal',exact:true}).waitFor();
  await page.goto(base+'/admin/newsletter');await newCampaign(page);await page.getByLabel('Campaign subject',{exact:true}).waitFor();
  assert.equal(await page.locator('.newsletter-editor').innerHTML(),'');
  await fill(page,'Database workflow');await page.getByRole('button',{name:'Save draft',exact:true}).click();await saved(page);
  let db=await state();assert.equal(db.rows.length,3);const first=db.rows.find(r=>r.subject==='Database workflow');assert.equal(first.status,'draft');assert.match(page.url(),new RegExp(first.id));
  await page.getByRole('link',{name:'Drafts',exact:true}).click();await page.getByText('Database workflow',{exact:true}).waitFor();assert.equal(await page.getByText('Historical sent',{exact:true}).count(),0);
  await page.locator(`a[href="/admin/newsletter/drafts/${first.id}"]`).click();await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'Database workflow');
  await page.getByLabel('Campaign subject',{exact:true}).fill('Database edited');
  await page.locator('.newsletter-editor').evaluate(el=>{el.innerHTML='<p>First</p><p>Last</p>';el.dispatchEvent(new InputEvent('input',{bubbles:true}));el.focus();const r=document.createRange();r.setStart(el,1);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r);window.__editor=el;});
  service.answers.push('https://example.test/database-image.png','Database image');await page.getByRole('button',{name:'Insert image',exact:true}).click();
  assert.ok(await page.locator('.newsletter-editor').evaluate(el=>Boolean(el.firstChild.compareDocumentPosition(el.querySelector('img'))&Node.DOCUMENT_POSITION_FOLLOWING)&&Boolean(el.querySelector('img').compareDocumentPosition(el.lastChild)&Node.DOCUMENT_POSITION_FOLLOWING)));
  await page.getByRole('button',{name:'Save changes',exact:true}).click();await saved(page);db=await state();assert.equal(db.rows.length,3);assert.ok(db.rows.find(r=>r.id===first.id).body.includes('database-image.png'));
  const other=await context.newPage();await other.goto(base+'/privacy');await other.bringToFront();await page.bringToFront();await refresh(page,'TOKEN_REFRESHED');assert.ok(await page.evaluate(()=>window.__editor===document.querySelector('.newsletter-editor')));await other.close();
  await page.getByLabel('Test email',{exact:true}).fill('synthetic@example.test');await page.getByLabel('Campaign subject',{exact:true}).fill('Saved before actual test handler');await page.getByRole('button',{name:'Send test',exact:true}).click();await page.getByText('Test email queued separately. Your draft is preserved.',{exact:true}).waitFor();await fetch(base+'/api/internal/newsletter/run',{method:'POST',headers:{Authorization:'Bearer '+process.env.NEWSLETTER_WORKER_SECRET}});db=await state();assert.equal(db.mails.length,1);assert.equal(db.mails[0].subject,'[TEST] Saved before actual test handler');assert.equal(db.rows.find(r=>r.id===first.id).status,'draft');
  await control({failMail:true});await page.getByLabel('Campaign subject',{exact:true}).fill('Provider failure preserves draft');await page.getByRole('button',{name:'Send test',exact:true}).click();await page.getByText('Test email queued separately. Your draft is preserved.',{exact:true}).waitFor();await fetch(base+'/api/internal/newsletter/run',{method:'POST',headers:{Authorization:'Bearer '+process.env.NEWSLETTER_WORKER_SECRET}});db=await state();assert.ok(db.deliveries.some(d=>d.state==='retry'));assert.equal(db.mails.length,1);assert.equal(db.rows.find(r=>r.id===first.id).subject,'Provider failure preserves draft');await control({failMail:false});
  await control({failWrites:true});await page.getByLabel('Campaign subject',{exact:true}).fill('Database failure preserved');await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Save failed - retry',{exact:true}).waitFor();assert.equal(await page.getByText('All changes saved',{exact:true}).count(),0);await page.getByRole('button',{name:'Send test',exact:true}).click();await page.getByText(/Test not sent:/).waitFor();assert.equal((await state()).mails.length,1);
  await control({failWrites:false});await page.getByRole('button',{name:'Save changes',exact:true}).click();await saved(page);assert.equal((await state()).rows.length,3);
  await page.getByRole('link',{name:'Back to drafts',exact:true}).click();await page.getByText('Database failure preserved',{exact:true}).waitFor();await newCampaign(page);await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.locator('.newsletter-editor').innerHTML(),'');await fill(page,'Independent database campaign');await saved(page);assert.equal((await state()).rows.length,4);
  const token=await page.evaluate(()=>JSON.parse(Object.entries(localStorage).find(([k])=>/^sb-.+-auth-token$/.test(k))[1]).access_token);
  const headers={Authorization:`Bearer ${token}`,'Content-Type':'application/json'};
  const get=async path=>fetch(base+path,{headers}).then(r=>r.json());
  assert.equal((await get('/api/admin/newsletter/drafts')).drafts.length,2);assert.equal((await get('/api/admin/newsletter/drafts?scope=history')).drafts.length,4);
  const row=(await get('/api/admin/newsletter/drafts?id='+first.id)).draft;
  const update={subject:'Concurrent A',previewText:row.preview_text,body:row.body,campaignType:row.campaign_type,targetAudience:row.target_audience[0],expectedUpdatedDate:row.updated_date};
  const concurrent=await Promise.all(['A','B'].map(s=>fetch(base+'/api/admin/newsletter/drafts/'+first.id,{method:'PATCH',headers,body:JSON.stringify({...update,subject:'Concurrent '+s})})));assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  const duplicateId=require('node:crypto').randomUUID(),create={...update,draftId:duplicateId,subject:'Idempotent database create'};
  const duplicates=await Promise.all([1,2].map(()=>fetch(base+'/api/admin/newsletter/drafts',{method:'POST',headers,body:JSON.stringify(create)})));assert.deepEqual(duplicates.map(r=>r.status).sort(),[200,201]);assert.equal((await state()).rows.length,5);
  for(const historical of ['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002'])assert.equal((await fetch(base+'/api/admin/newsletter/drafts/'+historical,{method:'PATCH',headers,body:JSON.stringify(update)})).status,409);
  assert.equal((await fetch(base+'/api/admin/newsletter/drafts')).status,401);assert.equal((await fetch(base+'/api/admin/newsletter/drafts',{headers:{Authorization:'Bearer invalid'}})).status,401);
  assert.deepEqual(f.state.unexpected,[]);assert.deepEqual(f.state.pageErrors,[]);assert.deepEqual(f.state.reactErrors,[]);assert.deepEqual(service.forbidden,[]);
  console.log('PASS: New -> Write -> Save -> Drafts -> Open -> Edit -> Image -> Save -> Test through real Next handlers and PostgreSQL.');
  console.log('PASS: independent campaigns, exact saved revisions, failed saves, failed provider delivery, concurrent writes, duplicate retries, auth denial and history protection.');
  await context.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
