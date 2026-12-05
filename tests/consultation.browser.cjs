// Isolated local production-browser regression. All services are mocked by fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {fixture, login, base, chromium} = require('./management-portal.browser.cjs');
const output = path.resolve(process.env.CONSULTATION_SCREENSHOT_DIR || 'tmp/consultation-browser');
fs.mkdirSync(output, {recursive:true});
async function refresh(page,event) {
  await page.evaluate(event=>{
    const key=Object.keys(localStorage).find(k=>/^sb-.+-auth-token$/.test(k));
    const channel=new BroadcastChannel(key);
    channel.postMessage({event,session:JSON.parse(localStorage.getItem(key))});
    setTimeout(()=>channel.close(),100);
  },event);
  await page.waitForTimeout(250);
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
  const checks=[];
  try {
    const {page,context,state}=await fixture(browser);
    const tab=name=>page.getByRole('tab',{name,exact:true}).click();
    const fits=async(name,width)=>{
      await page.setViewportSize({width,height:1000});
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForTimeout(100);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} overflow at ${width}`);
      await page.screenshot({path:path.join(output,`${name}-${width}.png`),fullPage:true,animations:'disabled'});
    };
    await page.goto(`${base}/consultations`);
    // Visit below-fold imagery before full-page captures; lazy loading is intentional.
    for (const image of await page.locator('main img').all()) {
      await image.scrollIntoViewIfNeeded();
      await image.evaluate(image => image.decode());
    }
    await page.evaluate(() => scrollTo(0, 0));
    assert.match(await page.locator('main').innerText(),/AED 499/);
    assert.match(await page.locator('main').innerText(),/40.minute/);
    assert.match(await page.locator('main').innerText(),/30.minute/);
    assert.match(await page.locator('main').innerText(),/PDF/);
    for(const width of [1440,1100,768,390,320])await fits('public',width);
    assert.ok(await page.evaluate(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0)));
    await page.goto(`${base}/consultations/register`);
    assert.ok(await page.locator('input,select,textarea').evaluateAll(els=>els.every(e=>e.disabled)));
    assert.equal(await page.locator('input[type=checkbox]:checked').count(),0);
    await fits('registration',390);
    assert.equal(state.calls.length,0);
    checks.push('public pricing, duration, official imagery, responsive layouts and disabled real registration');
    for(const route of ['/admin/consultations','/admin/consultations/preview']){
      await page.goto(base+route);await page.waitForURL(`${base}/login`);
      assert.equal(await page.locator('[data-consultation-editor]').count(),0);
    }
    await page.goto(`${base}/account/consultations`);await page.waitForURL(/\/login\?redirect=/);
    await login(page,'/account/consultations','member@example.test');
    await page.waitForURL(`${base}/account/consultations`);
    await page.getByRole('heading',{name:'Private results access is being prepared'}).waitFor();
    assert.equal(await page.getByText('Alex Sample',{exact:true}).count(),0);
    await fits('client-empty',390);
    for(const route of ['/admin/consultations','/admin/consultations/preview']){
      await page.goto(base+route);await page.waitForURL(`${base}/account`);
    }
    checks.push('signed-out and non-administrator protection; real client dashboard contains no sample results');
    await login(page,'/admin/consultations');
    await page.getByRole('heading',{name:'Management portal'}).waitFor();
    assert.deepEqual(await page.locator('[data-area] h2').allTextContents(),['Admin','VIP Clients','Newsletter','Webinars','Consultations']);
    await page.locator('[data-area="consultations"]').click();
    await page.getByRole('heading',{name:'Consultations',exact:true}).waitFor();
    for(const width of [1440,1100,768,390,320])await fits('administration',width);
    await tab('Clients');await page.getByLabel('Search consultation clients').fill('Synthetic');
    assert.equal(await page.locator('tbody tr').count(),0);
    await tab('Appointments');await page.getByLabel('Appointment duration (minutes)',{exact:true}).fill('50');
    await page.getByLabel('Planned recording duration (minutes)',{exact:true}).fill('35');
    await page.getByLabel('Consultation offer').selectOption('complimentary');
    await tab('Pricing');assert.match(await page.locator('[role=tabpanel]').innerText(),/Payment not required/);
    await page.getByLabel('Pricing adjustment').selectOption('percentage');
    await page.getByLabel('Discount (%)').fill('20');
    assert.match(await page.locator('[role=tabpanel]').innerText(),/AED 399.20/);
    await refresh(page,'SIGNED_IN');assert.equal(await page.getByLabel('Discount (%)').inputValue(),'20');
    await tab('Invitations');assert.equal(await page.getByRole('button',{name:'Create invitation',exact:true}).isDisabled(),true);
    await page.getByRole('link',{name:'Open synthetic assessment preview'}).click();
    await page.getByRole('button',{name:'Open synthetic assessment',exact:true}).click();
    await page.getByLabel('Height (cm)',{exact:true}).fill('');
    await page.getByText('100.0 mm',{exact:true}).waitFor();
    await page.getByLabel('Height (cm)',{exact:true}).fill('180');
    await page.getByLabel('Bodyweight (kg)',{exact:true}).fill('81.2');
    await page.getByLabel('chest reading 1 (mm)',{exact:true}).fill('10');
    await page.getByLabel('chest reading 2 (mm)',{exact:true}).fill('15');
    await page.getByText('Repeat this site: no pair is within 2 mm.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Add chest reading',exact:true}).click();
    await page.getByLabel('chest reading 3 (mm)',{exact:true}).fill('10.5');
    assert.equal(await page.getByRole('tab',{name:'Nutrition',exact:true}).count(),0);
    await tab('Interpretation');await page.getByLabel('Body composition interpretation',{exact:true}).fill('Synthetic interpretation retained across refresh.');await tab('Body composition');
    assert.equal(await page.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'81.2');
    for(const event of ['TOKEN_REFRESHED','SIGNED_IN']){
      await refresh(page,event);
      assert.equal(await page.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'81.2');
    }
    await context.setOffline(true);
    assert.equal(await page.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'81.2');
    await context.setOffline(false);
    const other=await context.newPage();await other.goto('about:blank');await other.bringToFront();await page.bringToFront();await other.close();
    assert.equal(await page.getByLabel('chest reading 3 (mm)',{exact:true}).inputValue(),'10.5');
    for(const width of [1440,768,390,320])await fits('body-editor',width);
    await tab('Calibre');await page.getByLabel('Appointment duration (minutes)',{exact:true}).fill('60');
    assert.equal(await page.getByLabel('Actual recording duration (seconds)',{exact:true}).inputValue(),'1800');
    await page.getByLabel('Actual recording duration (seconds)',{exact:true}).fill('66');
    await page.getByText('Unverified',{exact:true}).waitFor();
    await tab('Client report');await page.getByText('Unverified',{exact:true}).waitFor();
    assert.doesNotMatch(await page.locator('[data-consultation-report]').innerText(),/Prescribed daily intake|Macronutrient energy|Training recommendations/);
    await tab('Interpretation');
    assert.equal(await page.getByLabel('Body composition interpretation',{exact:true}).inputValue(),'Synthetic interpretation retained across refresh.');
    await refresh(page,'TOKEN_REFRESHED');
    assert.equal(await page.getByLabel('Body composition interpretation',{exact:true}).inputValue(),'Synthetic interpretation retained across refresh.');
    assert.equal(await page.getByLabel('Final prescribed calories (kcal/day)',{exact:true}).count(),0);
    await fits('interpretation',390);
    await tab('Calibre');await page.getByLabel('Actual recording duration (seconds)',{exact:true}).fill('1800');
    await fits('calibre',390);
    await tab('Profile');assert.equal(await page.locator('input[type=checkbox]:checked').count(),0);
    await page.getByLabel('Privacy acknowledgement',{exact:true}).check();
    await tab('Results email');await page.getByLabel('Preview with separately authorised sensitive summary').check();
    await refresh(page,'SIGNED_IN');assert.equal(await page.getByLabel('Preview with separately authorised sensitive summary').isChecked(),true);
    assert.match(await page.frameLocator('iframe').locator('body').innerText(),/1,800/);
    assert.doesNotMatch(await page.frameLocator('iframe').locator('body').innerText(),/Coach-prescribed intake|2400|2,400|Training recommendations/);
    await page.locator('iframe').scrollIntoViewIfNeeded();
    await fits('email',1440);await fits('email',390);
    await page.locator('iframe').screenshot({path:path.join(output,'email-template.png')});
    assert.ok(await page.frameLocator('iframe').locator('html').evaluate(e=>e.scrollWidth<=innerWidth),'Email itself must not overflow');
    // Force route unmount/remount without a full document reload.
    page.once('dialog',d=>d.accept());await page.getByRole('link',{name:'Consultation overview',exact:true}).click();
    await tab('Overview');await page.getByRole('link',{name:'Open synthetic assessment preview'}).click();
    await tab('Body composition');assert.equal(await page.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'81.2');
    await tab('Profile');assert.equal(await page.getByLabel('Privacy acknowledgement',{exact:true}).isChecked(),true);
    await tab('Interpretation');assert.equal(await page.getByLabel('Body composition interpretation',{exact:true}).inputValue(),'Synthetic interpretation retained across refresh.');
    await tab('Client report');assert.equal(await page.getByText('PRIVATE NOTE MUST NEVER ENTER REPORT',{exact:false}).count(),0);
    for(const width of [1440,768,390,320])await fits('report',width);
    assert.doesNotMatch(await page.locator('[data-consultation-report]').innerText(),/Prescribed daily intake|Macronutrient energy|Coach Mike’s Recommendations/);
    await tab('History');assert.equal(await page.getByText('Prescribed kcal/day',{exact:true}).count(),0);await fits('history',390);
    await tab('PDF');const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Download synthetic PDF'}).click();
    const download=await downloadPromise;const downloaded=path.join(output,'browser-synthetic.pdf');await download.saveAs(downloaded);
    assert.equal(fs.readFileSync(downloaded).subarray(0,4).toString(),'%PDF');
    await tab('Approval');assert.equal(await page.getByRole('button',{name:'Approve & release report'}).isDisabled(),true);
    const stored=await page.evaluate(()=>({local:{...localStorage},session:{...sessionStorage}}));
    assert.ok(!/Alex Sample|81\.2|skinfolds|calorieAdjustment|synthetic-assessment/.test(JSON.stringify(stored)),'No assessment data in plaintext browser storage');
    checks.push('synthetic editor: numerical validation, duration independence, consent isolation, tab/background/auth refresh/remount preservation, no browser health-data storage, report/PDF/email previews');
    // A full reload deliberately discards memory, with unsaved-change warning.
    let warned=false;page.once('dialog',async d=>{warned=d.type()==='beforeunload';await d.accept();});
    await page.reload();assert.ok(warned,'Full reload must prompt about unsaved edits');
    await page.getByRole('button',{name:'Open synthetic assessment',exact:true}).click();
    assert.equal(await page.getByLabel('Bodyweight (kg)',{exact:true}).inputValue(),'80');
    await page.getByRole('button',{name:'Sign out',exact:true}).click();await page.waitForURL(`${base}/login`);
    await login(page,'','second@example.test');await page.getByRole('heading',{name:'Management portal'}).waitFor();
    await page.goto(`${base}/admin/consultations/preview?view=email`);await page.getByRole('button',{name:'Open synthetic assessment',exact:true}).click();
    assert.equal(await page.getByRole('tab',{name:'Results email',exact:true}).getAttribute('aria-selected'),'true');
    assert.equal(await page.getByLabel('Preview with separately authorised sensitive summary').isChecked(),false);
    checks.push('reload warning and truthful reset; separate administrator session cannot recover previous synthetic edits');
    assert.deepEqual(state.unexpected,[]);assert.deepEqual(state.pageErrors,[]);assert.deepEqual(state.reactErrors,[]);
    assert.ok(state.calls.filter(c=>c.path.startsWith('/rest/')).every(c=>c.method==='GET'));
    assert.ok(state.calls.filter(c=>c.path.startsWith('/rest/')).every(c=>c.path==='/rest/v1/User'));
    await context.close();
    const artifactContext=await browser.newContext();
    const artifactRequests=[];
    await artifactContext.route('**/*',route=>{artifactRequests.push(route.request().url());return route.abort();});
    const emailPage=await artifactContext.newPage();
    await emailPage.setContent(fs.readFileSync(path.resolve('output/email/consultation-results-preview.html'),'utf8'));
    for(const width of [1440,390,320]){
      await emailPage.setViewportSize({width,height:1000});
      assert.ok(await emailPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.ok(await emailPage.evaluate(()=>[...document.images].every(i=>i.complete&&i.naturalWidth>0)));
      await emailPage.screenshot({path:path.join(output,`email-complete-${width}.png`),fullPage:true});
    }
    assert.match(await emailPage.locator('body').innerText(),/Consultation report delivery is independent of newsletter consent/);
    assert.equal(artifactRequests.length,0,'Standalone email preview embeds its logo and makes no network requests');
    await artifactContext.close();checks.push('complete standalone email template, embedded branding and no network calls at desktop/390/320');
    console.log(JSON.stringify({result:'passed',checks,screenshots:output},null,2));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
