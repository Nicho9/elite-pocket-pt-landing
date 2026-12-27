import { offers } from "@/lib/commercialOffers";
import { routes } from "@/lib/vipCoaching/intake";
import { barWidth, displayValue, type Comparison, type Report } from "./diary";

export const escapeHtml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const table = 'width="100%" border="0" cellpadding="0" cellspacing="0"';
const layout = 'role="presentation" ' + table;
const cell = "padding:9px 3px;border-bottom:1px solid #dce6f4;font-size:13px";
const blue = "#0756d9";
const teal = "#00897e";
const muted = "#465c79";

function comparison(title: string, rows: (Comparison & {unit?: string})[]) {
  const max = Math.max(...rows.flatMap(row => row.values.map(n => n ?? 0)));
  // Coloured table cells work without SVG, CSS layout support or remote chart images.
  return (title ? `<h3 style="margin:21px 0 10px;font-size:17px">${title}</h3>` : "") + rows.map(row =>
    `<table ${layout} style="margin:0 0 10px;font-size:13px">` +
    (rows.length > 1 ? `<tr><td colspan="3"><b>${escapeHtml(row.label)}</b></td></tr>` : "") +
    row.values.map((n, i) => {
      const width = barWidth(n ?? 0, max);
      const bar = width ? `<td width="${width}%" height="9" bgcolor="${i ? teal : blue}" style="font-size:1px;line-height:9px">&nbsp;</td>` : "";
      const rest = width < 100 ? `<td width="${100 - width}%" height="9" bgcolor="#e6edf8" style="font-size:1px;line-height:9px">&nbsp;</td>` : "";
      return `<tr><td width="47" style="color:${muted}">Day ${i+1}</td>
        <td><table ${layout} aria-hidden="true"><tr>${bar}${rest}</tr></table></td>
        <td align="right" width="83">${displayValue(n)}${n === null ? "" : " " + (row.unit ?? "g")}</td></tr>`;
    }).join("") + "</table>"
  ).join("");
}

function panel(title: string, body: string, dark = false) {
  return `<tr><td style="padding:0 8px 14px">
    <table ${layout}><tr><td bgcolor="${dark ? "#092e78" : "#ffffff"}" style="border-radius:18px;padding:20px 5%;color:${dark ? "#ffffff" : "#0a1835"};font:15px/1.52 Arial,sans-serif">
    <h2 style="font-size:21px;line-height:1.2;letter-spacing:-0.5px;margin:0 0 14px">${title}</h2>
    ${body}</td></tr></table></td></tr>`;
}

function header(names: string[], left = 1) {
  return `<thead><tr bgcolor="#eff4fb">${names.map((name, i) =>
    `<th scope="col" align="${i < left ? "left" : "right"}" style="${cell};color:${muted};font-size:12px">${name}</th>`
  ).join("")}</tr></thead>`;
}

