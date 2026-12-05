import type { ReportSnapshot } from "./reportTypes";
import { display } from "./science";
export type EmailPermissions = { sensitiveSummary: boolean; encryptedAttachment: boolean; marketing: boolean };
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
export type ReportLinks = {dashboard:string;pdf:string};
/** The live entry point supplies verified, released server data and authenticated links. */
export function renderResultsEmail(report:ReportSnapshot,permissions:EmailPermissions,logoUrl="/elite-pocket-pt-email-logo.png",links?:ReportLinks) {
  if(!report.synthetic&&!links)throw new Error("Released report links are required.");
  if(links)permissions={sensitiveSummary:false,encryptedAttachment:false,marketing:false};
  const text=(s:string)=>escape(s);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${links?"Your assessment results":"Synthetic assessment results email"}</title></head><body style="margin:0;background:#e8eef6;font-family:Arial,Helvetica,sans-serif;color:#152236"><div style="display:none">Your approved assessment and next steps, in one private place.</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:30px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#fff;border-radius:16px;overflow:hidden"><tr><td style="padding:16px 28px;background:#173454;color:#b4e8f4;font-size:13px;line-height:1.6">${links?"YOUR PRIVATE ASSESSMENT RESULTS":"SYNTHETIC PREVIEW · NOT SENT · NO CLIENT DATA"}</td></tr><tr><td style="padding:38px 32px;background:#0b1422;color:#fff"><img src="${escape(logoUrl)}" alt="Elite Pocket PT" width="180" style="display:block;width:180px;max-width:100%;height:auto;border:0"><p style="color:#86b9ff;letter-spacing:2px;font-size:13px">ELITE POCKET PT</p><h1 style="font-size:32px;line-height:1.15;margin:20px 0">Your assessment.<br>Your next step.</h1><p style="color:#bfd0e5;font-size:16px;line-height:1.7">A personal message from Coach Mike</p></td></tr><tr><td style="padding:32px;font-size:16px;line-height:1.8"><p>Hello ${text(report.name)},</p><p>${links?"Coach Mike has completed his professional review and released your assessment. Your scientific results, interpretation and complete professional PDF are ready in your private consultation dashboard.":"In the final release workflow, this message will confirm that Coach Mike has completed his review and released your assessment. This sample has not been approved or released."}</p>${permissions.sensitiveSummary?`<div style="padding:20px;background:#eff5fc;border-left:3px solid #1764df"><strong>Your assessment summary</strong><p style="margin-bottom:0">Estimated body fat: ${text(display(report.body.value?.bodyFatPercent))}%<br>Calibre-derived RMR estimate: ${report.rmr.value===null?"Unverified":text(display(report.rmr.value,0))+" kcal/day"}<br>Sum of seven skinfolds: ${text(display(report.skinfold.value?.sumMm))} mm</p></div><p style="font-size:13px;color:#5e7088">Included only with separate permission to receive sensitive results by email.</p>`:"<p>Your measurements are kept out of this email. Sign in to view your private results and complete report.</p>"}<div style="margin:28px 0">${links?`<a href="${escape(links.dashboard)}" style="display:inline-block;padding:14px 20px;background:#155edb;color:#fff;border-radius:7px;text-decoration:none">View your private results</a>`:`<span style="display:inline-block;padding:14px 20px;background:#155edb;color:#fff;border-radius:7px">View private dashboard · preview only</span>`}</div><p>${links?`<a href="${escape(links.pdf)}" style="color:#155edb;text-decoration:underline">Download your complete professional PDF</a> <span style="font-size:13px">(sign-in required)</span>`:`<span style="color:#155edb;text-decoration:underline">Download approved PDF · secure link unavailable in preview</span>`}</p><p>Take time to review your scientific results and Coach Mike’s interpretation of the findings. Contact him with questions or to discuss a repeat assessment.</p>${permissions.encryptedAttachment?"<p style=\"padding:16px;background:#f6f0e5;font-size:14px\">Encrypted attachment requested in this preview. No file is attached. Production requires explicit permission, an approved AES-256 processor and an authorised separate password channel.</p>":""}${permissions.marketing?"<hr style=\"border:0;border-top:1px solid #dce4ef;margin:28px 0\"><h2 style=\"font-size:20px\">Assess. Understand. Take action with Elite Pocket PT.</h2><p>Your assessment gives you a starting point. Personalised nutrition strategies, calorie and macronutrient targets and individual training programmes are available through separate paid app or VIP coaching services, not included in your consultation.</p><p><a style=\"color:#155edb\" href=\"https://elitepocketpt.com/#pricing\">Explore the app</a> · <a style=\"color:#155edb\" href=\"mailto:mike@elitepocketpt.com?subject=Personal%20coaching%20enquiry\">Coaching enquiry</a></p>":""}<p style="margin-top:30px">Coach Mike<br><span style="font-size:14px;color:#536983">M.Sc, PGCE, BA (Hons), SENr</span></p></td></tr><tr><td style="padding:24px 32px;background:#0b1422;color:#bdcde3;font-size:13px;line-height:1.8">Consultation report delivery is independent of newsletter consent.<br>No tracking pixels or marketing redirects are included.<br>Elite Pocket PT · Confidential assessment communication</td></tr></table></td></tr></table></body></html>`;
}

