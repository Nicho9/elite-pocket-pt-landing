// Run after a website build on the isolated branch. No remote reads.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { parse } from "parse5";
import { createHash } from "node:crypto";

const baseline = "250fb1a4919bbc6724a6899846bdf8b6d9dfcf77";
const git=(...args)=>execFileSync("git",args,{ encoding:"utf8" }).trim();
const paths=git("diff","--name-only",baseline,"--").split("\n");
const approvedAssets = new Map([
  ["public/hero/coach-mike-outside-gym.jpg", "a1e4e907c0ba7aa79764766157de3e5fc7ba94d685a285da713cf762a6e6bc71"],
  ["public/store-badges/app-store.svg", "a26fc5b38380272c92e9019a2eb8b45542a66814b3e2b203772db8904b9fb99f"],
  ["public/store-badges/google-play.png", "f72611e2df8e88204009fd896d05d5e8e83c77009c63943bbffa169559934849"],
]);
const allowed=[
  /^tests\/manual-fulfilment\.test\.mjs$/,
  /^src\/app\/(?:_components\/ManualCheckout|commercial\/confirmation\/page)\.tsx$/,
  /^src\/lib\/commercial\/(?:checkout|reconcile|stripe)\.ts$/,
  /^src\/app\/api\/(?:commercial\/(?:checkout|webhook)|admin\/vip-clients\/purchases)\/route\.ts$/,
  /^docs\/(post-workout-section-7-assets|website-only)\.md$/,
  /^next\.config\.ts$/,
  /^tests\/(commercial-offers\.test|post-workout-nutrition-calculator\.test|public-navigation\.test|subscription-checkout\.test|webinar-catalogue\.test|website-only\.test|website-scope)\.mjs$/,
  /^src\/app\/(page|(?:terms|privacy|elite-band)\/page)\.tsx$/,
  /^src\/app\/(6-week-transformation|elite-8-week-transformation|vip-coaching|vip-webinars)\/.*\.(tsx|ts|css)$/,
  /^src\/app\/_components\/(PublicHeader|OfferComparison|VipCapacity|CoachingVideo)(\.module\.css|\.tsx)$/,
  /^src\/app\/admin\/vip-clients\/(VipClientDirectory|applications\/page)\.tsx$/,
  /^src\/app\/api\/(admin\/vip-clients\/applications|vip-coaching\/(applications|waitlist|availability|\[action\])|stripe\/create-(transformation-)?checkout-session|transformation\/(?:checkout|registration))\/route\.ts$/,
  /^src\/lib\/(commercialOffers|publicNavigation|resolveCommercialAction|vipCoaching\/intake(Server)?)\.ts$/
];
for (const path of paths) {
  if (approvedAssets.has(path)) {
    assert.equal(createHash("sha256").update(readFileSync(path)).digest("hex"),approvedAssets.get(path),path);
    continue;
  }
  assert.ok(allowed.some(pattern=>pattern.test(path)),path);
  if (!path.startsWith("src/")) continue;
  const code=readFileSync(path,"utf8");
  assert.doesNotMatch(code,/vip_intake_v1|transformation_(?:checkout|six|app_access|available)|(?:from|import\()\s*["'][^"']*lib\/transformation|t6_archive|fl_application_v4|d06-programme|enforce_workout_selection_profile|january_provider|buy\.stripe\.com|\.sql["']/i,path);
}
for (const path of ["package-lock.json","package.json","src/app/api/stripe/webhook","src/app/api/internal",
  "src/app/api/customer-communications","src/app/api/admin/transformations","src/app/admin/transformations",
  "src/app/account","src/app/checkout","src/app/api/post-workout-webinar"]) {
  assert.equal(git("diff","--name-only",baseline,"--",path),"",path);
}
const pages=["index","6-week-transformation","vip-coaching/apply","vip-coaching/waitlist","vip-coaching/invite",
  "elite-8-week-transformation/signup","vip-webinars"];
const results={};
for (const page of pages) {
  const dom=parse(readFileSync(".next/server/app/"+page+".html","utf8"));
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
    for (const term of ["App Membership","VIP Coaching","6-Week Transformation Challenge","$29","$199","Enrolment closed"]) assert.ok(content.includes(term),term);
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
  if(page==="6-week-transformation") for(const term of ["Enrolment closed","INTENT50","$99.50","$199","31 December 2026","1 January 2027","11 February 2027"]) assert.ok(content.includes(term),term);
  if(page==="elite-8-week-transformation/signup") assert.match(content,/Registration is closed/);
  results[page]="pass";
}
console.log(JSON.stringify({baseline,websiteFiles:paths.length,scope:"website only",pages:results},null,2));
