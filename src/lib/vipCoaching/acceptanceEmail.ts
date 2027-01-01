import "server-only";

export const acceptanceSubject = "You’ve been accepted for VIP Coaching with Coach Mike";
const preview = "Your place is reserved for 48 hours. I’ll send your Zoom booking link within 24 hours of payment.";
const introduction = "I’ve read your application and I’m delighted to offer you one of my 10 VIP Coaching places. I’m looking forward to working with you.";
const benefits = [
  ["Individual training programme", "I’ll build your sessions around your goals, experience, schedule and available equipment."],
  ["Personal nutrition plan", "We’ll work with your food preferences and routine so you can put the plan into practice."],
  ["Two private calls each month", "We’ll review your progress together and adjust your training and nutrition as you go."],
  ["Full Elite Pocket PT membership", "Use the app to log your workouts and meals, track progress and see your weekly coaching feedback."],
];
const price = "$199 USD per month";
const promotion = "Have a promotion code? Enter it at Stripe Checkout. Your subscription renews monthly at the price shown there until you cancel.";
const button = "Secure my VIP place";
const after = "Once your payment is verified, we’ll activate your VIP membership and email you sign-in instructions. Download Elite Pocket PT from the App Store or Google Play and log in with your application email. Your membership is included. You won’t need to buy another subscription.";
const zoom = "Within 24 hours of payment, I’ll personally send you a link to book your first one-to-one Zoom call.";
const plan = "We’ll talk through your goals, training history and daily routine before I put your plan together.";
const questions = "Any questions? Reply to this email and I’ll get back to you personally.";
const clock = new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Dubai",dateStyle:"long",timeStyle:"short",hourCycle:"h23"});
const escapeHtml = (v:string) => v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
  .replaceAll('"',"&quot;").replaceAll("'","&#39;");
const img = (file:string) => "https://www.elitepocketpt.com/_next/image?url=%2Fhero%2F"+file+"&amp;w=640&amp;q=75";
const table = 'role="presentation" border="0" cellspacing="0" cellpadding="0" width="100%"';
const body = "font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:1.52;color:#14243c";
const title = "font-size:25px;letter-spacing:-.7px;line-height:1.2;margin:0";
const label = "font-weight:bold;font-size:11px;letter-spacing:1.9px";
const screen = (file:string,alt:string) => `<td width="40%" valign="top"><div class="pair" style="overflow:hidden;max-height:345px"><img alt="${alt}" src="${img(file)}" width="230" style="width:100%;display:block;box-sizing:border-box;border:3px solid #112544;border-bottom:none;border-radius:19px 19px 0 0;box-shadow:0 4px 14px #0c26442a"></div></td>`;