export function renderReportEmail(r: Report, site: string) {
  const [intro, ...observations] = r.sections;
  const [energy, protein] = r.nutrients;
  const stats = [
    [displayValue(energy.average), "kcal per day"],
    [displayValue(protein.average) + " g", "protein per day"],
    [r.activity.length ? r.minutes + " min" : "—", "exercise logged"],
  ].map(([value, label]) => `<td width="33%" valign="top" style="font-size:12px;color:${muted}">
    <b style="font-size:19px;letter-spacing:-0.5px;color:${blue}">${value}</b><br>${label}</td>`).join("");
  const nutrition = r.nutrients.map(row =>
    `<tr><th scope="row" align="left" style="${cell}">${escapeHtml(row.label)} <small>${row.unit}</small></th>
    ${row.values.map(n => `<td align="right" style="${cell}">${displayValue(n)}</td>`).join("")}
    <td align="right" style="${cell};color:${blue}"><b>${displayValue(row.average)}</b></td></tr>`
  ).join("");
  const activity = r.dates.map((_, i) => {
    const day = `<th scope="row" align="left" style="${cell}">Day&nbsp;${i+1}</th>`;
    const workouts = r.activity.filter(w => w.day === i);
    if (!workouts.length) return `<tr>${day}<td colspan="3" style="${cell}">No workout logged</td></tr>`;
    return workouts.map(w => `<tr>${day}<td style="${cell};word-break:break-word">${escapeHtml(w.title)} · ${escapeHtml(w.time)}</td>
      <td align="right" style="${cell}">${w.minutes}</td><td align="right" style="${cell};color:${blue}">${w.rpe}/10</td></tr>`).join("");
  }).join("");
  const links = [
    [routes.apply, offers.vip.name + " · check availability"],
    ["/#get-started", offers.membership.name],
    [offers.challenge.detailsPath, offers.challenge.name],
  ].map(([path, label]) => `<p style="margin:10px 0"><a style="font-weight:bold;color:${blue}" href="${escapeHtml(site + path)}">${escapeHtml(label)} →</a></p>`).join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="background:#eff4fb;margin:0;padding:0">
  <table ${layout} bgcolor="#eff4fb"><tr><td align="center">
  <!--[if mso]><table role="presentation" width="640"><tr><td><![endif]-->
  <table ${layout} style="max-width:640px;word-wrap:break-word">
    <tr><td style="padding:0 0 14px"><table ${layout}><tr><td bgcolor="#0946ae" style="padding:24px 6%;border-radius:0 0 24px 24px;color:white;font:14px/1.5 Arial,sans-serif;background-color:#0946ae;background-image:linear-gradient(115deg,#082567,#105cd8)">
      <img src="${escapeHtml(site)}/app-tutorials-logo.png" width="60" height="40" style="vertical-align:middle" alt="">
      <strong style="font-size:19px">Elite Pocket PT</strong>
      <p style="margin:18px 0 7px;letter-spacing:1px;font-size:11px">48-HOUR NUTRITION &amp; EXERCISE ANALYSIS</p>
      <h1 style="margin:0 0 9px;font-size:31px;line-height:1.1;letter-spacing:-1px">${escapeHtml(r.title)}</h1>
      ${escapeHtml(r.dates.join(" – "))} · ${escapeHtml(r.goal)}
    </td></tr></table></td></tr>
    ${panel("Executive summary", `<table ${layout}><tr>${stats}</tr></table><p style="margin:15px 0 0">${escapeHtml(intro.body)}</p>`)}
    ${panel("Your nutrition", `<table ${table} aria-label="Daily nutrition and averages">${header(["Nutrient","Day 1","Day 2","Average"])}<tbody>${nutrition}</tbody></table>
      ${r.nutrients.some(n => n.average === null) ? "<small>— indicates incomplete nutrient data.</small>" : ""}
      ${comparison("Energy intake", [energy])}${comparison("Macronutrients", r.nutrients.slice(1,4))}`)}
    ${r.protein.length ? panel("Protein by meal", comparison("", r.protein) +
      "<small>Totals combine entries of the same meal type. A dash means no entry was logged.</small>") : ""}
    ${panel("Exercise and activity", `<table ${table} aria-label="Recorded exercise">${header(["Day","Activity","Minutes","Effort"], 2)}<tbody>${activity}</tbody></table>`)}
    ${panel("Your coaching observations", observations.map(note =>
      `<h3 style="color:#0a489f;font-size:16px;margin:18px 0 5px">${escapeHtml(note.heading)}</h3><p style="margin:0">${escapeHtml(note.body)}</p>`).join(""))}
    ${panel("What to try next", `<strong style="color:#b7dcff;font-size:12px;letter-spacing:1px">YOUR THREE PRIORITIES</strong>
      <ol style="padding-left:21px;margin-bottom:0">${r.actions.map(a => `<li style="margin:12px 0">${escapeHtml(a)}</li>`).join("")}</ol>`, true)}
    <tr><td style="padding:0 20px 20px;color:${muted};font:13px/1.5 Arial,sans-serif">Automated educational analysis using Coach Mike’s approach. Two days of entries cannot establish your usual intake or progress. This is not a medical assessment.</td></tr>
    ${panel("Three ways to work with EPPT", links)}
  </table>
  <!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table></body></html>`;
}
