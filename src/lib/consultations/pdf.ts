import {jsPDF} from "jspdf";
import type {ReportSnapshot} from "./reportTypes";
import {display,references} from "./science";
import {deviceFields,skinfoldSites,consultationService} from "./contracts";
import {reportLogoPath,massLabel,minutesLabel,metabolicComparisonChart,rerReference} from "./reportPresentation";
type RGB=[number,number,number];
const navy:RGB=[10,20,35],blue:RGB=[21,94,219],cyan:RGB=[70,190,210],ink:RGB=[26,43,63],muted:RGB=[77,98,123],pale:RGB=[239,245,252];
const clean=(s:string)=>s.replace(/[–—‑]/g,"-").replace(/VO₂/g,"VO2").replace(/VCO₂/g,"VCO2").replace(/CO₂/g,"CO2").replace(/O₂/g,"O2");
export type PdfAssets={fontBase64:string;logoDataUrl:string};
/** Shared designed renderer; callers supply only an approved projection or fictional preview. */
function renderPdf(r:ReportSnapshot,assets:PdfAssets,snapshotHash?:string):Uint8Array {
  const doc=new jsPDF({unit:"mm",format:"a4",compress:true});doc.addFileToVFS("Geist-Regular.ttf",assets.fontBase64);doc.addFont("Geist-Regular.ttf","Geist","normal");doc.setFont("Geist","normal");
  if(snapshotHash){doc.setFileId(snapshotHash.slice(0,32).toUpperCase());doc.setCreationDate(`D:${r.assessedOn.replaceAll('-','')}000000+00'00'`);}
  doc.setProperties({title:r.synthetic?"Elite Pocket PT - Synthetic Consultation Assessment":"Elite Pocket PT - Consultation Assessment",subject:r.synthetic?"Synthetic sample. Not a genuine client report.":"Confidential approved assessment",author:"Elite Pocket PT",creator:"Elite Pocket PT consultation report renderer"});
  let y=0;let first=true;const W=174,M=18;
  const text=(s:string,x:number,top:number,size=10,color:RGB=ink)=>{doc.setFontSize(size);doc.setTextColor(...color);doc.text(clean(s),x,top);};
  function page(title:string,kicker:string){if(!first)doc.addPage();first=false;doc.setFillColor(255,255,255);doc.rect(0,0,210,297,"F");doc.setFillColor(...navy);doc.rect(0,0,210,20,"F");text("ELITE POCKET PT",M,12,10,[255,255,255]);text(r.synthetic?"SYNTHETIC SAMPLE":"PRIVATE ASSESSMENT",145,12,8,[137,207,240]);text(kicker.toUpperCase(),M,34,9,blue);text(title,M,48,24);doc.setDrawColor(216,228,242);doc.line(M,55,192,55);y=66;}
  function ensure(h:number){if(y+h>270)page("Assessment continued",r.synthetic?"Synthetic sample · continued":"Approved assessment · continued");}
  function para(s:string,size=10){const lines=doc.setFontSize(size).splitTextToSize(clean(s),W) as string[];for(const line of lines){ensure(6);text(line,M,y,size,muted);y+=5.5;}y+=5;}
  function heading(s:string){ensure(18);text(s,M,y,14,ink);y+=10;}
  function note(s:string){const lines=doc.setFontSize(9).splitTextToSize(clean(s),W-12) as string[];const h=lines.length*4.7+12;ensure(h+6);doc.setFillColor(...pale);doc.roundedRect(M,y-4,W,h,2,2,"F");for(const line of lines){text(line,M+6,y+3,9,muted);y+=4.7;}y+=15;}
  function metrics(items:{label:string;value:string;kind:string}[]){const cols=3,gap=5,width=(W-2*gap)/3;for(let i=0;i<items.length;i+=cols){ensure(42);items.slice(i,i+cols).forEach((item,j)=>{const x=M+j*(width+gap);doc.setFillColor(...pale);doc.roundedRect(x,y-3,width,35,2,2,"F");text(item.label,x+5,y+5,8,muted);text(item.value,x+5,y+17,17,blue);text(item.kind,x+5,y+25,7.5,muted);});y+=42;}}
  function row(label:string,value:string,spacing=10){ensure(spacing);text(label,M,y,9,muted);text(value,118,y,9,ink);doc.setDrawColor(225,233,242);doc.line(M,y+3,192,y+3);y+=spacing;}
  function compositionChart(fatKg:number,fatFreeKg:number,weightKg:number){
    heading("Your body composition");
    text(`Estimated fat mass  ${massLabel(fatKg)}`,M,y,9,blue);
    text(`Fat-free mass  ${massLabel(fatFreeKg)}`,106,y,9,muted);y+=7;
    doc.setFillColor(...blue);doc.rect(M,y,W*fatKg/weightKg,10,"F");
    doc.setFillColor(113,163,187);doc.rect(M+W*fatKg/weightKg,y,W*fatFreeKg/weightKg,10,"F");
    y+=17; text(`Total bodyweight: ${massLabel(weightKg)}`,M,y,8,muted);y+=13;
  }
  function energyChart(){
    const chart=metabolicComparisonChart(r),left=91,width=80,top=y+11,rowHeight=14,bottom=top+rowHeight*(chart.rows.length-1)+8;
    text("Resting energy comparison",M,y,13,ink);text("kcal/day",173,y,8,muted);
    chart.ticks.forEach(tick=>{const x=left+tick/chart.maximum*width;doc.setDrawColor(221,230,240);doc.setLineWidth(.2);doc.line(x,top-6,x,bottom);doc.setFontSize(7);doc.setTextColor(...muted);doc.text(display(tick,0),x,bottom+5,{align:"center"});});
    chart.rows.forEach((item,index)=>{const cy=top+index*rowHeight;
      text(item.label,M,cy,9,ink);text(item.kind,M,cy+5,7,muted);
      if(item.fraction!==null){const x=left+item.fraction*width;doc.setFillColor(...(item.measured?blue:muted));if(item.measured)doc.rect(x-1.5,cy-1.5,3,3,"F");else doc.circle(x,cy,1.4,"F");}
      doc.setFontSize(9);doc.setTextColor(...(item.measured?blue:ink));doc.text(item.value===null?"Unverified":display(item.value,0),192,cy+1,{align:"right"});
    });
    doc.setDrawColor(...muted);doc.line(left,bottom,left+width,bottom);
    y=bottom+10;doc.setFillColor(...blue);doc.rect(M,y-2,2.3,2.3,"F");text("Device estimate",M+5,y,7.5,muted);doc.setFillColor(...muted);doc.circle(64,y-1,1.2,"F");text("Population prediction",69,y,7.5,muted);text("Common zero-based scale",143,y,7.5,muted);y+=8;
  }
  function rerChart(){
    const scale=rerReference(r.device.rer),left=M+5,width=W-10;
    heading("Respiratory exchange ratio");
    text(`Individual result: ${scale.label}`,M,y,11,blue);y+=13;
    doc.setDrawColor(139,165,187);doc.setLineWidth(1);doc.line(left,y,left+width,y);doc.setLineWidth(.2);
    scale.ticks.forEach(tick=>{const x=left+(tick-.7)/.3*width;doc.setDrawColor(...muted);doc.line(x,y-2,x,y+3);doc.setFontSize(8);doc.setTextColor(...muted);doc.text(tick.toFixed(2),x,y+9,{align:"center"});});
    if(scale.fraction!==null){const x=left+scale.fraction*width;doc.setFillColor(...blue);doc.circle(x,y,2.2,"F");doc.setDrawColor(...blue);doc.line(x,y-3,x,y-8);doc.setFontSize(9);doc.setTextColor(...blue);doc.text(scale.label,x,y-10,{align:"center"});}
    y+=19;text("Fat oxidation reference",left,y,8,muted);doc.setFontSize(8);doc.text("Carbohydrate oxidation reference",left+width,y,{align:"right"});y+=13;
    if(scale.fraction===null)para(r.device.rer===null?"No RER result is available.":"The reported result is outside the displayed reference interval; it has not been clamped.",9);
  }
  const b=r.body.value,skinfold=r.skinfold.value;
  // Cover: deliberately designed, not a print stylesheet.
  first=false;doc.setFillColor(8,10,13);doc.rect(0,0,210,297,"F");
  const logo=doc.getImageProperties(assets.logoDataUrl);doc.addImage(assets.logoDataUrl,"PNG",M,22,126,126*logo.height/logo.width);
  text("YOUR INDIVIDUAL ASSESSMENT",M,88,9,[137,207,240]);
  text("Body composition",M,111,32,[245,249,255]);text("& metabolic",M,125,32,[245,249,255]);text("assessment",M,139,32,[245,249,255]);
  doc.setFillColor(...cyan);doc.rect(M,151,24,.8,"F");text("Measure. Understand. Take your next step.",M,166,11,[181,202,228]);
  text(r.name,M,201,24,[255,255,255]);text(`Assessment date  /  ${r.assessedOn}`,M,213,10,[181,202,228]);
  doc.setDrawColor(48,65,84);doc.line(M,231,192,231);text("Coach Mike",M,246,14,[255,255,255]);text("M.Sc, PGCE, BA (Hons), SENr",M,256,9,[181,202,228]);text(r.synthetic?"ILLUSTRATIVE REPORT - FICTIONAL ASSESSMENT":"CONFIDENTIAL - APPROVED ASSESSMENT",M,271,8,[110,218,231]);
  page("Your assessment at a glance","Executive assessment summary");para("Your measurements, resting energy results and professional interpretation, brought together in one assessment."+(r.synthetic?" This illustrative report uses fictional results throughout.":" This report presents the assessment reviewed and approved by Coach Mike."));
  metrics([{label:"Bodyweight",value:`${display(r.raw.weightKg)} kg`,kind:r.synthetic?"Measured input - synthetic":"Measured input"},{label:"Estimated body fat",value:b?`${display(b.bodyFatPercent)}%`:"Unavailable",kind:"JP7 + Siri estimate"},{label:"Sum of skinfolds",value:skinfold?`${display(skinfold.sumMm)} mm`:"Incomplete",kind:"Independent measurement"},{label:"Resting energy",value:r.rmr.value===null?"Unverified":`${display(r.rmr.value,0)} kcal/day`,kind:r.synthetic?"Device-derived - synthetic":"Device estimate"},{label:"Fat mass",value:b?`${display(b.fatKg)} kg`:"Unavailable",kind:"Skinfold-derived estimate"},{label:"Fat-free mass",value:b?`${display(b.fatFreeKg)} kg`:"Unavailable",kind:"Not skeletal muscle mass"}]);
  heading("The person behind the measurements");para([r.profile.occupation,r.profile.activity,r.profile.training?`Training: ${r.profile.training}`:"",r.profile.goals.length?`Goals: ${r.profile.goals.join(", ")}`:""].filter(Boolean).join(". ")||"Lifestyle and goals were not provided for this assessment.");note("A useful assessment connects measurements with context. Estimated values are not diagnoses, and a single visit cannot establish a long-term trend. Your coach reviews validity before a report is released.");
  heading("Included in the service");para("AED 499 standard consultation. A 40-minute individual appointment including a planned 30-minute Calibre recording, seven-site skinfold assessment, professional interpretation of findings, private online results, a professional PDF and a personalised results email. Preparation and pre-test rest are arranged separately.");
  page("Beyond bodyweight","Body composition");metrics([{label:"Fat mass",value:b?`${display(b.fatKg)} kg`:"Unavailable",kind:"Estimated from skinfolds"},{label:"Fat-free mass",value:b?`${display(b.fatFreeKg)} kg`:"Unavailable",kind:"Not skeletal muscle mass"},{label:"Body density",value:display(b?.density,5),kind:"Predicted g/cm3"}]);
  if(b){compositionChart(b.fatKg,b.fatFreeKg,r.raw.weightKg!);}row("Height",`${display(r.raw.heightCm)} cm`);row("Waist / hip circumference",`${display(r.raw.waistCm)} / ${display(r.raw.hipCm)} cm`);row("BMI",`${display(b?.bmi)} kg/m2`);row("Fat mass index",`${display(b?.fmi)} kg/m2`);row("Fat-free mass index",`${display(b?.ffmi)} kg/m2`);row("Waist-to-hip ratio",display(b?.waistHip,2));row("Waist-to-height ratio",display(b?.waistHeight,2));
  note("Skinfold-derived body fat is an estimate. Fat-free mass includes water, organs, bone and other non-fat tissues; it is not a direct measure of skeletal muscle. Differences in technique and equation applicability affect interpretation.");for(const error of r.body.errors)para(error,9);
  page("The seven-site measurement record","Raw observations & repeatability");para("Every raw reading is retained. The sum of seven representative readings is displayed independently of estimated body fat, supporting compatible longitudinal comparisons.");
  text("SITE",M,y,8,blue);text("RAW READINGS (mm)",73,y,8,blue);text("SELECTED (mm)",154,y,8,blue);y+=10;
  for(const site of skinfoldSites){const readings=r.raw.skinfolds[site].map(v=>v===null?"Missing":String(v)).join(" / ");const lines=doc.setFontSize(9).splitTextToSize(readings,75) as string[];ensure(Math.max(12,lines.length*5+5));text(site.charAt(0).toUpperCase()+site.slice(1),M,y,10);doc.text(lines,73,y);text(display(skinfold?.representatives[site]),158,y,10,blue);y+=Math.max(12,lines.length*5+5);}
  y+=8;metrics([{label:"Sum of seven skinfolds",value:skinfold?`${display(skinfold.sumMm)} mm`:"Incomplete",kind:"Track independently"},{label:"Equation age",value:`${display(r.raw.age,0)} years`,kind:"Age at assessment"},{label:"Equation classification",value:r.raw.sex??"Missing",kind:"Selected equation"}]);note("Two initial readings are taken at each site. Readings more than 2 mm apart require repeating; the closest acceptable pair is averaged. Ambiguous pairs or no acceptable pair require another measurement. Protocol status and method identifiers are documented in the technical appendix.");
  page("Resting energy, in context","Metabolic assessment");metrics([{label:"RMR estimate",value:r.rmr.value===null?"Unverified":`${display(r.rmr.value,0)} kcal/day`,kind:"Selected kcal/min x 1440"},{label:"Actual recording",value:minutesLabel(r.quality.actualSeconds),kind:"Independent of appointment"},{label:"Selected analysis",value:r.quality.startSeconds!==null&&r.quality.endSeconds!==null?minutesLabel(r.quality.endSeconds-r.quality.startSeconds):"Unavailable",kind:"Reviewed analysis period"}]);
  if(r.quality.startSeconds!==null&&r.quality.endSeconds!==null){text(`Analysis interval: ${minutesLabel(r.quality.startSeconds)} to ${minutesLabel(r.quality.endSeconds)} from recording start`,M,y,8,muted);y+=13;}
  energyChart();
  text("Measured minus predicted: signed / absolute / percentage",M,y,8,blue);y+=6;
  for(const c of r.comparisons)row(({mifflin:"Mifflin-St Jeor",harris:"Revised Harris-Benedict",cunningham:"Cunningham"})[c.name]??c.name,c.difference?`${c.difference.signed>0?"+":""}${display(c.difference.signed,0)} / ${display(c.difference.absolute,0)} kcal/day / ${c.difference.percentage>0?"+":""}${display(c.difference.percentage)}%`:"Unavailable");
  note("Percentage difference uses the prediction as denominator. BMR, REE and an operationally measured RMR are related but distinct constructs. Prediction differences do not diagnose metabolic damage, dysfunction, adaptation or disease. Cunningham uses estimated FFM as a lean-mass proxy.");for(const e of r.rmr.errors)para(e,9);
  page("A snapshot of resting fuel use","Metabolic fuel utilisation");metrics([{label:"Average RER",value:display(r.device.rer,2),kind:"Device-reported"},{label:"Fat utilisation",value:`${display(r.device.fatPercent)}%`,kind:"Device-reported - unchanged"},{label:"Carbohydrate utilisation",value:`${display(r.device.carbPercent)}%`,kind:"Device-reported - unchanged"}]);
  rerChart();
  para("RER describes the relationship between carbon dioxide output and oxygen uptake. These reference points illustrate substrate use under appropriate conditions; they are not a diagnostic score or a target to optimise.");row("Total fat utilisation",`${display(r.device.fatKcal)} kcal`);row("Total carbohydrate utilisation",`${display(r.device.carbKcal)} kcal`);row("Peak fat / carbohydrate utilisation",`${display(r.device.peakFatPercent)}% / ${display(r.device.peakCarbPercent)}%`);
  note("Fat and carbohydrate percentages are preserved independently and are not normalised to 100%. No explanation is inferred for a discrepancy. Resting fat utilisation does not predict long-term body fat loss, and a single session does not diagnose metabolic inflexibility.");para("Preparation, recent meals, exercise, breathing and measurement quality affect interpretation. Substrate quantities are not reconstructed without validated inputs.");
  page("Understand your findings","Professional interpretation");
  for(const [title,body] of [["Body composition",r.interpretation.bodyComposition],["Resting metabolism",r.interpretation.restingMetabolism],["Fuel utilisation",r.interpretation.fuelUtilisation],["Assessment limitations",r.interpretation.limitations],["Assessment follow-up",r.interpretation.followUp]]){heading(title);const copy=body.replace(/^Synthetic interpretation: (.)/,(_,letter:string)=>letter.toUpperCase());para(copy||"Awaiting professional interpretation.");}
  note("The consultation provides scientific assessment and interpretation. A resting metabolic rate is not a daily calorie prescription. Personalised nutrition strategies and individual training programmes are separate paid services.");
  page("The device-reported record","Session values - retained without reconstruction");
  for(const [key,label,unit] of deviceFields){
    const value=r.device[key];
    if(typeof value==="number"&&Number.isFinite(value))
      row(clean(label),`${value} ${unit}`,8);
  }
  for(const issue of r.deviceIssues)para(issue,9);
  page("Methods & scientific references","Technical appendix");
  const half=Math.ceil(references.length/2),ends:number[]=[];
  for(let column=0;column<2;column++){let cy=y;const x=M+column*91;for(const ref of references.slice(column*half,(column+1)*half)){const lines=doc.setFontSize(7.8).splitTextToSize(clean(ref.label),82) as string[];for(const line of lines){text(line,x,cy,7.8,ink);cy+=3.8;}doc.setTextColor(...blue);doc.setFontSize(7.5);doc.textWithLink("View source",x,cy,{url:ref.url});cy+=7;}ends.push(cy);}y=Math.max(...ends)+4;
  heading("Calculation record");
  for(const [name,version] of Object.entries(r.versions)){text(`${name}: ${version}`,M,y,7.2,muted);y+=4.3;}
  text(`Report template: ${r.templateVersion}`,M,y,7.2,muted);y+=9;
  para(r.synthetic?"Synthetic development preview: fictional inputs and quality evidence; no actual report approval, publication or delivery. The proposed repeatability SOP, caliper limits and resting steady-state protocol require professional approval before real use.":"Calibre-derived RMR is a device-based estimate, not independently verified steady-state RMR. Calculations use saved measurements and reviewed quality evidence. Missing or unverified results remain explicitly identified. Interpret findings within the stated limitations and the applicability of each method.",8);
  note("Raw observations and full-precision results are retained. Rounding is for display only. Historical comparisons require compatible protocols and conditions; small changes are not automatically meaningful.");
  page("Take action with Elite Pocket PT","Assess. Understand. Take action.");heading("Elite Pocket PT app");para("Use your assessment as a starting point for action through a paid Elite Pocket PT app subscription. Explore personalised training programmes, calorie and macronutrient targets, nutrition tracking and progress monitoring. Review current app plans before subscribing.");doc.setTextColor(...blue);doc.textWithLink("Explore current app plans",M,y,{url:"https://elitepocketpt.com/#pricing"});y+=18;
  heading("VIP personal coaching");para("For individually prescribed training, personalised nutrition strategies, accountability and ongoing adjustments, discuss a separate paid VIP personal coaching service with Coach Mike. Coaching is independent of app VIP access and is never granted by a consultation.");
  para(consultationService.paidNextStep);
  heading("Repeat with a purpose");para("Agree the timing and goals of a follow-up. Compare bodyweight, sum of skinfolds, individual sites, waist and hip using consistent equipment and methods. Compare resting metabolism only when preparation and quality evidence are sufficiently compatible. Each visit creates a separately dated assessment.");
  heading("Your results, privately delivered");para("The final approved assessment will be available through your private dashboard, downloadable report and personalised transactional results email. Sensitive email summaries and encrypted attachments require separate permission. Marketing consent is optional.");
  for(let i=1;i<=doc.getNumberOfPages();i++){doc.setPage(i);const color:RGB=i===1?[151,175,205]:muted;doc.setDrawColor(194,212,232);if(i!==1)doc.line(M,279,192,279);text(r.synthetic?"SYNTHETIC SAMPLE - NOT FOR CLINICAL USE":"CONFIDENTIAL ASSESSMENT - FOR THE NAMED CLIENT",M,286,7.5,color);text(`${i} / ${doc.getNumberOfPages()}`,176,286,8,color);}
  return new Uint8Array(doc.output("arraybuffer"));
}
/** Preserve the original preview-only browser entry point. */
export function generateSyntheticPdf(report:ReportSnapshot,assets:PdfAssets):Uint8Array {
  if(report.synthetic!==true)throw new Error("Phase 3A renderer is restricted to synthetic previews.");
  return renderPdf(report,assets);
}
/** Server entry point. Authorization and immutable snapshot loading occur before this call. */
export function generateApprovedPdf(report:ReportSnapshot,assets:PdfAssets,snapshotHash:string):Uint8Array {
  if(report.synthetic!==false||report.templateVersion!=="consultation-assessment-only-v2"||!/^\d{4}-\d{2}-\d{2}$/.test(report.assessedOn)||!(/^[a-f0-9]{64}$/).test(snapshotHash))throw new Error("An approved assessment snapshot is required.");
  return renderPdf(report,assets,snapshotHash);
}
export async function downloadSyntheticPdf(report:ReportSnapshot){
  const [font,logo]=await Promise.all([fetch("/fonts/Geist-Regular.ttf"),fetch(reportLogoPath)]);if(!font.ok||!logo.ok)throw new Error("Report assets unavailable");
  const base64=(buffer:ArrayBuffer)=>{const bytes=new Uint8Array(buffer);let s="";for(let i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);return btoa(s);};
  const bytes=generateSyntheticPdf(report,{fontBase64:base64(await font.arrayBuffer()),logoDataUrl:`data:image/png;base64,${base64(await logo.arrayBuffer())}`});
  const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:"application/pdf"}));const a=document.createElement("a");a.href=url;a.download="elite-pocket-pt-synthetic-assessment.pdf";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
