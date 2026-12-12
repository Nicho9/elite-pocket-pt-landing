// Targeted usability acceptance in the owner's separate authenticated preview.
// No cookies/tokens are read or exported; requests are ordinary read-only UI requests.
const {chromium}=require('/Users/nicho/elite-pocket-pt-landing/tests/marketing-acceptance/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const b=await chromium.connectOverCDP('http://127.0.0.1:43176');
 const p=b.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith('http://localhost:43173')||p.url().startsWith('chrome-error://'));assert(p);p.setDefaultTimeout(20000);
 const out=path.join(__dirname,'evidence/usability'),results={captured_at:new Date().toISOString(),checks:[],posts:[],screenshots:[]},errors=[];
 const check=(name,detail={})=>{results.checks.push({name,pass:true,...detail});fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify(results,null,2));};
 p.on('pageerror',e=>errors.push(e.message));let catalogue;
 p.on('response',async r=>{if(r.url().includes('/api/admin/marketing/social?section=content')&&r.status()===200){try{catalogue=await r.json();}catch{}}});
 await p.setViewportSize({width:1440,height:1100});
 await p.goto('http://localhost:43173/admin/marketing?section=social&socialTab=content');
 const selector=p.getByLabel('Social account',{exact:true}),nav=p.getByRole('navigation',{name:'Organic social pages'});await selector.waitFor();
 const small=await selector.locator('option').evaluateAll(os=>os.find(o=>o.textContent.includes('— smaller')).value);await selector.selectOption(small);
 const chart=p.getByRole('region',{name:'Top 6 posts by views',exact:true});await chart.waitFor();
 await p.waitForFunction(()=>document.querySelectorAll('section[aria-label="Top 6 posts by views"] button').length===6);
 for(let i=0;i<6;i++){
  const button=chart.getByRole('button').nth(i),id=(await button.getAttribute('aria-label')).replace('Open content analytics: ','');
  const source=catalogue.publications.find(x=>x.native_id===id);assert(source,'Genuine production content response');
  const views=source.metrics.find(m=>m.name==='posts.views'&&m.basis==='cumulative'&&m.availability==='available').value;
  await button.getByRole('img',{name:'Publication thumbnail'}).waitFor();
  await p.waitForFunction(id=>{const img=document.querySelector(`button[aria-label="Open content analytics: ${id}"] img`);return img&&img.complete&&img.naturalWidth>0;},id);
  await button.hover();const tip=p.getByRole('tooltip');await tip.waitFor();const text=await tip.innerText();
  assert(text.includes(source.caption));assert(text.includes(views.toLocaleString('en-GB')));
  assert(text.includes(new Date(source.published_at).toLocaleString('en-GB',{timeZone:'Asia/Dubai'})));
  if(i===0){await nav.locator('../..').screenshot({path:path.join(out,'desktop-chart-hover.png'),scale:'css'});results.screenshots.push('desktop-chart-hover.png');}
  await button.locator('span[style]').click();await p.locator('#organic-content-detail').getByText(id,{exact:true}).waitFor();
  assert.equal(new URL(p.url()).searchParams.get('socialPost'),source.id);
  await p.goBack();await p.waitForFunction(()=>!document.querySelector('#organic-content-detail'));
  if(i===0){await button.getByRole('img',{name:'Publication thumbnail'}).click();await p.locator('#organic-content-detail').getByText(id,{exact:true}).waitFor();await p.goBack();await p.waitForFunction(()=>!document.querySelector('#organic-content-detail'));}
  results.posts.push({native_id:id,views,thumbnail_loaded:true,hover_caption_date_count_verified:true,bar_opens_matching_detail:true});
 }
 check('Six genuine thumbnails, exact hover caption/date/views, and matching bar navigation');check('Thumbnail opens matching detail; browser Back restores chart');
 await chart.getByRole('button').first().focus();await p.getByRole('tooltip').waitFor();await chart.getByRole('button').first().press('Enter');await p.locator('#organic-content-detail').waitFor();await p.goBack();await p.waitForFunction(()=>!document.querySelector('#organic-content-detail'));check('Keyboard focus tooltip and Enter-to-detail');
 const content=()=>p.getByRole('heading',{name:'Content Analytics',exact:true});
 const expectFilters=async()=>{await content().waitFor();assert.equal(await selector.inputValue(),small);assert.equal(await p.getByLabel('Search content').inputValue(),'rowing');assert.equal(await p.getByLabel('Sort content').inputValue(),'oldest');assert.equal(await p.getByRole('checkbox',{name:'Include publications with unavailable dates'}).isChecked(),false);assert.equal(new URL(p.url()).searchParams.get('socialFormat'),'video');};
 await p.getByRole('button',{name:'90 days',exact:true}).click();await p.getByLabel('Search content').fill('rowing');await p.getByLabel('Sort content').selectOption('oldest');await p.getByRole('button',{name:/^video \(/i}).click();await p.getByRole('checkbox',{name:'Include publications with unavailable dates'}).uncheck();
 await p.reload();await expectFilters();assert.equal(await p.getByRole('button',{name:'90 days',exact:true}).getAttribute('aria-pressed'),'true');check('Refresh preserves section, Content tab, smaller Page, 90-day window and all content filters');
 await nav.getByRole('button',{name:/^overview$/i}).click();await p.getByRole('heading',{name:'Organic Social Analytics',exact:true}).waitFor();
 await p.goBack();await expectFilters();await p.goForward();await p.getByRole('heading',{name:'Organic Social Analytics',exact:true}).waitFor();await p.goBack();await expectFilters();check('Back/Forward restores Organic Overview and Content states');
 await p.getByRole('button',{name:'← Marketing reports',exact:true}).click();await p.getByRole('navigation',{name:'Marketing reports'}).getByRole('button',{name:'Paid advertising',exact:true}).click();await p.reload();
 await p.getByRole('navigation',{name:'Marketing reports'}).getByRole('button',{name:'Paid advertising',exact:true}).waitFor();assert.equal(new URL(p.url()).searchParams.get('section'),'advertising');
 await p.getByRole('button',{name:'Organic social',exact:true}).click();await expectFilters();await p.goBack();await p.getByRole('navigation',{name:'Marketing reports'}).getByRole('button',{name:'Paid advertising',exact:true}).waitFor();await p.goForward();await expectFilters();check('Marketing section survives reload and section Back/Forward without losing Organic selections');
 await p.getByRole('link',{name:'Portal',exact:true}).click();await p.waitForURL('**/admin/portal');await p.goBack();await expectFilters();await p.goForward();await p.waitForURL('**/admin/portal');await p.getByRole('link',{name:'Marketing',exact:true}).click();await expectFilters();check('Leaving Marketing and returning through browser history or the plain Marketing link restores selections');
 await p.getByLabel('More reporting periods').selectOption('custom');await p.getByLabel('Start date').fill('2026-11-01');await p.getByLabel('End date').fill('2026-12-11');await p.reload();await expectFilters();assert.equal(await p.getByLabel('More reporting periods').inputValue(),'custom');assert.equal(await p.getByLabel('Start date').inputValue(),'2026-11-01');assert.equal(await p.getByLabel('End date').inputValue(),'2026-12-11');check('Custom reporting dates survive refresh');
 await p.getByLabel('Search content').fill('');await p.getByLabel('Search content').blur();await p.getByRole('button',{name:/^all content \(/i}).click();await p.getByRole('button',{name:'Available history',exact:true}).click();await p.getByRole('button',{name:'Next',exact:true}).click();await p.reload();await content().waitFor();await p.getByText(/34 publications · Page 2 of 4/).waitFor();
 await p.getByLabel('Search content').fill('row');await p.getByLabel('Search content').pressSequentially('ing');await p.getByLabel('Search content').blur();await p.goBack();assert.equal(await p.getByLabel('Search content').inputValue(),'');assert.equal(new URL(p.url()).searchParams.get('socialPage'),'2');await p.goForward();assert.equal(await p.getByLabel('Search content').inputValue(),'rowing');check('Pagination persists; one search edit produces one Back/Forward step');
 // Leave an uncomplicated, genuine Content preview for the owner.
 await p.getByLabel('Search content').fill('');await p.getByLabel('Sort content').selectOption('posts.views');await p.getByRole('checkbox',{name:'Include publications with unavailable dates'}).check();await p.getByRole('button',{name:'30 days',exact:true}).click();
 await p.setViewportSize({width:390,height:1100});await chart.getByRole('button').first().getByRole('img').waitFor();assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
 await nav.locator('../..').screenshot({path:path.join(out,'mobile-content.png'),scale:'css'});results.screenshots.push('mobile-content.png');
 await chart.getByRole('button').first().getByRole('img').click();await p.locator('#organic-content-detail').waitFor();await p.goBack();await p.waitForFunction(()=>!document.querySelector('#organic-content-detail'));check('Mobile thumbnails remain usable without page overflow');
 await p.setViewportSize({width:1440,height:1100});await p.mouse.move(0,0);await nav.locator('../..').screenshot({path:path.join(out,'desktop-content.png'),scale:'css'});results.screenshots.push('desktop-content.png');
 assert.equal(errors.length,0);check('Administrator session preserved; no uncaught browser errors');
 console.log(JSON.stringify({checks:results.checks.length,posts:results.posts.length,screenshots:results.screenshots,pass:true}));await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
