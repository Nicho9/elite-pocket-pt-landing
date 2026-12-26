// Run after a website build on the isolated branch. No remote reads.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parse } from "parse5";


const baseline = "54e910503a1f6b996972e50228aecb95d581d850";
const git=(...args)=>execFileSync("git",args,{ encoding:"utf8" }).trim();
const paths=[git("diff","--name-only",baseline,"--"),git("ls-files","--others","--exclude-standard")]
  .flatMap(list=>list.split("\n")).filter(Boolean);
// Only the current launch delta against the deployed website is in scope.
const allowed=[
  /^\.vercelignore$/,
  /^commercial-evergreen\/supabase\/(?:\.gitignore|migrations\/\d+_transformation_guest_checkout\.sql)$/,
  /^commercial-evergreen\/tests\/guest\.sql$/,
  /^tests\/(?:commercial-offers|management-portal|manual-fulfilment|transformation-dates|webinar-catalogue|website-only)\.test\.mjs$/,
  /^tests\/vip-(?:coaching|training|programming)\.browser\.cjs$/,
  /^tests\/website-scope\.mjs$/,
  /^src\/lib\/commercial\/(?:checkout|reconcile|stripe|guestNotification)\.ts$/,
  /^src\/lib\/(?:commercialOffers|resolveCommercialAction|transformationDates|vipCoaching\/intakeServer)\.ts$/,
  /^src\/app\/api\/(?:commercial\/(?:checkout|webhook)|admin\/transformations\/purchases|transformation\/registration)\/route\.ts$/,
  /^src\/app\/(?:admin\/transformations|terms)\/page\.tsx$/,
  /^src\/app\/6-week-transformation\/.*\.tsx?$/
];
for (const path of paths) {
  assert.ok(allowed.some(pattern=>pattern.test(path)),path);
  if (!path.startsWith("src/")) continue;
  const code=readFileSync(path,"utf8");
  assert.doesNotMatch(code,/vip_intake_v1|transformation_(?:checkout|six|app_access|available)|(?:from|import\()\s*["'][^"']*lib\/transformation(?!Dates)|t6_archive|fl_application_v4|d06-programme|enforce_workout_selection_profile|january_provider|buy\.stripe\.com|\.sql["']/i,path);
}
for (const path of ["package-lock.json","package.json","src/app/api/stripe/webhook","src/app/api/internal",
  "src/app/api/customer-communications","src/app/api/admin/transformations/route.ts","src/app/admin/vip-clients","src/app/api/admin/vip-clients",
  "src/lib/managementNavigation.ts","src/app/admin/portal","src/app/admin/_components/ManagementShell.tsx",
  "src/app/account","src/app/checkout","src/app/api/post-workout-webinar"]) {
  assert.equal(git("diff","--name-only",baseline,"--",path),"",path);
}
const pages=["index","6-week-transformation","vip-coaching/apply","vip-coaching/waitlist","vip-coaching/invite",
  "elite-8-week-transformation/signup","vip-webinars"];
const results={};
for (const page of pages) {
  const dom=parse(readFileSync((process.env.WEBSITE_BUILD_DIR || ".next")+"/server/app/"+page+".html","utf8"));
  const text=[],links=[],controls=[];
  function collect(node) {
    if (["script","style"].includes(node.tagName)) return;
    if (page==="vip-coaching/apply" && ["input","textarea"].includes(node.tagName))
      controls.push({tag:node.tagName,...Object.fromEntries(node.attrs.map(a=>[a.name,a.value]))});
    if (node.nodeName==="#text") text.push(node.value);
    if (node.tagName==="a") links.push(node.attrs.find(a=>a.name==="href")?.value||"");
    for(const child of node.childNodes||[])collect(child);
  }
  collect(dom);
  const content=text.join(" ").replace(/\s+/g," ");
  assert.doesNotMatch(content,/Video placeholder/i,page);
  assert.ok(!links.some(href=>/buy\.stripe\.com|\/(?:6-week|elite-8-week)-transformation\/signup|\/vip-coaching\/invite|\/api\/stripe/.test(href)),page);
  if (page==="index") {
    for (const term of ["App Membership","VIP Coaching","6-Week Transformation Challenge","$29","$199","Coming soon"]) assert.ok(content.includes(term),term);
    for (const path of ["/vip-coaching/apply","/6-week-transformation","/vip-webinars"]) assert.ok(links.includes(path),path);
  }
  if(page==="vip-coaching/apply") {
    const visible=text.join("");
    for(const term of ["Apply for VIP Coaching","$199","18 or over","8.","9.","10.","Not important at all",
      "Highest priority","Advanced knowledge","Fully committed"]) assert.ok(visible.includes(term),term);
    assert.doesNotMatch(visible,/over 100|older than 100/i);
    const radios=controls.filter(x=>x.type==="radio");
    assert.equal(radios.length,70);
    for(const key of ["appearance","performance","trainingPriority","nutritionPriority","trainingKnowledge","nutritionKnowledge","commitment"]) {
      const group=radios.filter(r=>r.name===key);
      assert.deepEqual(group.map(r=>Number(r.value)),[1,2,3,4,5,6,7,8,9,10]);
      assert.ok(group.every(r=>"required" in r && !("checked" in r)));
    }
    assert.deepEqual(controls.filter(r=>r.tag==="textarea").map(x=>[x.name,"required" in x]),
      [["experience",true],["health",false],["motivation",true]]);
  }
  if(page==="vip-coaching/invite") assert.match(content,/VIP payments are closed/);
  if(page==="6-week-transformation") for(const term of ["Coming soon","INTENT50","$99.50","$199","1 January 2027","42 days","Choose your own start date"]) assert.ok(content.includes(term),term);
  if(page==="elite-8-week-transformation/signup") assert.match(content,/Registration is closed/);
  results[page]="pass";
}
console.log(JSON.stringify({baseline,websiteFiles:paths.length,scope:"website only",pages:results},null,2));
