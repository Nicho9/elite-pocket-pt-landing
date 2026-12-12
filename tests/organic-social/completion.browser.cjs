// Existing owner-authenticated, isolated Chrome only. Never export session material.
const {chromium}=require('/Users/nicho/elite-pocket-pt-landing/tests/marketing-acceptance/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const output=path.join(__dirname,'evidence/completion');
(async()=>{
 const b=await chromium.connectOverCDP('http://127.0.0.1:43176');
 const p=b.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith('http://localhost:43173'));
 assert(p,'Owner preview browser must remain authenticated');p.setDefaultTimeout(15000);
 const results=process.env.RESUME ? JSON.parse(fs.readFileSync(path.join(output,'browser-results.json'),'utf8')) : {captured_at:new Date().toISOString(),source:'Authenticated production read RPCs plus genuine 2026-12-12 staged previous-window capture; no synthetic metrics',checks:[],accounts:[],screenshots:[]};
 const check=(name,details={})=>{results.checks.push({name,pass:true,...details});fs.writeFileSync(path.join(output,'browser-results.json'),JSON.stringify(results,null,2));};
 const reports=new Map(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',async r=>{const u=new URL(r.url());if(u.pathname==='/api/admin/marketing/social'&&r.status()===200){try{reports.set(u.searchParams.get('section')+':'+(u.searchParams.get('account')||''),await r.json());}catch{}}});
 await p.setViewportSize({width:1440,height:1100});
 await p.reload();await p.getByRole('button',{name:'Organic social',exact:true}).click();
 const selector=p.getByLabel('Social account',{exact:true});await selector.waitFor();
 const root=p.locator('div').filter({has:p.getByRole('navigation',{name:'Organic social pages'})}).filter({has:p.getByRole('heading',{name:'Organic Social Analytics',exact:true})}).last();
 const social=()=>p.getByRole('navigation',{name:'Organic social pages'}).locator('../..');
 const wait=async()=>{await p.waitForFunction(()=>!Array.from(document.querySelectorAll('[role=status]')).some(e=>e.textContent.includes('account analytics')));await p.waitForTimeout(250);};
 const shot=async name=>{await social().screenshot({path:path.join(output,name+'.png'),scale:'css'});results.screenshots.push(name+'.png');};
 const options=await selector.locator('option').evaluateAll(os=>os.map(o=>({id:o.value,name:o.textContent})));
 assert.equal(options.length,7);const main=options.find(a=>a.name.includes('— main')),small=options.find(a=>a.name.includes('— smaller'));
 if(!process.env.RESUME){check('Seven independently selectable social accounts');
 for(const account of options){
  await selector.selectOption(account.id);await wait();
  await p.waitForFunction(id=>document.querySelector('select[aria-label="Social account"]').value===id,account.id);
  for(let n=0;n<40&&!reports.has('account:'+account.id);n++)await p.waitForTimeout(100);
  const data=reports.get('account:'+account.id);assert(data,'Account response captured');
  const periods=[];
  for(const days of [7,30,90]){
   await p.getByRole('button',{name:days+' days',exact:true}).click();await p.waitForTimeout(100);
   const current=data.metrics.filter(m=>m.name==='accounts.views'&&m.basis==='period'&&Math.round((Date.parse(m.period_to)-Date.parse(m.period_from))/86400000)+1===days).sort((a,b)=>b.period_to.localeCompare(a.period_to))[0];assert(current);
   const end=new Date(Date.parse(current.period_from)-86400000).toISOString().slice(0,10);
   const prior=data.metrics.find(m=>m.name===current.name&&m.basis==='period'&&m.period_to===end&&Math.round((Date.parse(m.period_to)-Date.parse(m.period_from))/86400000)+1===days);assert(prior);
   const text=await social().innerText();assert(text.includes(current.value.toLocaleString('en-GB')));
   const percent=prior.value>0?(current.value-prior.value)/prior.value*100:null;
   if(percent!==null)assert(text.includes(percent.toFixed(1)+'%'),'Real computed comparison visible');
   else assert(text.includes('Previous period is zero; percentage unavailable'));
   periods.push({days,current:current.value,previous:prior.value,percent});
  }
  results.accounts.push({name:account.name,native_id:data.account.native_id,publication_count:data.coverage.publications,periods});
 }
 check('All 21 genuine current/prior view windows reconcile to displayed percentages');
 await selector.selectOption(main.id);await wait();await shot('desktop-overview');
 await selector.selectOption(small.id);await wait();
 await p.getByRole('navigation',{name:'Organic social pages'}).getByRole('button',{name:/^content$/i}).click();
 await p.getByLabel('Search content').waitFor();await p.waitForTimeout(1200);
 await shot('desktop-content');
 const target='116163783456917_1615798480347756';await p.getByLabel('Search content').fill(target);
 const detailPromise=p.waitForResponse(r=>r.url().includes('section=detail')&&r.status()===200);
 await p.locator('tbody button').filter({hasText:target}).click();const detail=await (await detailPromise).json();
 const post=detail.publications[0];assert.equal(post.native_id,target);assert.equal(post.platform,'facebook');
 const curve=post.metrics.find(m=>m.name.endsWith('retentionCurve')&&m.payload);assert(curve);assert.equal(Object.keys(curve.payload).length,41);
 await p.getByRole('img',{name:/41 recorded points/}).waitFor();
 const metrics=Object.fromEntries(post.metrics.filter(m=>['posts.views','posts.reach','posts.averageWatchTime','posts.totalWatchTime'].includes(m.name)).map(m=>[m.name,{value:m.value,unit:m.unit,source_as_of:m.source_as_of}]));
 check('Mandatory smaller-Page composite identity, watch metrics and 41-point retention',{native_id:target,metrics,retention_points:41});
 await p.locator('#organic-content-detail').screenshot({path:path.join(output,'desktop-retention.png'),scale:'css'});results.screenshots.push('desktop-retention.png');
 await p.getByRole('button',{name:'Close content details'}).click();await p.getByLabel('Search content').fill('');
 // Compare two genuinely compatible retained publications; no invented values.
 await p.getByRole('button',{name:'Available history',exact:true}).click();
 const catalogue=reports.get('content:'+small.id).publications;
 const group=x=>{const m=x.metrics.find(m=>m.name==='posts.views'&&m.basis==='cumulative'&&m.availability==='available');if(!m||!m.source_as_of||!x.published_at||!x.format)return null;const d=Math.floor((Date.parse(m.source_as_of)-Date.parse(x.published_at))/86400000);return [x.format,m.unit,d<7?0:d<30?1:Math.floor(d/30)].join(':');};
 const a=catalogue.find(x=>group(x)&&catalogue.some(y=>y.id!==x.id&&group(y)===group(x))),c=catalogue.find(x=>x.id!==a.id&&group(x)===group(a));
 for(const x of [a,c]){await p.getByLabel('Search content').fill(x.native_id);await p.getByRole('checkbox',{name:'Compare '+x.native_id,exact:true}).check();}
 await p.getByLabel('Search content').fill('');await p.getByRole('button',{name:'Compare selected (2)',exact:true}).click();
 await p.getByText('Same account and source-age band; not a controlled experiment.',{exact:false}).waitFor();
 check('Genuine same-account, format, measurement-unit and age-band content comparison',{native_ids:[a.native_id,c.native_id]});
 await shot('desktop-comparison');
 await p.getByRole('button',{name:'Next',exact:true}).click();assert((await social().innerText()).includes('Page 2 of'));check('Content pagination and native ID search');
 }
 await p.getByRole('navigation',{name:'Organic social pages'}).getByRole('button',{name:/^content$/i}).click();
 await selector.selectOption(options.find(a=>a.name.includes('mike_nicholson_m.sc')).id);await wait();await p.getByRole('button',{name:'Available history',exact:true}).click();await p.waitForTimeout(900);
 await p.getByRole('button',{name:/^story \(/i}).click();assert((await social().innerText()).includes('Instagram Story'));check('Genuine Reel and Story classifications retained');
 await selector.selectOption(main.id);await wait();
 // Independent refresh failure uses the existing authenticated response; never fake business values.
 await p.getByRole('navigation',{name:'Organic social pages'}).getByRole('button',{name:/^overview$/i}).click();
 const failure=async route=>{if(new URL(route.request().url()).searchParams.get('section')==='account')await route.fulfill({status:503,contentType:'application/json',body:'{"error":"Verification-only local reporting failure"}'});else await route.continue();};
 await p.route('**/api/admin/marketing/social?**',failure);await p.getByRole('button',{name:'Refresh analytics',exact:true}).click();await p.getByText('Account refresh failed. Showing previous measurements, not newly verified data.',{exact:false}).waitFor();
 assert((await social().innerText()).includes('258'));check('Independent account failure retains genuine values with stale warning');await shot('desktop-independent-error');
 await p.unroute('**/api/admin/marketing/social?**',failure);await p.getByRole('button',{name:'Retry account report',exact:true}).click();await wait();
 for(const width of [1440,1024,768,390,320]){
  await p.setViewportSize({width,height:1100});
  for(const tab of ['Overview','Content']){
   await p.getByRole('navigation',{name:'Organic social pages'}).getByRole('button',{name:new RegExp('^'+tab+'$','i')}).click();await p.waitForTimeout(400);
   const overflow=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert(!overflow,tab+' overflow at '+width);
   if([390,320].includes(width))await shot('mobile-'+width+'-'+tab.toLowerCase());
  }
  check('Responsive Overview and Content',{width});
 }
 const unauthorised=await fetch('http://localhost:43173/api/admin/marketing/social');assert.equal(unauthorised.status,401);check('Unauthenticated reporting rejected',{status:401});
 assert(!new URL(p.url()).pathname.includes('login'));check('Owner administrator session preserved');
 assert.equal(errors.length,0);check('No uncaught browser errors');
 await p.setViewportSize({width:1440,height:1100});await selector.selectOption(main.id);await p.getByRole('navigation',{name:'Organic social pages'}).getByRole('button',{name:/^overview$/i}).click();await wait();
 fs.writeFileSync(path.join(output,'browser-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify({checks:results.checks.length,accounts:results.accounts.length,screenshots:results.screenshots.length,pass:true}));await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
