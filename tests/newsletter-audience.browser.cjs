// Local browser only. All Supabase/API/external traffic is intercepted; no email can be sent.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {fixture,login,base,chromium}=require('./management-portal.browser.cjs');
const output=process.env.NEWSLETTER_OUTPUT;
const selection='segment:11111111-1111-4111-8111-111111111111';
(async()=>{
 console.log('START local audience browser');
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
 try{
  console.log('Browser launched');
  const f=await fixture(browser),{page,context}=f;let failed=false,empty=false,savedFilters,saveRow;const requests=[];
  const rows=Array.from({length:60},(_,n)=>({email:`person${String(n).padStart(3,'0')}@example.test`,name:`Person ${n}`,registeredAt:'2026-12-05T00:00:00Z',newsletterSources:[n%2?'instagram':'manual_import'],audienceSegment:'active_member',newsletterActive:true,suppressed:false,internal:false,eligible:true,hasAppAccount:true,subscriptionStatus:'active',subscriptionTier:'standard',designations:[],commercial:['paying','full_price'],commercialAvailable:true}));
  await context.route('**/api/admin/newsletter/**',async route=>{
   const req=route.request(),url=new URL(req.url()),reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname.endsWith('/summary'))return reply({success:true,summary:{totalAudience:424,draftCount:1,pendingEmailCount:0,sentEmailCount:100,allNewsletterContactsCount:424,leadOnlyCount:358,activeMembersCount:24,unclearAppUsersCount:32}});
   if(url.pathname.endsWith('/audience')){
    if(req.method()==='POST'){savedFilters=req.postDataJSON().filters;return reply({success:true,audience:selection});}
    if(failed)return reply({success:false,error:'Audience information is unavailable.'},503);
    const filters=url.searchParams.has('audience')?savedFilters:JSON.parse(url.searchParams.get('filters')||'{}'),offset=Number(url.searchParams.get('offset')||0);requests.push({filters,offset});
    let selected=empty?[]:rows.filter(r=>(!filters.search||`${r.name} ${r.email}`.toLowerCase().includes(filters.search.toLowerCase()))&&(!filters.source||r.newsletterSources.includes(filters.source)));
    return reply({success:true,directory:{schemaVersion:1,filters,totalActive:424,totalContacts:430,totalEligible:420,filteredCount:selected.length,eligibleCount:selected.length,commercialAvailable:true,sources:['instagram','manual_import'],pageSize:50,offset,rows:selected.slice(offset,offset+50)}});
   }
   if(url.pathname.endsWith('/drafts')&&req.method()==='POST'){
    const p=req.postDataJSON();assert.equal(p.targetAudience,selection);saveRow={id:p.draftId,subject:p.subject.trim(),body:p.body.startsWith('<')?p.body:'<p>'+p.body+'</p>',preview_text:p.previewText.trim(),campaign_type:p.campaignType,target_audience:[p.targetAudience],status:'draft',created_date:new Date().toISOString(),updated_date:new Date().toISOString()};return reply({success:true,draft:saveRow},201);
   }
   if(url.pathname.endsWith('/drafts')&&req.method()==='GET')return reply({success:true,draft:saveRow,drafts:saveRow?[saveRow]:[]});
   if(url.pathname.endsWith('/recipient-preview'))return reply({success:true,targetAudience:selection,recipients:rows.slice(0,6),total:6,excludedCount:0,audienceDigest:'a'.repeat(64),revision:saveRow.updated_date,offset:0,pageSize:500,segmentBreakdown:{active_member:6}});
   if(url.pathname.endsWith('/analytics'))return reply({success:true,campaign:{id:saveRow.id,status:'draft'},legacy:true,analytics:{total:0},recipientAnalytics:[],limitations:'Synthetic fixture'});
   throw new Error('Unexpected newsletter operation: '+req.method()+' '+url.pathname);
  });
  console.log('Fixture ready');await login(page);await page.waitForURL(url=>url.pathname==='/admin/portal');await page.getByRole('heading',{name:'Management portal',exact:true}).waitFor();await page.goto(base+'/admin/newsletter');
  await page.getByText('60 matching contacts',{exact:false}).waitFor();console.log('Directory loaded');assert.equal(await page.getByRole('heading',{name:'Latest leads'}).count(),0);
  await page.getByRole('button',{name:'Next',exact:true}).click();await page.getByText('51–60 of 60',{exact:true}).waitFor();
  await page.getByLabel('Search name or email',{exact:true}).fill('Person 1');
  await page.getByLabel('Acquisition source',{exact:true}).selectOption('instagram');
  await page.getByLabel('Verified commercial status',{exact:true}).selectOption('paying');
  await page.getByLabel('App membership',{exact:true}).selectOption('active_member');
  await page.getByLabel('Newsletter status',{exact:true}).selectOption('eligible');
  await page.getByText('6 matching contacts',{exact:false}).waitFor();assert.equal(requests.at(-1).offset,0);assert.equal(requests.at(-1).filters.commercial,'paying');
  console.log('Combined filters verified');
  if(output){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:output+'/audience-desktop.png',fullPage:true});}
  await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
  if(output)await page.screenshot({path:output+'/audience-mobile.png',fullPage:true});
  console.log('Desktop/mobile verified');await page.getByRole('button',{name:'Create campaign for this audience'}).click();await page.waitForURL('**/admin/newsletter/new?**');
  await page.getByLabel('Saved audience selection',{exact:true}).getByText('commercial: Verified paying',{exact:false}).waitFor();
  const selects=page.getByRole('combobox');assert.ok((await selects.evaluateAll(nodes=>nodes.map(n=>n.value))).includes(selection));
  await page.getByLabel('Campaign subject',{exact:true}).fill('Synthetic selected audience');
  await page.locator('.newsletter-editor').evaluate(el=>{el.innerHTML='<p>Synthetic content; never delivered.</p>';el.dispatchEvent(new InputEvent('input',{bubbles:true}));});
  try {await page.waitForFunction(()=>new URL(location.href).searchParams.has('draft'));} catch(e) {console.error('Synthetic save state:',saveRow,await page.getByLabel('Newsletter draft recovery').innerText());throw e;}
  assert.equal(saveRow.target_audience[0],selection);console.log('Selected campaign autosaved');
  await page.goto(base+'/admin/newsletter/drafts/'+saveRow.id);
  await page.getByLabel('Saved audience selection',{exact:true}).getByText('commercial: Verified paying',{exact:false}).waitFor();assert.ok((await page.getByRole('combobox').evaluateAll(nodes=>nodes.map(n=>n.value))).includes(selection));
  await page.goto(base+'/admin/newsletter');await page.getByText('60 matching contacts',{exact:false}).waitFor();empty=true;
  await page.getByLabel('Search name or email',{exact:true}).fill('Nobody');await page.getByText('No contacts match these filters.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Create campaign for this audience'}).isDisabled(),true);
  failed=true;await page.getByLabel('Search name or email',{exact:true}).fill('Failure');await page.getByRole('alert').filter({hasText:'Counts are unavailable, not zero.'}).waitFor();assert.equal(await page.getByText('0 matching contacts',{exact:true}).count(),0);
  assert.deepEqual(f.state.pageErrors,[]);assert.deepEqual(f.state.reactErrors,[]);assert.deepEqual(f.state.unexpected,[]);
  console.log('PASS audience desktop/mobile, pagination, combined filters, saved campaign/reopen, genuine zero, unavailable and no sends');
  await context.close();
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
