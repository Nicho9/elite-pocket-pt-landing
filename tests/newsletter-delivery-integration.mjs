// Real Next routes + real disposable PostgreSQL + Resend SDK against localhost mock only.
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),base=process.env.PORTAL_BASE_URL,api=process.env.NEWSLETTER_FIXTURE_API;
assert.match(base,/^http:\/\/127\.0\.0\.1:/);assert.match(api,/^http:\/\/127\.0\.0\.1:/);
const auth={Authorization:'Bearer synthetic.fixture','Content-Type':'application/json'},workerAuth={Authorization:'Bearer '+process.env.NEWSLETTER_WORKER_SECRET};
async function call(url,body,headers=auth){const r=await fetch(base+url,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{})});const b=await r.json();assert.ok(r.ok,JSON.stringify(b));return b;}
const before=await(await fetch(api+'/test/state')).json();
// Pause the earlier deliberate transient provider-failure test; it is not silently retried here.
for(const c of before.campaigns.filter(c=>c.status==='queued'))await call(`/api/admin/newsletter/campaigns/${c.id}/control`,{operation:'pause'});
const id=randomUUID();let draft=(await call('/api/admin/newsletter/drafts',{draftId:id,subject:'End-to-end newsletter',previewText:'Rendered preview',body:'<h2>Training</h2><p><strong>Rich text</strong></p><a href="https://www.instagram.com/reel/ABC/?x=1&amp;y=2#watch"><img src="https://example.test/training.jpg" alt="Training"></a><p><a href="https://research.example/article?a=1&amp;b=2#science">Research</a></p>',campaignType:'newsletter',targetAudience:'all_newsletter_contacts'})).draft;
const preview=await call('/api/admin/newsletter/recipient-preview?draftId='+id);
const request={draftId:id,expectedUpdatedDate:draft.updated_date,audienceDigest:preview.audienceDigest,requestKey:randomUUID()};
const results=await Promise.all([call('/api/admin/newsletter/queue',request),call('/api/admin/newsletter/queue',request)]);assert.equal(results[0].id,results[1].id);
const unauthorized=await fetch(base+'/api/internal/newsletter/run',{method:'POST'});assert.equal(unauthorized.status,401);
const sent=await call('/api/internal/newsletter/run',{},workerAuth);assert.equal(sent.processed,1);
const state=await(await fetch(api+'/test/state')).json(),delivery=state.deliveries.find(d=>d.campaign_id===results[0].id),campaign=state.campaigns.find(c=>c.id===results[0].id),mail=state.mails.at(-1);
assert.equal(delivery.state,'accepted');assert.ok(delivery.provider_id);assert.match(mail.html,/Rendered preview/);assert.match(mail.html,/Rich text/);assert.equal(mail.to,'synthetic@example.test');
const matches=[...mail.html.matchAll(/href="(https:\/\/www\.elitepocketpt\.com\/api\/newsletter\/t\/[^\"]+)"/g)];assert.equal(matches.length,2);
const click=new URL(matches[0][1]);let response=await fetch(base+click.pathname,{redirect:'manual'});assert.equal(response.status,302);assert.equal(response.headers.get('location'),'https://www.instagram.com/reel/ABC/?x=1&y=2#watch');
assert.equal((await fetch(base+click.pathname.replace(/\/c\/.+$/,'/c/'+'0'.repeat(64)),{redirect:'manual'})).status,404);
await fetch(base+`/api/newsletter/t/${delivery.tracking_token}/o`);
let report=await call(`/api/admin/newsletter/campaigns/${id}/analytics`);assert.equal(report.analytics.accepted,1);assert.equal(report.analytics.delivered,0);assert.equal(report.analytics.clicked,1);assert.equal(report.analytics.opened,1);assert.equal(report.analytics.completionPercent,100);
const secret=process.env.NEWSLETTER_RESEND_WEBHOOK_SECRET,svixId='msg_'+randomUUID(),timestamp=String(Math.floor(Date.now()/1000));
const event=JSON.stringify({type:'email.delivered',created_at:new Date().toISOString(),data:{email_id:delivery.provider_id,to:[delivery.email],tags:{newsletter_delivery_id:delivery.id,newsletter_campaign_id:campaign.id,newsletter_environment:'production'}}});
const sig=createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(`${svixId}.${timestamp}.${event}`).digest('base64');
const wh=()=>fetch(base+'/api/newsletter/resend-webhook',{method:'POST',body:event,headers:{'svix-id':svixId,'svix-timestamp':timestamp,'svix-signature':'v1,'+sig}});
assert.equal((await wh()).status,204);assert.equal((await wh()).status,204);report=await call(`/api/admin/newsletter/campaigns/${id}/analytics`);assert.equal(report.analytics.delivered,1);
// Render the exact persisted payload in an isolated browser. Abort every remote URL, including tracking pixels.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE});const visual=[];
try{for(const width of [1440,390]){const context=await browser.newContext({viewport:{width,height:1100}});await context.route('**/*',route=>route.request().url()==='https://example.test/training.jpg'?route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675"><rect width="1200" height="675" fill="#0b1220"/><rect x="100" y="110" width="1000" height="455" rx="28" fill="#1157d8"/><text x="600" y="355" text-anchor="middle" fill="white" font-family="Arial" font-size="60">Training image fixture</text></svg>'}):route.abort());const page=await context.newPage();await page.setContent(mail.html);const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,title:document.querySelector('h1').textContent,images:document.querySelectorAll('.email-body a img').length,imageWidth:document.querySelector('.email-body a img').naturalWidth}));assert.ok(dimensions.scroll<=width,JSON.stringify(dimensions));assert.equal(dimensions.images,1);assert.equal(dimensions.imageWidth,1200);assert.equal(dimensions.title,'Elite Pocket PT Newsletter');const dest=process.env.NEWSLETTER_OUTPUT+'/delivery-'+width+'.png';await page.screenshot({path:dest,fullPage:true});visual.push({width,...dimensions});await context.close();}}finally{await browser.close();}
// Unsubscribe is an explicit POST; GET/link scanning must not change preference.
const beforeGet=await call(`/api/admin/newsletter/recipient-preview?draftId=${id}`);assert.equal(beforeGet.total,1);
assert.equal((await fetch(base+`/api/newsletter/unsubscribe/${delivery.unsubscribe_token}`)).status,200);assert.equal((await call(`/api/admin/newsletter/recipient-preview?draftId=${id}`)).total,1);
assert.equal((await fetch(base+`/api/newsletter/unsubscribe/${delivery.unsubscribe_token}`,{method:'POST'})).status,200);assert.equal((await call(`/api/admin/newsletter/recipient-preview?draftId=${id}`)).total,0);
assert.equal((await fetch(base+'/api/admin/newsletter/send-pending',{method:'POST',headers:auth,body:JSON.stringify({draftId:id})})).status,410);
console.log(JSON.stringify({status:'PASS',actualNextRoutes:true,actualPostgreSQL:true,mockedProviderOnly:true,duplicateCampaigns:0,authenticatedWorker:true,providerAcceptedAndDeliveredDistinct:true,verifiedWebhookAndDedup:true,unsubscribedImmediately:true,visual,productionEmails:0},null,2));
fs.writeFileSync(process.env.NEWSLETTER_OUTPUT+'/delivery-integration.json',JSON.stringify({status:'PASS',visual,productionEmails:0},null,2));
