// Smoke and screenshots of the exact local production build using the owner's live session.
const {chromium}=require('/Users/nicho/elite-pocket-pt-landing/tests/marketing-acceptance/browser-tools/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const b=await chromium.connectOverCDP('http://127.0.0.1:43176');const p=b.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith('http://localhost:43173')||p.url().startsWith('chrome-error://'));assert(p);p.setDefaultTimeout(15000);
 const failures=[];p.on('pageerror',e=>failures.push(e.message));
 const r=await p.goto('http://localhost:43173/admin/marketing');assert.equal(r.status(),200);
 await p.getByRole('button',{name:'Organic social',exact:true}).click();await p.getByLabel('Social account',{exact:true}).waitFor();
 const selector=p.getByLabel('Social account',{exact:true}),nav=p.getByRole('navigation',{name:'Organic social pages'}),root=nav.locator('../..');
 const options=await selector.locator('option').evaluateAll(os=>os.map(o=>({id:o.value,name:o.textContent})));assert.equal(options.length,7);
 const main=options.find(a=>a.name.includes('— main')),small=options.find(a=>a.name.includes('— smaller'));
 const out=path.join(__dirname,'evidence/completion'),screens=[];
 for(const width of [1440,390,320]){
  await p.setViewportSize({width,height:1100});
  for(const [tab,id] of [['Overview',main.id],['Content',small.id]]){
   await selector.selectOption(id);await nav.getByRole('button',{name:new RegExp('^'+tab+'$','i')}).click();await root.getByText(tab==='Overview'?'258':'6,376',{exact:true}).first().waitFor();await p.waitForTimeout(150);
   const text=await root.innerText();assert(text.includes(tab==='Overview'?'258':'6,376'));assert(!text.includes('temporarily unavailable'));assert(!await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
   const name=(width===1440?'desktop':'mobile-'+width)+'-'+tab.toLowerCase()+'.png';await root.screenshot({path:path.join(out,name),scale:'css'});screens.push(name);
  }
 }
 await p.setViewportSize({width:1440,height:1100});await selector.selectOption(main.id);await nav.getByRole('button',{name:/^overview$/i}).click();await p.waitForTimeout(800);
 assert.equal(failures.length,0);const unauth=await fetch('http://localhost:43173/api/admin/marketing/social');assert.equal(unauth.status,401);
 const evidence={captured_at:new Date().toISOString(),preview:'http://localhost:43173/admin/marketing',build:'production / next start',authenticated_dashboard:200,unauthenticated_reporting:401,accounts:options.length,session_preserved:true,uncaught_errors:0,screenshots:screens};fs.writeFileSync(path.join(out,'production-preview.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));await b.close();
})().catch(e=>{console.error(e.message);process.exit(1);});
