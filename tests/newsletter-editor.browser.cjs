// Local-only. Every newsletter API, Supabase and external service is intercepted.
// Uses the host Playwright module and Chrome via PLAYWRIGHT_MODULE / CHROME_EXECUTABLE.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {fixture,login,base,chromium}=require('./management-portal.browser.cjs');
const output=path.resolve(process.env.NEWSLETTER_OUTPUT||'tmp/newsletter-autosave-review');
fs.mkdirSync(output,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,message){for(let i=0;i<150;i++){if(await fn())return;await sleep(100);}throw new Error(message);}
const exampleHtml='<h2 style="font-size:26px">Research</h2><p><strong>Bold synthetic copy</strong> <em>Italic</em></p><img src="https://example.test/approved.png" alt="Synthetic image"><ul><li>Content block</li></ul><p><a href="https://example.test/video">Video content</a></p>';
async function setup(browser){
 const f=await fixture(browser);
 const draft={id:'synthetic-newsletter',subject:'Server subject',preview_text:'Server preview',body:'<p>Server body</p>',campaign_type:'newsletter',target_audience:['all_newsletter_contacts'],status:'draft',created_date:'2026-11-27T08:00:00.000Z',updated_date:'2026-11-27T08:00:00.000Z',scheduled_date:'2026-12-20T10:00:00.000Z'};
 const service={draft,rows:new Map([[draft.id,draft]]),reads:0,previews:0,analytics:0,summaries:0,writes:[],sends:[],queues:[],events:[],delayRead:0,delaySave:0,offline:false,forbidden:[],answers:[],dialogs:[],clock:Date.now(),loseCreate:false,failReads:false,allowQueue:false,previewEmails:['synthetic@example.test']};
 await f.context.route('**/api/admin/newsletter/**',async route=>{
  const req=route.request(),u=new URL(req.url());const reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(service.offline)return route.abort('internetdisconnected');
  if(u.pathname.endsWith('/send-pending')){service.forbidden.push(u.pathname);return route.abort();}
  if(u.pathname.endsWith('/test-send')){
   const body=req.postDataJSON(),row=service.rows.get(body.draftId);service.events.push('test');
   if(!row||body.expectedUpdatedDate!==row.updated_date)return reply({success:false,error:'Review the changed revision before testing.'},409);
   service.sends.push({body,saved:structuredClone(row)});return reply({success:true,message:'Isolated test accepted'});
  }
  if(u.pathname.endsWith('/queue')){
   if(!service.allowQueue){service.forbidden.push(u.pathname);return route.abort();}
   const body=req.postDataJSON(),row=service.rows.get(body.draftId);service.queues.push(body);
   assert.equal(body.expectedUpdatedDate,row.updated_date);assert.match(body.requestKey,/^[a-f0-9-]{36}$/);assert.equal(body.audienceDigest,service.previewEmails.join('|'));assert.ok('scheduledAt' in body);
   if(!row||row.status!=='draft')return reply({success:false,error:'Campaign or preview changed. Review before queueing.'},409);
   row.status='queued';row.updated_date=new Date(++service.clock).toISOString();return reply({success:true,queuedCount:1});
  }
  if(u.pathname.endsWith('/summary')){service.summaries++;return reply({success:true,summary:{totalLeads:1,draftCount:service.rows.size,pendingEmailCount:0,sentEmailCount:0,latestLeads:[],allNewsletterContactsCount:1,leadOnlyCount:1,activeMembersCount:1,unclearAppUsersCount:0}});}
  if(u.pathname.endsWith('/recipient-preview')){service.previews++;const row=service.rows.get(u.searchParams.get('draftId'));return reply({success:true,targetAudience:row.target_audience[0],recipients:service.previewEmails.map(email=>({email,name:'Synthetic',audienceSegment:'lead_only'})),segmentBreakdown:{lead_only:service.previewEmails.length},total:service.previewEmails.length,audienceDigest:service.previewEmails.join('|')});}
  if(u.pathname.endsWith('/analytics')){service.analytics++;return reply({success:true,campaign:{id:service.draft.id,status:service.draft.status},legacy:true,analytics:service.analyticsPayload||{total:0,sent:0,failed:0,opened:0,clicked:0},recipientAnalytics:[],limitations:'Synthetic historical fixture'});}
  if(req.method()==='GET'){
   service.reads++;if(service.failReads)return route.abort();const row=service.rows.get(u.searchParams.get('id'));const result=row?{success:true,draft:structuredClone(row)}:u.searchParams.has('id')?{success:false,error:'Not found'}:{success:true,drafts:[...service.rows.values()].filter(row=>u.searchParams.get('scope')==='history'||row.status==='draft')};
   if(service.delayRead)await sleep(service.delayRead);return reply(result,row||!u.searchParams.has('id')?200:404);
  }
  if(service.failWrites)return reply({success:false,error:'Synthetic database unavailable'},503);
  const body=req.postDataJSON();service.writes.push({method:req.method(),body});service.events.push('save');
  const id=req.method()==='POST'?body.draftId:u.pathname.split('/').at(-1),existing=service.rows.get(id);
  if(req.method()==='PATCH'&&(!existing||body.expectedUpdatedDate!==existing.updated_date||existing.status!=='draft'))return reply({success:false,error:'The server draft changed elsewhere. Your local work has been preserved.'},409);
  if(req.method()==='POST'&&existing){
   if(existing.subject!==body.subject||existing.body!==body.body||existing.status!=='draft')return reply({success:false,error:'This draft identity already exists with different content.'},409);
   return reply({success:true,draft:existing});
  }
  const row={...(existing||draft),id,subject:body.subject.trim(),preview_text:body.previewText.trim(),body:body.body.startsWith('<')?body.body:'<p>'+body.body+'</p>',campaign_type:body.campaignType,target_audience:[body.targetAudience],updated_date:new Date(++service.clock).toISOString()};
  service.rows.set(id,row);service.draft=row;const snapshot=structuredClone(row);
  if(service.loseCreate&&req.method()==='POST'){service.loseCreate=false;service.failReads=true;return route.abort();}
  if(service.delaySave)await sleep(service.delaySave);return reply({success:true,draft:snapshot});
 });
 f.page.on('dialog',dialog=>{service.dialogs.push(dialog.type());return dialog.accept(service.answers.shift()||'');});
 return {...f,service};
}
async function refresh(page,event){await page.evaluate(event=>{const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k));const channel=new BroadcastChannel(key);channel.postMessage({event,session:event==='SIGNED_OUT'?null:JSON.parse(localStorage.getItem(key))});setTimeout(()=>channel.close(),100);},event);await page.waitForTimeout(350);}
async function fill(page,subject){
 await page.getByLabel('Campaign subject',{exact:true}).fill(subject);
 await page.getByLabel('Preview text',{exact:true}).fill('Synthetic preview');await page.getByLabel(/^Campaign type/).selectOption('promotion');await page.getByLabel(/^Audience/).selectOption('active_members');await page.getByLabel('Test email',{exact:true}).fill('synthetic@example.test');
 await page.locator('.newsletter-editor').evaluate((el,html)=>{el.innerHTML=html;el.dispatchEvent(new InputEvent('input',{bubbles:true}));},exampleHtml);
}
async function saved(page){try{await until(async()=>await page.getByLabel('Newsletter draft recovery').getByRole('status').innerText()==='All changes saved','No confirmed save');}catch(e){console.error('Save diagnostics:',await page.getByLabel('Newsletter draft recovery').innerText(),await page.getByLabel('Campaign subject',{exact:true}).inputValue(),await page.locator('.newsletter-editor').innerHTML(),await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('elite:newsletter:'))));throw e;}}
async function go(f,kind='existing'){await login(f.page);await f.page.waitForURL(url=>url.pathname==='/admin',{waitUntil:'load'});await f.page.getByRole('heading',{name:'Users',exact:true}).waitFor();await f.page.goto(base+(kind==='new'?'/admin/newsletter/new':'/admin/newsletter/drafts/synthetic-newsletter'));await f.page.getByLabel('Campaign subject',{exact:true}).waitFor();}
function clean(f){assert.deepEqual(f.state.unexpected,[]);assert.deepEqual(f.state.pageErrors,[]);assert.deepEqual(f.state.reactErrors,[]);assert.deepEqual(f.service.forbidden,[]);}
async function newCampaign(page){
 const previous=new URL(page.url()).searchParams.get('composition');
 await page.getByRole('link',{name:'New campaign',exact:true}).click();
 await page.waitForURL(url=>url.pathname==='/admin/newsletter/new'&&url.searchParams.get('composition')!==previous);
 await page.waitForFunction(()=>document.querySelector('main[data-composition-id]')?.getAttribute('data-composition-id')===new URL(location.href).searchParams.get('composition'));
 await page.getByLabel('Campaign subject',{exact:true}).waitFor();
}
module.exports={setup,refresh,fill,newCampaign};
if(require.main===module)(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE}),results=[];
 try{
  if(process.argv.includes('--auth-debug')) {
   const f=await setup(browser);await login(f.page,'/admin/newsletter');await sleep(3000);console.log({url:f.page.url(),body:await f.page.locator('body').innerText(),calls:f.state.calls,errors:f.state.pageErrors,react:f.state.reactErrors});await f.context.close();return;
  }
  if(process.argv.includes('--mobile')) {
   const f=await setup(browser);await go(f);await f.page.setViewportSize({width:390,height:1000});await sleep(500);
   await f.page.screenshot({path:path.join(output,'mobile-debug.png'),fullPage:true});
   console.log(await f.page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).map(el=>({tag:el.tagName,cls:el.className,width:el.getBoundingClientRect().width,right:el.getBoundingClientRect().right,text:el.textContent?.slice(0,65)})).slice(0,30)));await f.context.close();return;
  }
  for(const kind of ['new','existing']){
   console.log('Scenario:',kind);const f=await setup(browser),{page,context,service}=f;await go(f,kind);await page.getByRole('button',{name:'Insert image',exact:true}).click();await page.getByText('Choose an insertion point or select text in the email body, then try again.',{exact:true}).waitFor();assert.equal(service.dialogs.length,0);await fill(page,`AUTOSAVE ${kind}`);await saved(page);
   assert.equal(service.writes[0].method,kind==='new'?'POST':'PATCH');assert.equal(service.draft.subject,`AUTOSAVE ${kind}`);const id=service.draft.id;
   if(kind==='new'){assert.match(id,/^[0-9a-f-]{36}$/);assert.equal(service.rows.size,2);assert.ok((await page.getByRole('heading',{level:1}).innerText()).includes('Edit Campaign'));}
   const baseline={previews:service.previews,summaries:service.summaries,reads:service.reads,writes:service.writes.length};
   await page.locator('.newsletter-editor').evaluate(el=>{window.__editorNode=el;el.focus();const text=el.querySelector('p strong').firstChild;const r=document.createRange();r.setStart(text,3);r.collapse(true);getSelection().removeAllRanges();getSelection().addRange(r);window.scrollTo(0,450);window.__cursor=text;window.__scroll=scrollY;window.__mutations=0;new MutationObserver(list=>window.__mutations+=list.length).observe(el,{childList:true,subtree:true,characterData:true});});
   const other=await context.newPage();await other.goto(base+'/privacy');
   for(let i=0;i<4;i++){await other.bringToFront();await page.bringToFront();await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await refresh(page,i%2?'TOKEN_REFRESHED':'SIGNED_IN');}
   assert.ok(await page.evaluate(()=>document.querySelector('.newsletter-editor')===window.__editorNode&&getSelection().anchorNode===window.__cursor&&getSelection().anchorOffset===3&&scrollY===window.__scroll&&window.__mutations===0),'Editor node, cursor, scroll and DOM must survive auth/focus');
   assert.deepEqual({previews:service.previews,summaries:service.summaries,reads:service.reads,writes:service.writes.length},baseline);await other.close();
   f.state.roleFails=true;await refresh(page,'TOKEN_REFRESHED');assert.ok(await page.evaluate(()=>document.querySelector('.newsletter-editor')===window.__editorNode));f.state.roleFails=false;await refresh(page,'SIGNED_IN');
   await page.getByLabel('Campaign subject',{exact:true}).fill(`  MANUAL ${kind}  `);await page.getByRole('button',{name:kind==='new'?'Save draft':'Save changes',exact:true}).click();await saved(page);assert.equal(service.draft.id,id);assert.equal(service.draft.subject,`MANUAL ${kind}`);assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),`  MANUAL ${kind}  `);
   // Freeze timers: a successful hidden-tab write cannot be the one-second debounce.
   await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+10000));
   const hiddenCount=service.writes.length;await page.getByLabel('Campaign subject',{exact:true}).fill(`HIDDEN ${kind}`);
   await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));delete document.visibilityState;});
   await until(()=>service.writes.length>hiddenCount,'Hidden-tab save did not start while debounce timers were paused');await page.clock.resume();await saved(page);
   // Exact insertion point between existing paragraphs, consecutive prompts, undo.
   await page.locator('.newsletter-editor').evaluate(el=>{el.innerHTML='<p>First paragraph</p><p>Last paragraph</p>';el.dispatchEvent(new InputEvent('input',{bubbles:true}));el.focus();const r=document.createRange();r.selectNodeContents(el.firstChild);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);});
   for(let i=1;i<=2;i++){service.answers.push(`https://example.test/image-${i}.png`,`Image ${i}`);await page.getByRole('button',{name:'Insert image',exact:true}).click();}
   assert.equal(await page.locator('.newsletter-editor img').count(),2);
   assert.ok(await page.locator('.newsletter-editor').evaluate(el=>{const imgs=el.querySelectorAll('img');return Boolean(el.querySelector('p').compareDocumentPosition(imgs[0])&Node.DOCUMENT_POSITION_FOLLOWING)&&Boolean(imgs[1].compareDocumentPosition(el.lastChild)&Node.DOCUMENT_POSITION_FOLLOWING)&&el.textContent.includes('First paragraph')&&el.textContent.includes('Last paragraph');}));
   await page.locator('.newsletter-editor').press('Meta+z');assert.equal(await page.locator('.newsletter-editor img').count(),1);await page.locator('.newsletter-editor').press('Meta+Shift+z');assert.equal(await page.locator('.newsletter-editor img').count(),2);
   await page.locator('.newsletter-editor').evaluate(el=>{el.focus();const r=document.createRange();r.setStart(el.firstChild.firstChild,0);r.setEnd(el.firstChild.firstChild,5);getSelection().removeAllRanges();getSelection().addRange(r);});
   await page.getByRole('button',{name:'Bold',exact:true}).click();service.answers.push('https://example.test/link');await page.getByRole('button',{name:'Link',exact:true}).click();assert.equal(await page.locator('.newsletter-editor a').innerText(),'First');
   await page.getByRole('button',{name:'Large',exact:true}).click();assert.ok(await page.locator('.newsletter-editor span').count());
   await page.locator('.newsletter-editor').evaluate(el=>{el.focus();const r=document.createRange();r.selectNodeContents(el);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);const d=new DataTransfer();d.setData('text/html','<img src="https://example.test/pasted.png" alt="Pasted" onerror="bad()"><script>bad()</script>');el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d}));});
   assert.equal(await page.locator('.newsletter-editor img').count(),3);assert.equal(await page.locator('.newsletter-editor [onerror], .newsletter-editor script').count(),0);
   assert.match(await page.locator('.newsletter-editor img').last().getAttribute('style'),/width:\s*100%/);assert.equal(await page.locator('.newsletter-editor img').last().getAttribute('width'),'100%');
   await page.locator('.newsletter-editor').evaluate(el=>{const d=new DataTransfer();d.items.add(new File(['synthetic'],'clipboard.png',{type:'image/png'}));el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d}));});
   await page.getByText('Clipboard image files need a hosted URL. Use Insert image with an http:// or https:// image URL.',{exact:true}).waitFor();assert.equal(await page.locator('.newsletter-editor img').count(),3);
   service.answers.push('https://example.test/video','https://example.test/thumb.png','Video');await page.getByRole('button',{name:'Insert video link',exact:true}).click();assert.equal(await page.locator('.newsletter-editor img').count(),4);
   await saved(page);
   await page.getByLabel('Campaign subject',{exact:true}).fill(`TEST revision ${kind}`);await page.getByRole('button',{name:'Send test',exact:true}).click();await until(()=>service.sends.length===1,'Test not accepted');assert.equal(service.sends[0].saved.subject,`TEST revision ${kind}`);assert.equal(service.sends[0].body.expectedUpdatedDate,service.sends[0].saved.updated_date);assert.equal(service.events.at(-2),'save');
   service.offline=true;await context.setOffline(true);await page.getByLabel('Campaign subject',{exact:true}).fill(`OFFLINE ${kind}`);await sleep(350);assert.match(await page.getByLabel('Newsletter draft recovery').innerText(),/Unsaved changes/);
   await page.getByRole('button',{name:'Send test',exact:true}).click();await page.getByText(/Test not sent:/).waitFor();assert.equal(service.sends.length,1);assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),`OFFLINE ${kind}`);
   service.offline=false;await context.setOffline(false);await page.evaluate(()=>window.dispatchEvent(new Event('online')));await saved(page);assert.equal(service.draft.subject,`OFFLINE ${kind}`);
   service.delaySave=1200;const count=service.writes.length;await page.getByLabel('Campaign subject',{exact:true}).fill(`IN FLIGHT ${kind}`);await until(()=>service.writes.length>count,'Autosave did not begin');await page.getByLabel('Campaign subject',{exact:true}).fill(`NEWER ${kind}`);await saved(page);assert.equal(service.draft.subject,`NEWER ${kind}`);service.delaySave=0;
   await page.reload();await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),`NEWER ${kind}`);assert.equal(service.draft.id,id);
   const refreshes=f.state.calls.filter(c=>c.path==='/auth/v1/token'&&c.query.includes('refresh_token')).length;
   await page.evaluate(()=>{const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k));const session=JSON.parse(localStorage.getItem(key));session.expires_at=Math.floor(Date.now()/1000)-5;localStorage.setItem(key,JSON.stringify(session));});
   await page.reload();await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),`NEWER ${kind}`);assert.ok(f.state.calls.filter(c=>c.path==='/auth/v1/token'&&c.query.includes('refresh_token')).length>refreshes);
   for(const width of [1440,390]){await page.setViewportSize({width,height:1000});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Overflow ${width}`);await page.screenshot({path:path.join(output,`${kind}-${width}.png`),fullPage:true});}
   clean(f);results.push({scenario:kind,autosave:true,manual:true,stableIdentity:true,tabCycles:4,noRemount:true,cursor:true,scroll:true,images:true,paste:true,formatting:true,undo:true,testPersisted:true,offlineReconnect:true,inFlightEdits:true});await context.close();
  }
  {
   console.log('Scenario: complete creation workflow');const f=await setup(browser),{page,service,context}=f;
   for(const status of ['sent','queued'])service.rows.set(status,{...structuredClone(service.draft),id:status,subject:`Historical ${status}`,status});
   const historyBefore=JSON.stringify([service.rows.get('sent'),service.rows.get('queued')]);
   await go(f,'new');assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'');assert.equal(await page.locator('.newsletter-editor').innerHTML(),'');
   assert.equal(await page.getByText(/Recovery options/).count(),0);
   await fill(page,'Workflow first');await page.getByRole('button',{name:'Save draft',exact:true}).click();await saved(page);const first=service.draft.id;
   await page.getByRole('link',{name:'Drafts',exact:true}).click();await page.getByText('Workflow first',{exact:true}).waitFor();assert.equal(await page.getByText('Historical sent',{exact:true}).count(),0);assert.equal(await page.getByText('Historical queued',{exact:true}).count(),0);
   // Plant a newer unsaved browser branch. Open Draft must still load this exact DB row.
   await page.evaluate(id=>{const records=Object.entries(localStorage).filter(([key])=>key.startsWith('elite:newsletter:v1:')).map(([,raw])=>JSON.parse(raw));const r=records.find(r=>r.draftKey===id);r.branch='stale-browser-copy';r.fields={...r.fields,subject:'Wrong recovery content',body:'<p>Wrong browser body</p>'};r.updated='2099-01-01T00:00:00Z';localStorage.setItem(`elite:newsletter:v1:${encodeURIComponent(r.owner)}:${encodeURIComponent(id)}:${r.branch}`,JSON.stringify(r));},first);
   const preserved=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.includes('stale-browser-copy')));
   await page.locator(`a[href="/admin/newsletter/drafts/${first}"]`).click();await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'Workflow first');assert.ok((await page.locator('.newsletter-editor').innerHTML()).includes('Bold synthetic copy'));
   await page.getByLabel('Campaign subject',{exact:true}).fill('Workflow edited');
   await page.locator('.newsletter-editor').evaluate(el=>{el.innerHTML='<p>Before</p><p>After</p>';el.dispatchEvent(new InputEvent('input',{bubbles:true}));el.focus();const range=document.createRange();range.setStart(el,1);range.collapse(true);getSelection().removeAllRanges();getSelection().addRange(range);});
   service.answers.push('https://example.test/workflow.png','Workflow image');await page.getByRole('button',{name:'Insert image',exact:true}).click();
   assert.ok(await page.locator('.newsletter-editor').evaluate(el=>{const image=el.querySelector('img');return Boolean(el.firstChild.compareDocumentPosition(image)&Node.DOCUMENT_POSITION_FOLLOWING)&&Boolean(image.compareDocumentPosition(el.lastChild)&Node.DOCUMENT_POSITION_FOLLOWING);}));
   await page.getByRole('button',{name:'Save changes',exact:true}).click();await saved(page);assert.equal(service.draft.id,first);assert.ok(service.rows.get(first).body.includes('workflow.png'));
   await page.getByLabel('Test email',{exact:true}).fill('synthetic@example.test');await page.getByLabel('Campaign subject',{exact:true}).fill('Workflow tested');await page.getByRole('button',{name:'Send test',exact:true}).click();await until(()=>service.sends.length===1,'Workflow test not accepted');assert.equal(service.sends[0].saved.subject,'Workflow tested');assert.equal(service.rows.get(first).status,'draft');
   await page.goto(base+'/admin/newsletter/drafts');await page.getByText('Workflow tested',{exact:true}).waitFor();await newCampaign(page);await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'');assert.equal(await page.locator('.newsletter-editor').innerHTML(),'');
   await fill(page,'Independent second');await saved(page);const second=service.draft.id;assert.notEqual(second,first);assert.equal(service.rows.get(first).subject,'Workflow tested');
   // Repeated explicit actions on the same route must never reuse its React/editor identity.
   await newCampaign(page);await page.getByLabel('Campaign subject',{exact:true}).waitFor();const newUrl=page.url();await page.getByLabel('Campaign subject',{exact:true}).fill('Unsaved subject only');
   await newCampaign(page);await until(()=>page.url()!==newUrl,'New action reused route identity');await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'');assert.equal(await page.locator('.newsletter-editor').innerHTML(),'');
   service.failWrites=true;await fill(page,'Save failure remains editable');await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Save failed - retry',{exact:true}).waitFor();assert.equal(await page.getByText('All changes saved',{exact:true}).count(),0);
   await page.getByRole('button',{name:'Send test',exact:true}).click();await page.getByText(/Test not sent:/).waitFor();assert.equal(service.sends.length,1);assert.equal(service.rows.size,5);service.failWrites=false;
   await page.getByRole('button',{name:'Save draft',exact:true}).click();await saved(page);assert.equal(service.rows.size,6);
   assert.equal(JSON.stringify([service.rows.get('sent'),service.rows.get('queued')]),historyBefore);
   assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.includes('stale-browser-copy'))),preserved);
   await page.goto(base+'/admin/newsletter/analytics');await page.locator('option[value="sent"]').waitFor({state:"attached"});assert.match(await page.locator('option[value="sent"]').innerText(),/Historical sent/);assert.match(await page.locator('option[value="queued"]').innerText(),/Historical queued/);
   await page.goto(base+'/admin/newsletter/drafts/sent');await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.locator('.newsletter-editor').getAttribute('contenteditable'),'false');
   await page.goto(base+'/admin/newsletter');await newCampaign(page);await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'');assert.equal(await page.locator('.newsletter-editor').innerHTML(),'');
   clean(f);results.push({scenario:'complete New -> Write -> Save -> Drafts -> Open exact DB -> Edit -> Image -> Save -> Test',independentCampaigns:true,filteredDrafts:true,historyPreserved:true,saveFailure:true,recoveryPreserved:true});await context.close();
  }
  {
   console.log('Scenario: ambiguous create');const f=await setup(browser),{page,service,context}=f;service.loseCreate=true;await go(f,'new');await fill(page,'Lost create response');await page.getByText('Save failed - retry',{exact:true}).waitFor();assert.equal(service.rows.size,2);const id=service.draft.id;
   await page.reload();await page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'');assert.equal(await page.locator('.newsletter-editor').innerHTML(),'');service.failReads=false;await page.getByText(/Recovery options/).click();await page.getByRole('button',{name:'Restore this copy',exact:true}).first().click();await page.getByRole('button',{name:'Save draft',exact:true}).click();await saved(page);assert.equal(service.rows.size,2);assert.equal(service.draft.id,id);
   await newCampaign(page);assert.equal(await page.getByLabel('Campaign subject',{exact:true}).inputValue(),'');await fill(page,'Separate new campaign');await saved(page);assert.notEqual(service.draft.id,id);assert.equal(service.rows.size,3);
   await page.goto(base+'/admin/newsletter/drafts');await page.getByText('Separate new campaign',{exact:true}).waitFor();clean(f);results.push({scenario:'ambiguous create, reload, separate new composition and draft list',passed:true});await context.close();
  }
  {
   console.log('Scenario: concurrent editors');const f=await setup(browser),{page,context,service}=f;await go(f);const tab=await context.newPage();tab.on('dialog',d=>d.accept());await tab.goto(base+'/admin/newsletter/drafts/synthetic-newsletter');await tab.getByLabel('Campaign subject',{exact:true}).waitFor();
   await page.getByLabel('Campaign subject',{exact:true}).fill('Tab A saved');await tab.getByLabel('Campaign subject',{exact:true}).fill('Tab B preserved');await page.getByRole('button',{name:'Save changes',exact:true}).click();await saved(page);await tab.getByText('Conflict - review required',{exact:true}).waitFor();assert.equal(service.draft.subject,'Tab A saved');assert.equal(await tab.getByLabel('Campaign subject',{exact:true}).inputValue(),'Tab B preserved');
   await tab.getByText(/Recovery options/).click();await tab.getByRole('button',{name:'Review latest server copy',exact:true}).click();await tab.getByRole('button',{name:'Keep my version and resume saving',exact:true}).click();await saved(tab);assert.equal(service.draft.subject,'Tab B preserved');
   await page.getByLabel('Campaign subject',{exact:true}).fill('A independent recovery');await sleep(250);await tab.reload();await tab.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await tab.getByLabel('Campaign subject',{exact:true}).inputValue(),'Tab B preserved');clean(f);results.push({scenario:'concurrent editors and explicit resolution',passed:true});await context.close();
  }
  {
   console.log('Scenario: queue');const f=await setup(browser),{page,service,context}=f;await page.clock.install();await go(f);const queue=page.getByRole('button',{name:'Send Campaign',exact:true});await until(async()=>await queue.isEnabled(),'Initial preview missing');await page.clock.fastForward(16*60*1000);await page.getByText('Recipient preview expired. Refresh recipients before queueing.',{exact:true}).waitFor();assert.equal(await queue.isEnabled(),false);await page.getByRole('button',{name:'Refresh recipients',exact:true}).click();await until(async()=>await queue.isEnabled(),'Preview refresh after expiry');
   await page.getByLabel('Campaign subject',{exact:true}).fill('Not yet saved');assert.equal(await queue.isEnabled(),false);await saved(page);await until(async()=>await queue.isEnabled(),'Saved queue not enabled');
   service.draft.updated_date=new Date(++service.clock).toISOString();service.allowQueue=true;await queue.click();await page.getByText('The saved campaign changed. Review the latest server copy before queueing.',{exact:true}).waitFor();assert.equal(service.draft.status,'draft');assert.equal(service.queues.length,0);
   await page.reload();await until(async()=>await queue.isEnabled(),'Queue after reload');service.previewEmails.push('new@example.test');await queue.click();await page.getByText('Recipients changed. Refresh recipients and review them before queueing.',{exact:true}).waitFor();assert.equal(service.queues.length,0);assert.equal(await queue.isEnabled(),false);await page.getByRole('button',{name:'Refresh recipients',exact:true}).click();await until(async()=>await queue.isEnabled(),'Refreshed preview');await queue.click();await until(()=>service.draft.status==='queued','Mock queue');assert.equal(await page.locator('.newsletter-editor').getAttribute('contenteditable'),'false');
   const count=service.writes.length;await page.getByLabel('Test email',{exact:true}).fill('synthetic@example.test');await page.getByRole('button',{name:'Send test',exact:true}).click();await until(()=>service.sends.length===1,'Locked campaign test');assert.equal(service.writes.length,count);clean(f);results.push({scenario:'stale queue protection and locked test',passed:true});await context.close();
  }
  for(const status of ['queued','sent']){
   const f=await setup(browser);f.service.draft.status=status;f.service.draft.scheduled_date=null;if(status==='queued')f.service.analyticsPayload={pending:1,processing:0,sent:0,failed:0,opened:0,clicked:0,appStoreClicks:0,playStoreClicks:0,unsubscribed:0,total:1};await go(f);assert.equal(await f.page.getByText(/Queue preparation is incomplete/).count(),0);assert.equal(await f.page.getByRole('button',{name:'Send next 10 pending',exact:true}).count(),0);assert.equal(await f.page.locator('.newsletter-editor').getAttribute('contenteditable'),'false');assert.equal(await f.page.getByRole('button',{name:'Changes locked',exact:true}).isEnabled(),false);await sleep(1100);assert.equal(f.service.writes.length,0);clean(f);await f.context.close();
  }
  for(const loss of ['signout','revocation']){
   console.log('Scenario:',loss);const f=await setup(browser);await go(f,'new');await fill(f.page,'Administrator scoped recovery');await saved(f.page);
   if(loss==='signout'){await f.page.getByRole('button',{name:'Sign out',exact:true}).click();await f.page.waitForURL(base+'/login');await login(f.page,'','second@example.test');await f.page.waitForURL(url=>url.pathname==='/admin',{waitUntil:'load'});await f.page.getByRole('heading',{name:'Users',exact:true}).waitFor();await f.page.goto(base+'/admin/newsletter/new');await f.page.getByLabel('Campaign subject',{exact:true}).waitFor();assert.equal(await f.page.getByLabel('Campaign subject',{exact:true}).inputValue(),'');}
   else {f.state.role='member';await refresh(f.page,'SIGNED_IN');await f.page.waitForURL(base+'/account');assert.equal(await f.page.locator('.newsletter-editor').count(),0);}
   assert.equal(f.service.queues.length,0);assert.equal(f.service.sends.length,0);results.push({scenario:loss,passed:true});await f.context.close();
  }
  {
   console.log('Scenario: quota');const f=await setup(browser);await go(f,'new');await f.page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.startsWith('elite:newsletter:v1:'))throw new DOMException('Full','QuotaExceededError');return original.call(this,key,value);};});await fill(f.page,'Storage-full recovery');await f.page.getByText(/Browser recovery could not be updated/).waitFor();await saved(f.page);assert.equal(f.service.rows.size,2);assert.equal(f.service.draft.subject,'Storage-full recovery');
   await f.page.getByText(/Recovery options/).click();const download=f.page.waitForEvent('download');await f.page.getByRole('button',{name:'Download recovery copy',exact:true}).click();const file=await(await download).path();assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).fields.subject,'Storage-full recovery');clean(f);results.push({scenario:'quota and export',passed:true});await f.context.close();
  }
  fs.writeFileSync(path.join(output,'browser-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