export function acceptanceEmail(name:string|null|undefined, deadline:string, url:string) {
  const first = name?.replace(/[\p{Cc}\p{Z}]+/gu," ").trim().split(/\s+/u)[0];
  const greeting = first && /\p{L}/u.test(first) && !/[<>@:/\\]/.test(first) ? "Hi "+first+"," : "Hi there,";
  const end = Date.parse(deadline);
  const timing = `Your 48-hour reservation ends on ${clock.format(end)} Dubai time (UTC+4). Open Checkout by ${clock.format(end-31*60000)} Dubai time (UTC+4) to allow time for payment.`;
  const text = [
    "ELITE POCKET PT    VIP COACHING","APPLICATION ACCEPTED","Welcome to VIP Coaching\nWith Coach Mike",
    greeting,introduction,"What you’ll receive",...benefits.map(([heading,copy],i)=>`0${i+1} — ${heading}\n${copy}`),
    "YOUR PRIVATE INVITATION",price,promotion,button+" →\n"+url,timing,"What happens after payment?",after,zoom,plan,questions,
    "Coach Mike\nFounder, Elite Pocket PT","Look better now. Feel better now. Be independent for longer.",
  ].join("\n\n");

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${acceptanceSubject}</title>
<style>
body,table,td{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table{border-collapse:collapse;mso-table-lspace:0;mso-table-rspace:0}
@media(max-width:640px){.pair{max-height:calc(64vw - 20px)!important}.shot{max-height:46vw!important}}
@media(max-width:540px){
.body{font-size:16px!important}.nav{font-size:12px!important;letter-spacing:1px!important;padding:15px 5%!important}
.tag{font-size:10px!important;letter-spacing:1px!important}.hero{font-size:7.1vw!important;letter-spacing:-1px!important}
.subtitle{font-size:13px!important;padding-top:14px!important}.accept{padding-bottom:10px!important}.rule{height:3px!important}
.rulebox{padding-bottom:12px!important}.shot{max-height:48.67vw!important}.shot img,.pair img{border-width:2px!important}
.pair img{border-radius:13px 13px 0 0!important}.num{padding-right:10px!important}.price{font-size:22px!important}
.note{font-size:13px!important}.heading{font-size:23px!important}.foot{font-size:12px!important}}
@media(max-width:350px){.tag{letter-spacing:.5px!important}.cta{font-size:16px!important}}
</style></head><body style="margin:0;padding:0;background-color:#e9eef6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preview}</div>
<table ${table} bgcolor="#e9eef6"><tr><td align="center">
<!--[if mso]><table role="presentation" width="640"><tr><td><![endif]-->
<table ${table} bgcolor="#ffffff" style="width:100%;max-width:640px;text-align:left;font-family:Arial,Helvetica,sans-serif">
<tr><td class="nav" bgcolor="#081932" style="padding:19px 6%;font-size:14px;line-height:1.52;font-weight:900;letter-spacing:1.4px;color:#ffffff">
<table ${table}><tr><td style="font:inherit;color:#ffffff">ELITE <b style="color:#7dafff">POCKET</b> PT</td><td class="tag" align="right" style="font-size:11px;font-weight:bold;color:#a5c7ff">VIP COACHING</td></tr></table></td></tr>
<tr><td bgcolor="#0f294b" style="background-color:#0f294b;background-image:linear-gradient(120deg,#0c2244 15%,#1148b1 100%)">
<table ${table} style="table-layout:fixed"><tr><td width="59%" valign="middle">
<table ${table}><tr><td style="padding:12px 4% 12px 10%">
<div class="rulebox" style="padding-bottom:20px"><div class="rule" style="width:34px;height:4px;background-color:#467fff;font-size:1px;line-height:1px">&nbsp;</div></div>
<div class="tag accept" style="${label};color:#a9cdff;line-height:1.52;padding-bottom:16px">APPLICATION ACCEPTED</div>
<h1 class="hero" style="font:bold 43px/1.04 Arial,Helvetica,sans-serif;color:#ffffff;letter-spacing:-1.7px;margin:0">Welcome to<br>VIP Coaching</h1>
<div class="subtitle" style="padding-top:22px;line-height:1.52;color:#d9eaff;font-size:16px">With Coach Mike</div>
</td></tr></table></td><td width="41%" valign="top"><table ${table}><tr><td style="padding:13% 14% 0 1%"><div class="shot" style="max-height:276px;overflow:hidden"><img width="223" alt="Elite Pocket PT My Day dashboard" src="${img("Home-PageV2.PNG")}" style="display:block;width:100%;box-sizing:border-box;border:4px solid #081627;border-bottom:none;border-radius:18px 18px 0 0;box-shadow:0 0 0 1px #ffffff80;color:#ffffff"></div></td></tr></table></td></tr></table>
</td></tr>
<tr><td class="body" style="${body};padding:29px 6% 10px"><strong>${escapeHtml(greeting)}</strong><p style="margin:8px 0 0;color:#354762">${introduction}</p></td></tr>
<tr><td class="body" style="${body};padding:22px 6%"><h2 class="heading" style="${title}">What you’ll receive</h2>
<table ${table}>${benefits.map(([heading,copy],i)=>{
    const row = i===benefits.length-1 ? "padding-bottom:0" : "padding-bottom:16px;border-bottom:1px solid #e1e8f1";
    return `<tr><td valign="top" width="1%" class="num" style="${row};padding-top:19px;padding-right:14px;font-size:13px;font-weight:bold;color:#1759cc;line-height:1.52">0${i+1}</td><td valign="top" style="${row};padding-top:16px;color:#14243c;line-height:1.52"><h3 style="margin:0;font-size:17px;letter-spacing:-.25px">${heading}</h3><p style="margin:3px 0 0;color:#354762;font-size:16px">${copy}</p></td></tr>`;
  }).join("")}</table></td></tr>
<tr><td bgcolor="#e7effd" style="padding:20px 5% 0"><table ${table} style="table-layout:fixed"><tr><td width="7%"></td>${screen("health-dashboardV2.png","Health dashboard")}<td width="6%"></td>${screen("nutrition-pageV2.png","Daily Nutrition")}<td width="7%"></td></tr></table></td></tr>
<tr><td style="padding:24px 5% 8px"><table ${table} style="border-collapse:separate"><tr><td bgcolor="#091c38" align="center" style="border-radius:15px;background-color:#091c38;color:#ffffff;padding:26px 5.5556%;line-height:1.52">
<div class="tag" style="${label};color:#9ec5ff;padding-bottom:9px">YOUR PRIVATE INVITATION</div>
<h2 class="price" style="${title};font-size:26px;color:#ffffff">${price}</h2>
<p class="note" style="color:#d2e2f8;font-size:14px;margin:8px 0 0">${promotion}</p>
<table ${table} style="border-collapse:separate"><tr><td style="padding:17px 0 6px"><table ${table} style="border-collapse:separate"><tr><td bgcolor="#2164ed" align="center" style="border-radius:9px;background-color:#2164ed;mso-padding-alt:17px"><a class="cta" href="${escapeHtml(url)}" style="display:block;padding:17px 6px;color:#ffffff;font:bold 18px/21px Arial,Helvetica,sans-serif;text-decoration:none">${button} &nbsp; →</a></td></tr></table></td></tr></table>
<p class="note" style="color:#d2e2f8;font-size:14px;margin:8px 0 0">${timing}</p></td></tr></table></td></tr>
<tr><td class="body" style="${body};padding:22px 6%"><h2 class="heading" style="${title}">What happens after payment?</h2>
<p style="margin:8px 0 0;color:#354762">${after}</p>
<div style="margin:22px 0;border-left:4px solid #2265e5;padding:1px 0 3px 17px"><strong style="color:#174faa">${zoom}</strong><p style="margin:8px 0 0;color:#354762">${plan}</p></div>
<p style="margin:0;color:#354762">${questions}</p><div style="margin-top:22px"><strong>Coach Mike</strong><br><small>Founder, Elite Pocket PT</small></div>
</td></tr><tr><td class="foot" bgcolor="#081932" style="padding:22px 6%;font-size:14px;line-height:1.52;color:#ffffff">Look better now. Feel better now. <b style="color:#8dbbff">Be independent for longer.</b></td></tr>
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  return {html,text,subject:acceptanceSubject};
}
