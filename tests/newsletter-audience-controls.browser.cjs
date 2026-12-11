// Local production build + real disposable PostgreSQL directory/save RPCs.
// Authentication and campaign draft persistence use synthetic fixtures. No delivery.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {fixture,login,base,chromium} = require('./management-portal.browser.cjs');
const output = process.env.NEWSLETTER_OUTPUT;
const contacts = JSON.parse(fs.readFileSync(output+'/contacts.json','utf8'));
const expected = (filters={},sort='date_newest') => {
 const rows=contacts.filter(r=>(!filters.search||`${r.name||''} ${r.email}`.toLowerCase().includes(filters.search.toLowerCase()))&&(!filters.source||r.newsletterSources.includes(filters.source))&&(!filters.membership||r.audienceSegment===filters.membership||r.designations.includes(filters.membership))&&(!filters.commercial||r.commercial.includes(filters.commercial))&&(!filters.status||r.eligible)&&(!filters.registeredFrom||(r.registeredAt&&Date.parse(r.registeredAt)>=Date.parse(filters.registeredFrom+'T00:00:00+04:00')&&Date.parse(r.registeredAt)<Date.parse(filters.registeredThrough+'T00:00:00+04:00')+86400000)));
 return rows.sort((a,b)=>{
  const av=sort.startsWith('date')?(a.registeredAt?Date.parse(a.registeredAt):null):(a.name||'').trim().toLowerCase()||null;
  const bv=sort.startsWith('date')?(b.registeredAt?Date.parse(b.registeredAt):null):(b.name||'').trim().toLowerCase()||null;
  const order=av===null||bv===null?Number(av===null)-Number(bv===null):((av>bv)-(av<bv))*(sort==='date_newest'||sort==='name_desc'?-1:1);
  return order||((a.email>b.email)-(a.email<b.email));
 });
};
(async()=>{
 console.log('START local browser acceptance');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE,args:['--disable-gpu'],timeout:120000});
 console.log('Browser launched');
 try{
  const f=await fixture(browser),{page,context}=f;
  console.log('Fixture ready');
  await page.clock.setFixedTime(new Date('2026-12-11T08:00:00Z'));
  await context.route('**/api/marketing/status',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({consent:'declined',withdrawalPending:false})}));
  let selection,savedFilters,draft,failed=false;
  const requests=[],forbidden=[];
  await context.route('**/api/admin/newsletter/**',async route=>{
   const req=route.request(),url=new URL(req.url());
   const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(url.pathname.endsWith('/summary'))return reply({success:true,summary:{totalAudience:contacts.filter(r=>r.newsletterActive&&!r.internal).length,draftCount:0,pendingEmailCount:0,sentEmailCount:0}});
   if(url.pathname.endsWith('/audience')){
    requests.push({method:req.method(),filters:url.searchParams.has('filters')?JSON.parse(url.searchParams.get('filters')):null,sort:url.searchParams.get('sort'),offset:Number(url.searchParams.get('offset')||0)});
    if(failed)return reply({success:false,error:'Audience information is unavailable.'},503);
    if(req.method()==='POST')savedFilters=req.postDataJSON().filters;
    return route.continue(); // Real Next auth/validation and PostgreSQL.
   }
   if(url.pathname.endsWith('/drafts')&&req.method()==='POST'){
    const p=req.postDataJSON();assert.equal(p.targetAudience,selection);
    draft={id:p.draftId,subject:p.subject.trim(),body:p.body,preview_text:p.previewText,campaign_type:p.campaignType,target_audience:[p.targetAudience],status:'draft',created_date:'2026-12-11T08:00:00Z',updated_date:'2026-12-11T08:00:00Z'};
    return reply({success:true,draft},201);
   }
   if(url.pathname.endsWith('/drafts')&&req.method()==='GET')return reply({success:true,draft,drafts:draft?[draft]:[]});
   if(url.pathname.endsWith('/recipient-preview'))return reply({success:true,targetAudience:selection,recipients:expected(savedFilters).filter(r=>r.eligible),total:expected(savedFilters).filter(r=>r.eligible).length,excludedCount:0,audienceDigest:'a'.repeat(64),revision:draft.updated_date,offset:0,pageSize:500,segmentBreakdown:{}});
   if(url.pathname.endsWith('/analytics'))return reply({success:true,campaign:{id:draft.id,status:'draft'},legacy:true,analytics:{total:0},recipientAnalytics:[],limitations:'Synthetic fixture'});
   forbidden.push(req.method()+' '+url.pathname);return route.abort();
  });
  const response=()=>page.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/newsletter/audience'&&r.request().method()==='GET');
  async function change(action){
   const pending=response();await action();const res=await pending;assert.equal(res.status(),200);const directory=(await res.json()).directory;
   await page.waitForFunction(emails=>JSON.stringify([...document.querySelectorAll('tbody tr')].map(tr=>tr.querySelector('td p:last-child').textContent))===JSON.stringify(emails),directory.rows.map(r=>r.email));
   return directory;
  }
  async function verify(directory,filters={},sort='date_newest'){
   const all=expected(filters,sort);
   assert.equal(directory.filteredCount,all.length);assert.equal(directory.eligibleCount,all.filter(r=>r.eligible).length);
   assert.deepEqual(await page.locator('tbody tr td:first-child p:last-child').allTextContents(),all.slice(directory.offset,directory.offset+50).map(r=>r.email));
   await page.getByText(`${all.length} matching contacts`,{exact:false}).first().waitFor();
   return all;
  }
  console.log('Logging in to synthetic session');
  await login(page);await page.waitForURL(url=>url.pathname==='/admin/portal');
  let directory=await change(()=>page.goto(base+'/admin/newsletter'));
  assert.equal(await page.getByLabel('Sort by',{exact:true}).inputValue(),'date_newest');
  assert.equal(await page.getByLabel('Registration date',{exact:true}).inputValue(),'all_time');
  await page.getByRole('button',{name:'Clear filters',exact:true}).click();
  await verify(directory);
  for(const sort of ['date_newest','date_oldest','name_asc','name_desc']){
   if(sort!=='date_newest')directory=await change(()=>page.getByLabel('Sort by',{exact:true}).selectOption(sort));
   assert.equal(directory.offset,0);const all=await verify(directory,{},sort);let found=directory.rows.map(r=>r.email);
   while(directory.offset+50<all.length){directory=await change(()=>page.getByRole('button',{name:'Next',exact:true}).click());await verify(directory,{},sort);found.push(...directory.rows.map(r=>r.email));}
   assert.deepEqual(found,all.map(r=>r.email));assert.equal(new Set(found).size,contacts.length);
   console.log('PASS browser '+sort+' across all three pages');
  }
  directory=await change(()=>page.getByRole('button',{name:'Clear filters',exact:true}).click());
  for(const [preset,from,to] of [['today','2026-12-11','2026-12-11'],['yesterday','2026-12-10','2026-12-10'],['last_7_days','2026-12-05','2026-12-11'],['last_30_days','2026-11-12','2026-12-11'],['all_time',null,null]]){
   const filters=from?{registeredFrom:from,registeredThrough:to}:{};
   directory=await change(()=>page.getByLabel('Registration date',{exact:true}).selectOption(preset));
   assert.equal(directory.offset,0);await verify(directory,filters);
   console.log('PASS browser '+preset+' counts and actual database membership');
  }
  directory=await change(()=>page.getByRole('button',{name:'Next',exact:true}).click());
  await page.getByLabel('Registration date',{exact:true}).selectOption('custom');
  await page.getByText('Choose both a start date and an end date.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Create campaign for this audience'}).isDisabled(),true);
  const beforePartial=requests.length;
  await page.getByLabel('Start date',{exact:true}).fill('2026-11-12');
  await page.waitForTimeout(350);assert.equal(requests.length,beforePartial,'Partial custom range must not query a broader audience');
  directory=await change(()=>page.getByLabel('End date',{exact:true}).fill('2026-12-11'));
  const custom={registeredFrom:'2026-11-12',registeredThrough:'2026-12-11'};
  assert.equal(directory.offset,0);await verify(directory,custom);
  directory=await change(()=>page.getByRole('button',{name:'Next',exact:true}).click());await verify(directory,custom);
  await page.getByLabel('Start date',{exact:true}).fill('2026-12-12');
  await page.getByText('End date must be on or after start date.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Create campaign for this audience'}).isDisabled(),true);
  directory=await change(()=>page.getByLabel('Start date',{exact:true}).fill('2026-11-12'));assert.equal(directory.offset,0);
  const combined={...custom};
  for(const [label,key,value] of [['Search name or email','search','Person'],['Acquisition source','source','instagram'],['App membership','membership','active_member'],['Verified commercial status','commercial','paying'],['Newsletter status','status','eligible']]){
   combined[key]=value;
   directory=await change(()=>key==='search'?page.getByLabel(label,{exact:true}).fill(value):page.getByLabel(label,{exact:true}).selectOption(value));
   assert.equal(directory.offset,0);await verify(directory,combined);
  }
  directory=await change(()=>page.getByLabel('Sort by',{exact:true}).selectOption('name_asc'));await verify(directory,combined,'name_asc');
  // Smaller synthetic selection makes the complete control layout clear in captures.
  combined.search='Person 12';directory=await change(()=>page.getByLabel('Search name or email',{exact:true}).fill(combined.search));await verify(directory,combined,'name_asc');
  for(const width of [1440,768,390,320]){
   await page.setViewportSize({width,height:1100});await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No document overflow at '+width);
   for(const label of ['Sort by','Registration date','Start date','End date'])assert.ok(await page.getByLabel(label,{exact:true}).isVisible());
   await page.getByRole('table').scrollIntoViewIfNeeded();
   await page.screenshot({path:`${output}/audience-${width}.png`,fullPage:true,animations:'disabled'});
   if(width<=390){
    await page.getByRole('heading',{name:'Audience Management',exact:true}).evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.screenshot({path:`${output}/audience-controls-${width}.png`,animations:'disabled'});
    await page.getByRole('table').evaluate(el=>el.scrollIntoView({block:'start'}));
    const scroll=page.getByRole('table').locator('..');
    assert.ok(await scroll.evaluate(el=>el.scrollWidth>el.clientWidth));
    await page.screenshot({path:`${output}/audience-table-${width}.png`,animations:'disabled'});
    await scroll.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
    assert.ok(await scroll.evaluate(el=>el.scrollLeft>0));
    await scroll.evaluate(el=>{el.scrollLeft=0;});
   }
  }
  await page.getByLabel('Sort by',{exact:true}).focus();await page.keyboard.press('Tab');
  assert.equal(await page.getByLabel('Registration date',{exact:true}).evaluate(el=>el===document.activeElement),true);
  console.log('PASS custom ranges, combined filters, counts, resets, keyboard and desktop/mobile layout');
  const savedResponse=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/admin/newsletter/audience'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Create campaign for this audience'}).click();selection=(await(await savedResponse).json()).audience;
  assert.deepEqual(savedFilters,combined);assert.ok(!('sort'in savedFilters));
  await page.waitForURL('**/admin/newsletter/new?**');
  await page.getByLabel('Saved audience selection',{exact:true}).getByText('Registration: 2026-11-12 to 2026-12-11, inclusive (Asia/Dubai).',{exact:true}).waitFor();
  await page.getByLabel('Campaign subject',{exact:true}).fill('Synthetic date-filtered audience');
  await page.locator('.newsletter-editor').evaluate(el=>{el.innerHTML='<p>Synthetic content; never delivered.</p>';el.dispatchEvent(new InputEvent('input',{bubbles:true}));});
  await page.waitForFunction(()=>new URL(location.href).searchParams.has('draft'));assert.equal(draft.target_audience[0],selection);
  await page.goto(base+'/admin/newsletter/drafts/'+draft.id);
  await page.getByLabel('Saved audience selection',{exact:true}).getByText('Registration: 2026-11-12 to 2026-12-11, inclusive (Asia/Dubai).',{exact:true}).waitFor();
  console.log('PASS real saved date selection handed to campaign composer, autosaved and reopened');
  directory=await change(()=>page.goto(base+'/admin/newsletter'));
  directory=await change(()=>page.getByLabel('Search name or email',{exact:true}).fill('missing@example.test'));
  await page.getByText('Name not recorded',{exact:true}).waitFor();await page.getByText('Date not recorded',{exact:true}).waitFor();
  directory=await change(()=>page.getByLabel('Registration date',{exact:true}).selectOption('today'));
  assert.equal(directory.filteredCount,0);await page.getByText('No contacts match these filters.',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Create campaign for this audience'}).isDisabled(),true);
  failed=true;await page.getByLabel('Search name or email',{exact:true}).fill('Failure');
  await page.getByRole('alert').filter({hasText:'Counts are unavailable, not zero.'}).waitFor();
  assert.equal(await page.getByText('0 matching contacts',{exact:true}).count(),0);
  assert.deepEqual(forbidden,[]);assert.deepEqual(f.state.pageErrors,[]);assert.deepEqual(f.state.reactErrors,[]);assert.deepEqual(f.state.unexpected,[]);
  fs.writeFileSync(output+'/browser-results.json',JSON.stringify({sorts:4,dateChoices:6,viewports:[1440,768,390,320],contacts:contacts.length,realDatabase:true,realNextAudienceHandlers:true,syntheticDraftPersistence:true,noDeliveryRequests:true,pageErrors:f.state.pageErrors,requests},null,2));
  console.log('PASS missing values, genuine empty results, unavailable state, no sends or unexpected requests');
  await context.close();
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
