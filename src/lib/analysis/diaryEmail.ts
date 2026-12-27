import { escapeHtml } from "./reportEmail";

const layout = 'role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"';

// Use the early-access email masthead and the consultation invitation's
// table layout. Initial access, verification and resuming share one link.
export function renderDiaryEmail(site: string, accessToken?: string) {
  const access = accessToken !== undefined;
  const diary = site + "/48-hour-analysis/diary";
  const href = escapeHtml(access ? diary + "#access=" + accessToken : diary);
  const title = access ? "Your diary is ready" : "Your two days are in";
  const preview = access
    ? "Start or resume your 48-hour diary. Your private link is valid for 30 minutes."
    : "Thanks for completing your diary. Expect your personalised report within 24 hours.";
  const message = access
    ? "Use this link to start your 48-hour diary or pick up where you left off. Log your meals and workouts as they happen, just as you would on a normal day."
    : "Thank you for sharing how you ate and trained. Your diary is now closed for editing. We’ll email your personalised report <strong>within 24 hours</strong>, with three practical steps you can try next.";
  const note = access
    ? "<strong>For your privacy</strong><br>This link works once and expires in 30 minutes. Keep it to yourself. If you didn’t request it, you can ignore this email."
    : "<strong>Nothing else to submit</strong><br>You can view your assessment on the device you used to submit it. If your report hasn’t arrived after 24 hours, check your spam folder.";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${title} | Elite Pocket PT</title>
  <style>
    body, table, td, p, a { -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
    table, td { mso-table-lspace:0pt; mso-table-rspace:0pt; }
    @media only screen and (max-width: 520px) {
      .outer { padding:0 !important; }
      .card { border-radius:0 !important; }
      .content { padding:26px 20px !important; }
      .heading { font-size:29px !important; }
      .signature { padding:18px 20px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#edf3fb;color:#0b1422;font-family:Arial,Helvetica,sans-serif">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preview}</div>
  <table ${layout} bgcolor="#edf3fb">
    <tr><td class="outer" align="center" style="padding:28px 12px">
      <!--[if mso]><table role="presentation" width="620" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
      <table ${layout} class="card" bgcolor="#ffffff" style="max-width:620px;margin:0 auto;border-radius:20px;overflow:hidden">
        <tr><td bgcolor="#05070d" style="border-bottom:4px solid #1264ff">
          <img src="${escapeHtml(site)}/elite-pocket-pt-email-logo.png?v=2" alt="Elite Pocket PT" width="620"
            style="display:block;width:100%;max-width:620px;height:auto;border:0;color:#fff;font-size:20px">
        </td></tr>
        <tr><td class="content" style="padding:32px 38px;font-family:Arial,Helvetica,sans-serif">
          <p style="margin:0 0 10px;color:#0757d6;font-weight:bold;font-size:12px;line-height:18px;letter-spacing:1.6px">48-HOUR ANALYSIS &nbsp;·&nbsp; ${access ? "PRIVATE ACCESS" : "SUBMITTED"}</p>
          <h1 class="heading" style="margin:0 0 14px;font-size:35px;line-height:1.15;letter-spacing:-1px;color:#0b1422">${title}</h1>
          <p style="margin:0 0 22px;color:#30425b;font-size:17px;line-height:26px">${message}</p>
          <table ${layout}><tr><td align="center" bgcolor="#095be7" style="border-radius:10px;mso-padding-alt:16px 12px">
            <a href="${href}" style="display:block;padding:16px 12px;color:#fff;text-decoration:none;font:bold 17px/22px Arial,Helvetica,sans-serif">${access ? "Open my diary" : "View my assessment"} &nbsp;→</a>
          </td></tr></table>
          <p style="margin:22px 0 0;font-size:14px;line-height:22px;color:#405575">${note}</p>
        </td></tr>
        <tr><td class="signature" bgcolor="#0b162c" style="padding:20px 38px">
          <table ${layout}><tr>
            <td width="62" valign="middle"><img src="${escapeHtml(site)}/hero/coach-mike-outside-gym.jpg" alt="" width="46" style="display:block;border:0;width:46px;height:auto;border-radius:10px"></td>
            <td valign="middle" style="font:14px/21px Arial,Helvetica,sans-serif;color:#c7d9f5">
              <strong style="color:#fff;font-size:16px">Coach Mike Nicholson</strong><br>Founder and creator of Elite Pocket PT
            </td>
          </tr></table>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}
