// Local production browser only. Shared fixture blocks external services and all writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture, base, chromium} = require('./management-portal.browser.cjs');
const output = path.resolve(process.env.CONSULTATION_DESIGN_OUTPUT || 'output/consultation-design');
const labels = ['Ways to Work With Us','Webinars','How It Works','About Mike','App Tutorials','System','Client Results','Consultations','Corporate Packages','Newsletter','Elite Band','Support','Login'];
fs.mkdirSync(output,{recursive:true});
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
  const checks=[];
  try {
    const {page,context,state}=await fixture(browser);
    await page.emulateMedia({reducedMotion:'reduce'});
    const fit=async(label)=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${label}: horizontal overflow`);
    const settle=async()=>{
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('main').waitFor();
      await page.waitForFunction(()=>[...document.images].filter(i=>i.loading!=='lazy').every(i=>i.complete&&i.naturalWidth>0));
      for (const image of await page.locator('main img').all()) {
        await image.scrollIntoViewIfNeeded();
        await image.evaluate(image => image.decode());
      }
      await page.evaluate(()=>scrollTo(0,0));
    };
    await page.goto(base+'/consultations'); await settle();
    assert.equal(await page.getByRole('heading',{level:1}).innerText(),'Body Composition & Metabolic Assessment');
    assert.match(await page.locator('main').innerText(),/AED 499/);
    assert.match(await page.locator('main').innerText(),/40-minute/);
    assert.match(await page.locator('main').innerText(),/30-minute/);
    assert.match(await page.locator('main').innerText(),/separate paid services/);
    assert.doesNotMatch((await page.locator('[data-sales-section=hero], [data-sales-section=pricing], [data-sales-section=deliverables]').allTextContents()).join(' '), /Personalised calorie and macronutrient guidance/);
    assert.equal(await page.locator('[data-sales-section]').count(),11);
    const access=page.locator('#invitation');
    assert.equal(await access.getByRole('link',{name:'Consultation registration'}).getAttribute('href'),'/consultations/register');
    assert.equal(await access.getByRole('link',{name:'Ask about your report'}).getAttribute('href'),'mailto:mike@elitepocketpt.com?subject=Consultation%20report');
    assert.match(await access.innerText(),/PDF attachment/);
    assert.doesNotMatch(await page.locator('main').textContent(),/private online results dashboard|secure links|Existing client login/i);
    assert.match(await access.innerText(),/No account or password is needed/);
    assert.doesNotMatch(await access.innerText(),/coming soon|create your consultation website account/);
    assert.equal(await page.locator('form,input,textarea').count(),0,'Sales page collects no health or account data');
    assert.ok((await page.locator('main img').first().getAttribute('src')).includes('consultation-metabolic-assessment-hero'));
    assert.equal(await page.locator('img[src*="coach-mike-profile"]').count(),0);
    assert.equal(await page.getByText('Alex Sample',{exact:true}).count(),0);
    const showcase=page.locator('[data-report-showcase]');
    assert.equal(await showcase.locator('img').count(),3);
    assert.equal(await showcase.locator('svg').count(),0,'Showcase uses actual PDF pages, not a reconstructed dashboard');
    assert.deepEqual(await showcase.locator('img').evaluateAll(images=>images.map(image=>image.dataset.reportPage)),['5','6','3']);
    assert.match(await showcase.innerText(),/Actual pages from the illustrative report. Synthetic data only/);
    assert.equal(await showcase.locator('a').count(),3);
    for(const width of [1920,1440,1024,768,390,320]) {
      await page.setViewportSize({width,height:width<500?844:1080});
      await page.evaluate(()=>scrollTo(0,0));await settle();
      await fit(`consultations ${width}`);
      for (const title of ['A more personal starting point.', 'From measurements to understanding.', 'A few useful answers.', 'Build on what you learn.']) {
        await page.getByRole('heading', {name: title, exact: true}).waitFor();
      }
      const composition=await page.locator('main img').first().evaluate(image=>{
        const r=image.getBoundingClientRect();
        const intro=document.querySelector('h1').getBoundingClientRect();
        return {ratio:r.width/r.height,visible:r.left>=0&&r.right<=innerWidth,overlap:!(r.right<=intro.left||r.left>=intro.right||r.bottom<=intro.top||r.top>=intro.bottom),width:r.width,naturalWidth:image.naturalWidth};
      });
      assert.ok(Math.abs(composition.ratio-1672/941)<.005,'Approved composition is not cropped');
      assert.equal(composition.visible,true);assert.equal(composition.overlap,false);
      const reportPages=await showcase.locator('img').evaluateAll(images=>images.map(image=>{
        const box=image.getBoundingClientRect();return {page:image.dataset.reportPage,loaded:image.complete&&image.naturalWidth>0,left:box.left,right:box.right,naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight,sourceWidth:Number(image.getAttribute('width')),sourceHeight:Number(image.getAttribute('height'))};
      }));
      // Next's resized raster dimensions round to whole pixels; source proportions remain exact.
      assert.ok(reportPages.every(p=>p.loaded&&p.left>=0&&p.right<=width&&p.sourceWidth===1440&&p.sourceHeight===2037&&Math.abs(p.naturalWidth-p.naturalHeight*1440/2037)<=1),'Complete PDF pages at '+width+': '+JSON.stringify(reportPages));
      assert.ok(await showcase.evaluate(figure=>{
        const bottom=Math.max(...[...figure.querySelectorAll('img')].map(image=>image.getBoundingClientRect().bottom));
        return bottom<figure.querySelector('figcaption').getBoundingClientRect().top;
      }),'Report pages must not overlap their caption');
      const nav=page.getByRole('navigation',{name:'Main navigation'});
      if(width>=1180){assert.equal(await nav.isVisible(),true);assert.deepEqual(await nav.locator('a').allTextContents(),labels);}
      else {assert.equal(await nav.isVisible(),false);await page.getByRole('button',{name:'Menu',exact:false}).click();assert.deepEqual(await nav.locator('a').allTextContents(),labels);await fit(`open navigation ${width}`);await page.screenshot({path:path.join(output,`navigation-${width}.png`),animations:'disabled'});await page.keyboard.press('Escape');assert.equal(await nav.isVisible(),false);}
      await page.screenshot({path:path.join(output,`consultations-${width}.png`),fullPage:true,animations:'disabled'});
      await page.screenshot({path:path.join(output,`hero-${width}.png`),animations:'disabled'});
      if([1440,390].includes(width)) {
        for(const section of await page.locator('[data-sales-section]').all()) {
          const name=await section.getAttribute('data-sales-section');
          await section.screenshot({path:path.join(output,`section-${width}-${name}.png`),animations:'disabled',style:'[data-public-header] { visibility: hidden; }'});
        }
      }
      for(const details of await page.locator('details').all()) {await details.locator('summary').click();assert.equal(await details.getAttribute('open'),'');await fit(`expanded content ${width}`);await details.locator('summary').click();}
      checks.push({width,composition,overflow:false,expandableContent:'passed'});
    }
    await page.setViewportSize({width:390,height:844});await page.goto(base+'/consultations');
    await page.getByRole('link',{name:'Have an invitation?',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#invitation');
    assert.ok(await page.locator('#invitation').evaluate(el=>el.getBoundingClientRect().top>=64));
    assert.match(await page.getByRole('link',{name:'Request a consultation',exact:true}).first().getAttribute('href'),/^mailto:mike@elitepocketpt.com\?subject=Consultation%20request$/);
    for(const route of ['/','/newsletter','/vip-webinars','/consultations']) {
      for(const width of [1440,320]) {
        await page.setViewportSize({width,height:1000});await page.goto(base+route);
        const nav=page.getByRole('navigation',{name:'Main navigation'});
        if(!await nav.isVisible())await page.getByRole('button',{name:'Menu',exact:false}).click();
        await nav.getByRole('button',{name:'More',exact:true}).click();
        assert.deepEqual(await nav.locator('a').allTextContents(),labels,route);
        assert.equal(await nav.getByRole('link',{name:'Consultations',exact:true}).getAttribute('href'),'/consultations');
        const anchor=id=>(route==='/'?'':'/')+'#'+id;
        const expected=[anchor('pricing'),'/vip-webinars',anchor('how-it-works'),anchor('coach-mike'),'/how-to',anchor(route==='/newsletter'?'system':'integrated-system'),anchor('testimonials'),'/consultations',anchor('corporate'),'/newsletter','/elite-band','/support','/login'];
        assert.deepEqual(await nav.locator('a').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),expected);
        assert.ok(await nav.evaluate(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;}),`${route} navigation overflow`);
        if(width===320){await page.keyboard.press('Escape');await page.keyboard.press('Escape');assert.equal(await nav.isVisible(),false);await page.getByRole('button',{name:'Menu',exact:false}).click();await nav.getByRole('button',{name:'More',exact:true}).click();}
        await nav.getByRole('link',{name:'Consultations',exact:true}).click();
        await page.waitForURL(base+'/consultations');
        await page.getByRole('heading',{level:1}).waitFor();
        if(width===320)assert.equal(await nav.isVisible(),false,'Menu closes after navigation');
      }
    }
    await page.setViewportSize({width:1440,height:1080});await page.goto(base+'/');
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'More',exact:true}).click();
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'System',exact:true}).click();
    await page.waitForURL(base+'/#integrated-system');
    assert.equal(new URL(page.url()).hash,'#integrated-system');
    assert.deepEqual(state.unexpected,[]);assert.deepEqual(state.pageErrors,[]);assert.deepEqual(state.reactErrors,[]);
    assert.ok(state.calls.every(call=>call.method==='GET'),'No real or mocked mutations in design tests');
    const report={responsive:checks,navigationRoutes:['/','/newsletter','/vip-webinars','/consultations'],navigationOrder:labels,errors:[],writes:0};
    fs.writeFileSync(path.join(output,'validation.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify(report,null,2));await context.close();
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