/** Transactional results notice; the worker supplies the integrity-checked attachment. */
export function releasedResultsEmail(report:ReportSnapshot,reportId:string,origin:string) {
  if(report.synthetic!==false||!(/^[a-f0-9-]{36}$/i).test(reportId))throw new Error("Released snapshot required.");
  const site=new URL(origin);
  if(site.username||site.password||site.pathname!=='/'||site.search||site.hash||!(site.protocol==='https:'||(site.protocol==='http:'&&['127.0.0.1','localhost'].includes(site.hostname))))throw new Error("Invalid consultation site origin.");
  return {
    subject:'Your Elite Pocket PT assessment results',
    html:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Your assessment results</title></head><body style="margin:0;background:#e8eef6;font-family:Arial,Helvetica,sans-serif;color:#152236"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="padding:30px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:620px;margin:auto;background:#fff;border-radius:16px;overflow:hidden"><tr><td style="padding:38px 32px;background:#0b1422;color:#fff"><img src="${escape(site.origin)}/elite-pocket-pt-email-logo.png" alt="Elite Pocket PT" width="180"><p style="color:#86b9ff;letter-spacing:2px;font-size:13px">YOUR ASSESSMENT RESULTS</p><h1 style="font-size:32px;line-height:1.2">Your assessment.<br>Your next step.</h1></td></tr><tr><td style="padding:32px;font-size:16px;line-height:1.8"><p>Hello ${escape(report.name)},</p><p>Coach Mike has completed his professional review and released your assessment.</p><p><strong>Your complete professional assessment PDF is attached to this email.</strong> Open the attachment to review your scientific results, interpretation and next steps.</p><p>This report contains your personal assessment information. Please keep it private and share it only with people you choose.</p><p>Contact Coach Mike with any questions about your findings or to discuss a repeat assessment.</p><p>Coach Mike<br><span style="font-size:14px;color:#536983">M.Sc, PGCE, BA (Hons), SENr</span></p></td></tr><tr><td style="padding:24px 32px;background:#0b1422;color:#bdcde3;font-size:13px">Elite Pocket PT · Confidential assessment communication<br>Consultation report delivery is independent of newsletter consent.</td></tr></table></td></tr></table></body></html>`,
    text:`Hello ${report.name},\n\nCoach Mike has reviewed and released your assessment. Your complete professional assessment PDF is attached to this email. Open the attachment to review your scientific results, interpretation and next steps.\n\nThis report contains your personal assessment information. Please keep it private and share it only with people you choose. Contact Coach Mike with questions about your findings or to discuss a repeat assessment.\n\nCoach Mike\nM.Sc, PGCE, BA (Hons), SENr\nElite Pocket PT\nConsultation report delivery is independent of newsletter consent.`,
  };
}

/** Transactional consultation invitation. */
export function renderInvitationEmail(input:{
  token:string;
  finalPriceFils:number;
  expiresAt:string;
}){
  if(!/^[a-f0-9]{64}$/.test(input.token))
    throw new Error('Invalid invitation token');

  const origin='https://www.elitepocketpt.com';
  const link=`${origin}/consultations/register#token=${input.token}`;

  const price=input.finalPriceFils===0?
    'Complimentary — AED 0':
    `AED ${(input.finalPriceFils/100).toFixed(2)}`;

  const expiry=new Date(input.expiresAt).toLocaleString('en-GB',{
    timeZone:'Asia/Dubai',
    day:'numeric',
    month:'long',
    year:'numeric',
    hour:'2-digit',
    minute:'2-digit'
  });

  const subject='Your Elite Pocket PT consultation invitation';

  const html=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;background:#e8eef6;font-family:Arial,sans-serif;color:#152236">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
<tr><td style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"
style="max-width:620px;margin:auto;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="padding:36px 30px;background:#0b1422;color:#ffffff">
<img src="${origin}/elite-pocket-pt-email-logo.png"
alt="Elite Pocket PT" width="180"
style="display:block;width:180px;height:auto">
<p style="color:#77b7ff;font-size:12px;letter-spacing:2px;margin-top:28px">
YOUR PERSONAL INVITATION</p>
<h1 style="font-size:32px;line-height:1.2;margin:14px 0">
Understand your body.<br>Understand your metabolism.</h1>
</td></tr>
<tr><td style="padding:30px;font-size:16px;line-height:1.7">
<p>Hello,</p>
<p>You have been invited to complete an Elite Pocket PT
Body Composition &amp; Metabolic Assessment with Coach Mike.</p>
<p>Your assessment will provide individual insights into your
body composition, resting metabolism and fuel utilisation.</p>
<div style="background:#eef4fc;border-radius:10px;padding:20px;margin:24px 0">
<strong style="font-size:13px;color:#45617e">YOUR CONSULTATION</strong>
<p style="font-size:24px;font-weight:bold;margin:8px 0">
${escape(price)}</p>
<p style="margin:0">Professional assessment and personalised results report.</p>
</div>
<p>Please complete your registration before your assessment.</p>
<p style="margin:28px 0">
<a href="${escape(link)}"
style="display:inline-block;background:#165bd2;color:#ffffff;padding:16px 24px;border-radius:8px;text-decoration:none;font-weight:bold">
Complete your registration</a></p>
<p style="font-size:13px;color:#536983">
Your personal invitation expires on ${escape(expiry)} (Dubai time).
Please do not forward this invitation.</p>
<p>I look forward to seeing you.</p>
<p><strong>Coach Mike</strong><br>
<span style="font-size:14px;color:#536983">
M.Sc, PGCE, BA (Hons), SENr</span></p>
</td></tr>
<tr><td style="padding:22px 30px;background:#0b1422;color:#bdcde3;font-size:13px">
Elite Pocket PT · Body Composition &amp; Metabolic Assessment
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text=`You have been invited to complete an Elite Pocket PT Body Composition & Metabolic Assessment with Coach Mike.

Your consultation: ${price}

Complete your registration:
${link}

Invitation expires: ${expiry} (Dubai time).

Please do not forward your personal invitation.

I look forward to seeing you.

Coach Mike
M.Sc, PGCE, BA (Hons), SENr
Elite Pocket PT`;

  return {subject,html,text};
}
