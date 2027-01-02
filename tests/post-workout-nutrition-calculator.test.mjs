import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { parseFragment, serializeOuter } from "parse5";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");
const sectionId = "00805478-28a2-4fc3-9e97-08fbe62cdf10";
const membershipSectionId = "33b4fdd3-ec70-4c67-9e52-fba704bce6a2";
const slug = "post-workout-nutrition";
const heroPath = "post-workout-nutrition/post-workout-section-6-hero.png";
const libPath = "src/lib/postWorkoutNutritionCalculator.ts";
const componentPath = "src/app/vip-webinars/_components/PostWorkoutNutritionCalculator.tsx";
const pagePath = "src/app/vip-webinars/[slug]/page.tsx";
const presentationPath = "src/app/vip-webinars/_components/PostWorkoutWebinarContent.tsx";

// Follow the existing Node/TypeScript test infrastructure. Execute real source
// with explicit dependencies; never load .env, real credentials, or live clients.
function loadSource(path, imports = {}, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const loadedModule = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loadedModule, exports: loadedModule.exports,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
    fetch() { assert.fail("Unexpected network access"); },
    process: {env: {NODE_ENV: "production"}},
    ...globals,
  }, { filename: path });
  return loadedModule.exports;
}

const rules = loadSource(libPath);
const mealLibPath = "src/lib/postWorkoutCarbohydrateMeal.ts";
const mealRules = loadSource(mealLibPath, {"./postWorkoutNutritionCalculator": rules});
const dailyLibPath = "src/lib/postWorkoutDailyCarbohydrateReference.ts";
const dailyComponentPath = "src/app/vip-webinars/_components/PostWorkoutDailyCarbohydrateReference.tsx";
const dailyRules = loadSource(dailyLibPath, {"./postWorkoutNutritionCalculator": rules});
const dailyImports = {react: React, "react/jsx-runtime": jsx, "../../../lib/postWorkoutDailyCarbohydrateReference": dailyRules};
const dailyComponent = loadSource(dailyComponentPath, dailyImports);
const presentation = loadSource(presentationPath, { react: React, "react/jsx-runtime": jsx, "next/image": ImageStub });
const salesAssetsPath = "src/app/vip-webinars/_components/postWorkoutSalesAssets.ts";
const salesMediaPath = "src/app/vip-webinars/_components/PostWorkoutSalesMedia.tsx";
const salesPath = "src/app/vip-webinars/_components/PostWorkoutSales.tsx";
const salesAssets = loadSource(salesAssetsPath);
const testimonials = loadSource("src/app/_components/MemberTestimonials.tsx", {
  react: React, "react/jsx-runtime": jsx, "next/image": ImageStub, "./MemberTestimonials.module.css": {},
});
const salesMediaImports = { "../../_components/MemberTestimonials": testimonials, react: React, "react/jsx-runtime": jsx, "./postWorkoutSalesAssets": salesAssets };
const salesMedia = loadSource(salesMediaPath, salesMediaImports);
const accordionsPath = "src/app/vip-webinars/_components/PostWorkoutSalesAccordions.tsx";
const accordionImports = {react: React, "react/jsx-runtime": jsx, "./PostWorkoutWebinarContent": presentation, "./postWorkoutSalesAssets": salesAssets};
const accordions = loadSource(accordionsPath, accordionImports);
const terms = loadSource("src/lib/commercialOffers.ts");
const actions = loadSource("src/lib/resolveCommercialAction.ts", { "./commercialOffers": terms });
const comparison = loadSource("src/app/_components/OfferComparison.tsx", {
  react: React, "react/jsx-runtime": jsx, "next/link": "a", "./OfferComparison.module.css": {},
  "@/lib/commercialOffers": terms, "@/lib/resolveCommercialAction": actions,
  // Simulate an unavailable admission service.
  "./CoachingVideo": { CoachingVideo: () => null },
  "../6-week-transformation/useChallengeWindow": { useChallengeWindow: () => ({registration:false}) },
  "./VipCapacity": { useVipAvailability: () => null },
  "@/lib/vipCoaching/intake": { routes: {}, validSnapshot: () => false },
});
const salesImports = { "next/image": ImageStub, "@/lib/commercialOffers": terms, "@/app/_components/OfferComparison": comparison, react: React, "react/jsx-runtime": jsx, "./PostWorkoutWebinarContent": presentation, "./postWorkoutSalesAssets": salesAssets,
  "./PostWorkoutSalesAccordions": accordions, "./PostWorkoutSalesMedia": salesMedia, "./PostWorkoutSales.module.css": {sales: "section-seven-sales"} };
const sales = loadSource(salesPath, salesImports);
const salesUrl = "https://apps.apple.com/ae/app/elite-pocket-pt/id6761879840";
const playUrl = "https://play.google.com/store/apps/details?id=com.elitepocketpt.app";
function parts(html, name, value) {
  const output = [];
  function visit(node) {
    if (node.attrs?.some(a => a.name === name && (value === undefined || a.value === value))) output.push(serializeOuter(node));
    node.childNodes?.forEach(visit);
  }
  visit(parseFragment(html));
  return output;
}
function slot(html, id) {
  const matches = parts(html, "data-sales-media-slot", id);
  assert.equal(matches.length, 1, id);
  return matches[0];
}
const publicMedia = "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/";
const pinned = {
  founder: ["Video-07-Why-I-Created-Elite-Pocket-PT.mp4", "Video-07-Thumbnail.jpg"],
  nutrition: ["EPP_Video08_My_Nutrition_Philosophy_1080x1920%20%281%29.mp4", "Video08_Thumbnail_1080x1920.jpg"],
  training: ["My-Training-Philosophy.mp4", "EPP_Training_Philosophy_Thumbnail_1080x1920.png"],
  "testimonial-01": ["EPP_VIP_Testimonial_Sam_Washington_DC_1080x1920.mp4", "EPP_VIP_Testimonial_Sam_Thumbnail.jpg"],
  "testimonial-02": ["EPP_VIP_Testimonial_Nadia_New_York_1080x1920.mp4", "EPP_VIP_Testimonial_Nadia_Thumbnail.jpg"],
  "testimonial-03": ["Matteo_44_Italy.mp4", "EPPT_Testimonial_Matteo_v02_Thumbnail.jpg"],
  "testimonial-04": ["Mitch_30_Netherlands.mp4", "EPPT_Testimonial_Mitch_Thumbnail.jpg"],
  "testimonial-05": ["Roxy_36_UK.mp4", "EPPT_Testimonial_Roxy_Thumbnail.jpg"],
};
function checkMedia(html, ids) {
  for (const id of ids) {
    const player = slot(html,id);
    const [src, poster] = pinned[id];
    assert.equal((player.match(/<video /g)||[]).length,1);
    assert.ok(player.includes(`src="${publicMedia}${src}"`),id);
    if (id.startsWith("testimonial-")) {
      assert.ok(player.includes(`src="${publicMedia}${poster}"`),id);
      assert.match(player,/<video [^>]*preload="none"/);
      assert.match(player,/<img [^>]*loading="lazy"/);
    } else assert.ok(player.includes(`poster="${publicMedia}${poster}"`),id);
    assert.equal(html.split(publicMedia + src).length,2);
    assert.doesNotMatch(player,/autoplay|data-sales-placeholder/);
    assert.match(player,/<video [^>]*controls/);
    assert.match(player,/<video [^>]*playsinline/i);
  }
}
function checkReserved(html, ids) {
  for (const id of ids) {
    const placeholder = slot(html,id);
    assert.match(placeholder,/data-sales-placeholder/);
    assert.match(placeholder,/VIDEO TO BE ADDED/);
    assert.doesNotMatch(placeholder,/<video|<a |<button|<img|tabindex=|fixture\.mp4/);
  }
}
const stories = Object.keys(pinned).filter(key => key.startsWith("testimonial-"));
const portraits = ["nutrition","training",...stories];
function checkOffers(html) {
  assert.equal(parts(html,"data-placement","webinar").length,1);
  assert.equal(parts(html,"data-offer").length,3);
  assert.equal(parts(html,"data-pwn-options").length,1);
  assert.match(html,/Start Your Membership/);
  assert.doesNotMatch(html,/data-app-store=|#get-started|stripe|checkout|Join the Transformation Challenge|Apply for VIP Coaching|Join the VIP Waiting List|data-vip-capacity/);
}
function expectedBody(id,body) {
  if (id === sales.salesSourceIds.benefits) return body.replace("Elite Pocket PT is an app-based coaching system", "App Membership is an app-based coaching system");
  if (id !== sales.salesSourceIds.closing) return body;
  // Pin the reviewed paragraph count. A changed invitation needs explicit review.
  const paragraphs = body.trim().split(/\n\s*\n/);
  assert.equal(paragraphs.length,18);
  return [0,1,3,4,5,6,15,16,17].map(i=>paragraphs[i]).join(" ");
}
function salesBlocks() {
  return JSON.parse(readFileSync(new URL("./fixtures/post-workout-webinar.json", import.meta.url), "utf8")).contentBlocks
    .filter(block => block.section_id === membershipSectionId).map(block => ({id: block.id, title: block.title, body: block.body || "", type: block.content_type, mediaUrl: block.media_url || ""}));
}
const approvedVideoFixture = {
  id: "isolated-test-video", title: "Approved test fixture", description: "Isolated test only; not customer evidence.",
  approved: true, src: "/fixture.mp4", poster: "/fixture.jpg", captions: "/fixture.vtt", transcript: "Approved accessible transcript.", orientation: "portrait", durationSeconds: 95,
};
// Read-only snapshot of published video rows; keep the original pre-upload
// curriculum fixture for missing-media and approval-gate regression coverage.
const publishedVideos = JSON.parse(readFileSync(new URL("./fixtures/post-workout-published-videos.json", import.meta.url), "utf8"));
const founderRow = publishedVideos.find(block => block.id === sales.salesSourceIds.coachVideo);
const founderBlock = {id: founderRow.id, type: founderRow.content_type, mediaUrl: founderRow.media_url};

test("database founder video replaces the existing slot once without relaxing sales approvals", () => {
  const blocks = salesBlocks().map(block => block.id === founderBlock.id ? {...block, ...founderBlock} : block);
  const before = JSON.stringify(blocks);
  const media = {...salesAssets.postWorkoutSalesMedia, coach: {...approvedVideoFixture, orientation: "landscape"}};
  const html = renderToStaticMarkup(React.createElement(sales.default, {blocks, media}));
  assert.equal((html.match(/<video /g) || []).length, 8);
  checkMedia(html, Object.keys(pinned));

  assert.equal((html.match(/data-sales-media-slot="training"/g) || []).length, 1);
  assert.ok(html.includes("My-Training-Philosophy.mp4"));
  assert.equal((html.match(/data-sales-media-slot="founder"/g) || []).length, 1);
  assert.equal((html.match(/data-sales-placeholder=/g) || []).length, 0);
  assert.ok(html.includes(`src="${founderRow.media_url}"`));
  assert.match(html, /Video-07-Thumbnail.jpg/);
  assert.ok(html.indexOf('<video ') > html.indexOf('data-sales-founder='));
  assert.ok(html.indexOf('<video ') < html.indexOf('data-sales-block="3"'));
  assert.match(html, /Why I Created Elite Pocket PT/);
  assert.match(html, /Video duration: 82.4 seconds/);
  assert.match(html, />1:22</);
  assert.match(html, /Captions and a transcript are not currently available/);
  assert.doesNotMatch(html, /<track|Read transcript|fixture.mp4|Reserved for|Film after/);
  assert.equal(salesAssets.postWorkoutSalesMedia.coach, undefined);
  assert.equal(JSON.stringify(blocks), before);
});

test("database founder controls, accessible title and error retry do not claim a missing transcript", () => {
  const driver = hookDriver(hooks => loadSource(salesMediaPath, {...salesMediaImports, react: hooks}).FounderVideo);
  const props = {media: salesAssets.postWorkoutSalesMedia, block: founderBlock};
  let tree = driver.render(props);
  const video = nodes(tree, n => n.type === "video")[0].node;
  assert.equal(video.props.controls, true);
  assert.equal(video.props.playsInline, true);
  assert.equal(video.props.preload, "none");
  assert.equal(video.props.autoPlay, undefined);
  assert.equal(video.props["aria-labelledby"], nodes(tree, n => n.type === "h4")[0].node.props.id);
  assert.equal(video.props["aria-describedby"], nodes(tree, n => n.type === "figcaption")[0].node.props.id);
  video.props.onError();
  tree = driver.render(props);
  assert.equal(nodes(tree, n => n.type === "video").length, 0);
  assert.match(renderToStaticMarkup(tree), /temporarily unavailable/);
  assert.doesNotMatch(renderToStaticMarkup(tree), /The transcript is available|Read transcript/);
  nodes(tree, n => n.type === "button")[0].node.props.onClick();
  assert.equal(nodes(driver.render(props), n => n.type === "video")[0].node.props.src, founderRow.media_url);
});

test("only the founder database video can use the separate curriculum player", () => {
  for (const changes of [{id: "another-video"}, {type: "text"}, {mediaUrl: ""}, {mediaUrl: "//example.test/video.mp4"}, {mediaUrl: "javascript:alert(1)"}]) {
    const html = renderToStaticMarkup(React.createElement(salesMedia.FounderVideo, {media: salesAssets.postWorkoutSalesMedia, block: {...founderBlock, ...changes}}));
    assert.doesNotMatch(html, /<video/);
    assert.match(html, /VIDEO TO BE ADDED/);
  }
});

test("published videos 1–7 stay in their sections with original URLs and thumbnail mappings", async () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/post-workout-webinar.json", import.meta.url), "utf8"));
  const blocks = [...fixture.contentBlocks.filter(block => !publishedVideos.some(video => video.id === block.id)), ...publishedVideos];
  const before = JSON.stringify(blocks);
  for (const [index, row] of publishedVideos.entries()) {
    const driver = pageDriver({sections: fixture.sections, blocks, completed: fixture.sections.slice(0,index).map(s=>s.id)});
    const tree = await driver.loaded();
    const html = renderToStaticMarkup(tree);
    assert.equal(guidedProps(tree).index, index);
    assert.equal((html.match(/<video /g) || []).length, index === 6 ? 8 : 1, row.title);
    if (index === 6) {
      checkMedia(html, portraits);

      assert.equal(parts(html, "data-sales-media-slot").length, 7);
      assert.equal((html.match(/aria-haspopup="dialog"/g)||[]).length, 8);
      assert.equal((html.match(/<dialog /g)||[]).length, 8);
      assert.equal((html.match(/aria-label="Close video"/g)||[]).length, 8);
      for (const id of portraits) {
        const card = slot(html, id);
        assert.match(card, /<button [^>]*aria-haspopup="dialog"[^>]*>.*<dialog .*<video .*<\/dialog>/s);
        assert.ok(card.includes(pinned[id][1]));
      }
      assert.match(slot(html, "testimonial-01"), /Sam, 39/);
      assert.match(slot(html, "testimonial-02"), /Nadia, 36/);
    } else {
      assert.doesNotMatch(html, /data-sales-media-slot/);
      const [topics] = parts(html, "aria-label", "Learning outcomes");
      assert.equal((topics.match(/<li>/g)||[]).length, 3);
      assert.ok(html.indexOf("Learning outcomes") > html.indexOf("</video>"));
      assert.match(html, /Nutrition Masterclass/);
    }
    assert.ok(html.includes(`src="${row.media_url}"`), row.title);
    const poster = course.posters[row.id] ?? blocks.find(b => b.section_id === row.section_id && b.content_type === "image").media_url;
    assert.ok(html.includes(poster),row.title);
    assert.doesNotMatch(html, /TO BE FILMED|Suggested duration|Teaching objective|Suggested script|Filming note|premium training environment|artificial presenter|Reserved for|Film and upload|Replace the video placeholder/);
    assert.equal(driver.writes.length, 0);
  }
  assert.equal(JSON.stringify(blocks), before);
});

test("legacy filming instructions do not swallow later explanations or unrelated teaching text", () => {
  const video = publishedVideos[3];
  const extra = "Carbohydrate needs depend on training demands.\n\nA video analysis of an athlete's technique can support coaching.";
  const filtered = presentation.learnerFacingMediaBody(video.body + "\n\n" + extra, video.title);
  assert.ok(filtered.endsWith(extra));
  assert.equal(presentation.learnerFacingMediaBody(extra), extra);
  const text = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, {body: "Suggested duration: 45–60 seconds."}));
  assert.match(text, /Suggested duration/); // Ordinary lessons are not passed through the media filter.
});

test("Section 7 keeps all approved body text, hero and one product infographic, without unfinished media", () => {
  const blocks = salesBlocks(), before = JSON.stringify(blocks);
  const html = renderToStaticMarkup(React.createElement(sales.default, {blocks}));
  assert.equal(JSON.stringify(blocks), before);
  assert.equal((html.match(/<video /g)||[]).length,7);
  checkMedia(html,portraits);
  checkReserved(html,["founder"]);
  assert.ok(html.includes("My-Training-Philosophy.mp4"));
  for (const key of ["hero", "product"]) {
    const src = blocks.find(b => b.id === sales.salesSourceIds[key]).mediaUrl;
    assert.equal((html.match(new RegExp(`<img[^>]+src="${src}"`, "g")) || []).length, 1);
  }
  for (const block of blocks.filter(b => ["text", "infographic"].includes(b.type))) {
    const text = readableHtml(html).replace(/\s+([,.])/g, "$1");let offset = 0;
    const preserved = expectedBody(block.id,block.body);
    for (const word of preserved.replace("And do you have a clear way to monitor your progress?", "Do you have a clear way to monitor your progress?").split(/\s+/).filter(Boolean)) {
      const found = text.indexOf(word, offset);assert.ok(found >= 0, `${block.title}: ${word}`);offset = found + word.length;
    }
  }
  assert.doesNotMatch(html, /coming soon|Reserved for|Film after|10,000|<track/);
  checkOffers(html);
  for (const block of [6]) assert.ok(!html.includes(`data-sales-block="${block}"`));
  for (const block of [1,2,3,4,5,7,8,9,10,11]) assert.ok(html.includes(`data-sales-block="${block}"`));
});

test("six membership disclosures retain exact authored sections and unfamiliar text falls back intact", () => {
  const body = salesBlocks().find(b => b.id === sales.salesSourceIds.benefits).body;
  const parts = sales.splitSalesBenefits(body);
  assert.equal(parts.length, 6);
  assert.equal(parts.map(p => `${p.source}\n\n${p.body}`).join("\n\n").replace(/\s+/g," ").trim(), body.replace(/\s+/g," ").trim());
  assert.equal(sales.splitSalesBenefits("New approved content."), null);
  const html = renderToStaticMarkup(React.createElement(sales.default, {blocks: [{id:sales.salesSourceIds.benefits,title:"Membership detail",body:"New approved content.",type:"text",mediaUrl:""}]}));
  assert.match(html, /New approved content/);
});

test("all five problem selections show the corresponding genuine screen without persistence or completion hooks", () => {
  const driver = hookDriver(hooks => loadSource(salesPath, {...salesImports, react: hooks}).SalesProblemSelector);
  const expected = [1,2,3,0,0];
  for (const [index, screenIndex] of expected.entries()) {
    let tree = driver.render({media:salesAssets.postWorkoutSalesMedia});
    const radios = nodes(tree,n => n.type === "input");assert.equal(radios.length, 5);
    radios[index].node.props.onChange();tree = driver.render({media:salesAssets.postWorkoutSalesMedia});
    assert.equal(nodes(tree,n => n.type === "input" && n.props.checked).length, 1);
    const picture = nodes(tree,n => n.type === presentation.PostWorkoutImage)[0].node;
    assert.equal(picture.props.src, presentation.postWorkoutProductScreens[screenIndex].src);
    assert.equal(nodes(tree,n => n.props["aria-live"] === "polite").length, 1);
    if (index === 2) assert.match(renderToStaticMarkup(tree), /connected data.*No single metric/);
    if (index === 4) assert.match(renderToStaticMarkup(tree), /most affordable.*independently.*weekly feedback/);
  }
  assert.doesNotMatch(readFileSync(new URL(`../${salesPath}`,import.meta.url),"utf8"), /localStorage|sessionStorage|fetch\(|supabase|analytics|onComplete/);
});

test("product explorer supports clicks, arrow wraparound, Home/End, focus and one active screen", () => {
  const driver = hookDriver(hooks => loadSource(salesPath, {...salesImports, react: hooks}).SalesProductExplorer);
  let tree = driver.render({body:"Exact source description."});
  const focus = [];
  for (const [i,{node}] of nodes(tree,n => n.props.role === "tab").entries()) node.props.ref({focus(){focus.push(i);}});
  for (const [from,key,expected] of [[0,"ArrowLeft",3],[3,"ArrowRight",0],[0,"End",3],[3,"Home",0]]) {
    let prevented=false;
    nodes(tree,n=>n.props.role === "tab")[from].node.props.onKeyDown({key,preventDefault(){prevented=true;}});
    assert.equal(prevented,true);tree=driver.render({body:"Exact source description."});
    assert.equal(focus.at(-1),expected);
    assert.equal(nodes(tree,n=>n.props.role === "tab")[expected].node.props.tabIndex,0);
  }
  for(let index=0;index<4;index++) {
    nodes(tree,n=>n.props.role === "tab")[index].node.props.onClick();tree=driver.render({body:"Exact source description."});
    const active=nodes(tree,n=>n.props.role === "tabpanel"&&!n.props.hidden);
    assert.equal(active.length,1);assert.equal(nodes(tree,n=>n.type===presentation.PostWorkoutImage).length,1);
    assert.equal(nodes(tree,n=>n.type===presentation.PostWorkoutImage)[0].node.props.src,presentation.postWorkoutProductScreens[index].src);
    assert.equal(active[0].node.props["aria-labelledby"],nodes(tree,n=>n.props.role==="tab")[index].node.props.id);
  }
});

for (const missing of ["approval", "src", "poster", "captions", "transcript", "durationSeconds"]) {
  test(`unapproved or incomplete sales video (${missing}) stays non-playable with its labelled placeholder`, () => {
    const video={...approvedVideoFixture,...(missing === "approval" ? {approved:false} : {[missing]:""})};
    assert.equal(salesAssets.isApprovedSalesVideo(video),false);
    assert.equal(renderToStaticMarkup(React.createElement(salesMedia.ApprovedSalesVideo,{video})),"");
    const html=renderToStaticMarkup(React.createElement(salesMedia.SalesVideoSlot,{video,brief:{id:"test",title:"Pending approved footage",category:"Coach Mike",targetDuration:"60–90 seconds",orientation:"landscape",ordinal:"01"}}));
    assert.match(html,/VIDEO TO BE ADDED/);assert.doesNotMatch(html,/<video|<track|fixture.mp4/);
  });
}
test("video configuration refuses unsafe or protocol-relative asset URLs", () => {
  for(const value of ["javascript:alert(1)","//unknown.test/asset.mp4","http://unknown.test/asset.mp4"]) assert.equal(salesAssets.isApprovedSalesVideo({...approvedVideoFixture,src:value}),false);
});
test("approved video uses native controls, no autoplay/preload, captions, transcript and error retry", () => {
  const driver=hookDriver(hooks=>loadSource(salesMediaPath,{...salesMediaImports,react:hooks}).ApprovedSalesVideo);
  let tree=driver.render({video:approvedVideoFixture});const video=nodes(tree,n=>n.type==="video")[0].node;
  assert.equal(video.props.controls,true);assert.equal(video.props.playsInline,true);assert.equal(video.props.preload,"none");assert.equal(video.props.autoPlay,undefined);
  assert.equal(nodes(tree,n=>n.type==="track")[0].node.props.src,"/fixture.vtt");
  assert.match(renderToStaticMarkup(tree),/Approved accessible transcript/);
  video.props.onError();tree=driver.render({video:approvedVideoFixture});assert.equal(nodes(tree,n=>n.type==="video").length,0);
  assert.match(renderToStaticMarkup(tree),/temporarily unavailable.*transcript is available/s);
  nodes(tree,n=>n.type==="button")[0].node.props.onClick();assert.equal(nodes(driver.render({video:approvedVideoFixture}),n=>n.type==="video").length,1);
});
test("one published collection supplies five named, user-initiated videos on public and webinar pages", () => {
  for(const html of [
    renderToStaticMarkup(React.createElement(testimonials.ClientResults)),
    renderToStaticMarkup(React.createElement(salesMedia.ApprovedMemberTestimonials,{members:[]})),
  ]) {
    assert.equal(parts(html,"data-sales-media-slot").length,5);
    checkMedia(html,stories);
    ["Sam, 39","Nadia, 36","Matteo, 44","Mitch, 30","Roxy, 36"].forEach((name,i)=>{
      assert.ok(slot(html,stories[i]).includes(name));
      assert.ok(!i || html.indexOf(stories[i-1])<html.indexOf(stories[i]));
    });
    assert.doesNotMatch(html,/VIDEO TO BE ADDED|blockquote|autoplay/i);
  }
});
test("legacy entries cannot inject names, videos or quotes, even when marked approved",()=>{
  const entry={memberName:"Hidden person",category:"Test",slot:"03",marketingConsentConfirmed:true,quote:"Hidden quote",video:approvedVideoFixture};
  const html=renderToStaticMarkup(React.createElement(salesMedia.ApprovedMemberTestimonials,{members:[entry]}));
  assert.doesNotMatch(html,/Hidden person|fixture\.mp4|Hidden quote|Matteo|testimonial-03/);
  checkMedia(html,stories.filter(id=>id!=="testimonial-03"));
});
test("all eleven blocks and the single comparison follow approved demonstrations and testimonials", () => {
  const media={...salesAssets.postWorkoutSalesMedia,coach:approvedVideoFixture,demos:{exercise:approvedVideoFixture},testimonials:[{memberName:"Test fixture only",category:"Test",marketingConsentConfirmed:true,video:approvedVideoFixture}]};
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks:salesBlocks(),media}));
  for(let block=1;block<=11;block++)assert.ok(html.includes(`data-sales-block="${block}"`));
  checkOffers(html);
  assert.ok(html.indexOf('data-sales-block="6"') < html.indexOf("data-sales-testimonials"));
  assert.ok(html.indexOf("data-sales-testimonials") < html.indexOf("Start Your Membership"));
});
test("final focus target labels only the coaching comparison, never a store or enlargement", () => {
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks:salesBlocks()}));
  const [holder]=parts(html,"data-pwn-options");
  assert.match(holder,/tabindex="-1"/i);
  assert.match(holder,/aria-label="Coaching options"/);
  checkOffers(holder);
  assert.doesNotMatch(holder,/full-size|data-app-store/);
});
test("FAQ, app/private coaching distinction, illustrative pricing and standard monthly terms remain accessible", () => {
  const tree=sales.default({blocks:salesBlocks()});
  const faq=nodes(tree,n=>n.props["data-sales-faq"]!==undefined)[0].node;
  assert.equal(nodes(faq,n=>n.type==="details").length,6);
  assert.ok(nodes(faq,n=>n.type==="details").every(({node})=>!node.props.open));
  const html=renderToStaticMarkup(tree);
  const [example] = parts(html,"data-sales-context");
  assert.equal(html.split("$1,000").length,2);
  assert.match(example,/<details(?![^>]*open).*\$1,000.*illustrative.*outside provider/s);
  assert.doesNotMatch(parts(html,"data-pwn-options")[0],/1,000/);
  assert.match(html,/App Membership is an app-based coaching system/);
  assert.match(readableHtml(html),/not an unlimited one-to-one personal coaching subscription/);
  assert.match(html,/not a webinar-exclusive discount/);
  assert.match(html,/Purchasing is optional and is not required to complete this webinar/);
  assert.match(html,/no official partnership or endorsement implied/);
});

const recoveryEducation = loadSource("src/app/vip-webinars/_components/PostWorkoutRecoveryEducation.tsx", {"react/jsx-runtime": jsx});
const proteinPath = "src/app/vip-webinars/_components/PostWorkoutProteinRequirements.tsx";
const proteinImports = {react: React, "react/jsx-runtime": jsx, "./PostWorkoutWebinarContent": presentation, "./PostWorkoutProteinRequirements.module.css": {lesson: "protein-lesson"}};
const proteinLesson = loadSource(proteinPath, proteinImports);
const quizResults = loadSource("src/app/vip-webinars/_components/PostWorkoutQuizResults.tsx", { react: React, "react/jsx-runtime": jsx });
const base = {
  age: "30", heightCm: "180", weightKg: "80", goal: "performance",
  activity: "strength", durationMinutes: "60", rpe: "7", sweat: "moderate", recoveryWindow: "24-to-48",
};
const plain = (value) => JSON.parse(JSON.stringify(value));
function result(overrides = {}) {
  const evaluation = rules.evaluatePostWorkoutNutrition({ ...base, ...overrides });
  assert.equal(evaluation.status, "ready");
  return evaluation.result;
}

test("80 kg gives a 20–32 g per-feeding range, without daily targets", () => {
  const output = result();
  assert.deepEqual([output.protein.minGrams, output.protein.maxGrams], [20, 32]);
  assert.match(output.protein.explanation, /not a universal maximum effective dose/);
  assert.equal(output.carbohydrate.gramsPerHour, null);
  assert.doesNotMatch(JSON.stringify(output), /calories|TDEE|g\/day|dailyProtein|dailyCarbohydrate/);
});

for (const [field, values] of Object.entries({
  age: ["", "17", "111", "35.5", "NaN"],
  heightCm: ["", "99", "251", "0xB4", "Infinity"],
  weightKg: ["", "0", "-80", "301", "NaN", null, 80],
  durationMinutes: ["", "0", "361", "30.5", "1e2"],
  rpe: ["", "0", "11", "7.5"],
})) {
  test(`rejects invalid ${field} values without returning stale results`, () => {
    for (const value of values) {
      const evaluation = rules.evaluatePostWorkoutNutrition({ ...base, [field]: value });
      assert.equal(evaluation.status, "invalid", `${field}: ${value}`);
      assert.ok(evaluation.errors[field]);
      assert.equal(evaluation.result, undefined);
    }
  });
}

test("every field is required and unknown enum values are rejected", () => {
  assert.equal(Object.keys(rules.evaluatePostWorkoutNutrition(rules.emptyPostWorkoutInputs).errors).length, 9);
  for (const field of ["goal", "activity", "sweat", "recoveryWindow"]) {
    assert.ok(rules.evaluatePostWorkoutNutrition({ ...base, [field]: "unknown" }).errors[field]);
  }
});

test("valid supported bounds, decimals and trimmed numeric inputs work", () => {
  for (const [field, rule] of Object.entries(rules.numericInputRules)) {
    result({ [field]: String(rule.min) });
    result({ [field]: String(rule.max) });
  }
  const output = result({ weightKg: " 70.5 ", heightCm: "170.5" });
  assert.deepEqual([output.protein.minGrams, output.protein.maxGrams], [18, 28]);
});

for (const [label, overrides, expected] of [
  ["easy recovery", { activity: "recovery", durationMinutes: "30", rpe: "2" }, "low"],
  ["low demand upper boundaries", { activity: "recovery", durationMinutes: "45", rpe: "3" }, "low"],
  ["longer recovery activity", { activity: "recovery", durationMinutes: "46", rpe: "3" }, "routine"],
  ["harder recovery activity", { activity: "recovery", durationMinutes: "45", rpe: "4" }, "routine"],
  ["brief hard HIIT with short turnaround", { activity: "hiit", durationMinutes: "20", rpe: "10", recoveryWindow: "under-4" }, "routine"],
  ["strength alone is ambiguous even if long and hard", { durationMinutes: "180", rpe: "10", recoveryWindow: "under-4" }, "routine"],
  ["demanding endurance below the former 90-minute minimum", { activity: "endurance", durationMinutes: "75", rpe: "7", recoveryWindow: "under-4" }, "rapid"],
  ["60-minute demanding endurance", { activity: "endurance", durationMinutes: "60", rpe: "7", recoveryWindow: "under-4" }, "rapid"],
  ["60-minute endurance with moderate effort remains ambiguous", { activity: "endurance", durationMinutes: "60", rpe: "6", recoveryWindow: "under-4" }, "routine"],
  ["long endurance with moderate effort", { activity: "endurance", durationMinutes: "180", rpe: "6", recoveryWindow: "under-4" }, "rapid"],
  ["prolonged endurance lower screening boundary", { activity: "endurance", durationMinutes: "120", rpe: "5", recoveryWindow: "4-to-8" }, "rapid"],
  ["moderate endurance below the prolonged screening band", { activity: "endurance", durationMinutes: "119", rpe: "6", recoveryWindow: "under-4" }, "routine"],
  ["long easy endurance does not qualify by duration alone", { activity: "endurance", durationMinutes: "180", rpe: "4", recoveryWindow: "under-4" }, "routine"],
  ["60-minute demanding HIIT", { activity: "hiit", durationMinutes: "60", rpe: "7", recoveryWindow: "under-4" }, "rapid"],
  ["75-minute demanding HIIT", { activity: "hiit", durationMinutes: "75", rpe: "8", recoveryWindow: "4-to-8" }, "rapid"],
  ["sustained HIIT and short turnaround", { activity: "hiit", durationMinutes: "120", rpe: "8", recoveryWindow: "under-4" }, "rapid"],
  ["60-minute demanding mixed conditioning", { activity: "mixed", durationMinutes: "60", rpe: "7", recoveryWindow: "4-to-8" }, "rapid"],
  ["90-minute demanding mixed conditioning", { activity: "mixed", durationMinutes: "90", rpe: "8", recoveryWindow: "under-4" }, "rapid"],
  ["sustained mixed and short turnaround", { activity: "mixed", durationMinutes: "120", rpe: "8", recoveryWindow: "4-to-8" }, "rapid"],
  ["long moderate mixed conditioning remains ambiguous", { activity: "mixed", durationMinutes: "120", rpe: "6", recoveryWindow: "under-4" }, "routine"],
  ["long moderate HIIT-labelled activity remains ambiguous", { activity: "hiit", durationMinutes: "120", rpe: "6", recoveryWindow: "under-4" }, "routine"],
  ["hard recovery-labelled activity remains ambiguous", { activity: "recovery", durationMinutes: "120", rpe: "8", recoveryWindow: "under-4" }, "routine"],
]) {
  test(`carbohydrate classification: ${label}`, () => {
    const output = result(overrides).carbohydrate;
    assert.equal(output.kind, expected);
    assert.deepEqual(plain(output.gramsPerHour), expected === "rapid" ? { min: 80, max: 96 } : null);
  });
}

for (const window of rules.recoveryOptions) {
  test(`demanding conditioning and prolonged endurance recovery window: ${window.label}`, () => {
    const workouts = [
      ...["endurance", "hiit", "mixed"].flatMap((activity) => ["60", "75", "90"].map((durationMinutes) => ({ activity, durationMinutes, rpe: "7" }))),
      { activity: "endurance", durationMinutes: "120", rpe: "8" },
      { activity: "endurance", durationMinutes: "180", rpe: "5" },
    ];
    for (const workout of workouts) {
      const output = result({ ...workout, recoveryWindow: window.value }).carbohydrate;
      const rapid = ["under-4", "4-to-8"].includes(window.value);
      assert.equal(output.kind, rapid ? "rapid" : "routine", JSON.stringify(workout));
      assert.deepEqual(plain(output.gramsPerHour), rapid ? { min: 80, max: 96 } : null);
      assert.match(output.reason, /potentially meaningful glycogen demand/);
      assert.doesNotMatch(JSON.stringify(output), /\d\s*%/);
      if (rapid) {
        assert.match(output.explanation, /Only if this session caused meaningful glycogen depletion/);
        assert.match(output.explanation, /another demanding session is less than 8 hours away/);
        assert.match(output.explanation, /1\.0–1\.2 g\/kg\/hour/);
        assert.match(output.explanation, /hourly strategy, not a universal single-meal/);
        assert.match(output.reason, /do not establish how much glycogen/);
        assert.match(output.reason, /or confirm depletion/);
      } else {
        assert.match(output.reason, /not measured depletion/);
        assert.match(output.reason, /recovery across meals/);
      }
    }
  });
}

test("brief high-RPE sessions do not automatically justify hourly carbohydrate", () => {
  for (const activity of ["endurance", "hiit", "mixed"]) {
    for (const durationMinutes of ["10", "20", "30", "45", "59"]) {
      for (const recoveryWindow of ["under-4", "4-to-8"]) {
        const output = result({ activity, durationMinutes, rpe: "10", recoveryWindow }).carbohydrate;
        assert.equal(output.kind, "routine");
        assert.equal(output.gramsPerHour, null);
        assert.match(output.reason, /does not mean no glycogen was used/);
      }
    }
  }
});

test("low-intensity recovery stays qualitative even with a short turnaround", () => {
  for (const window of rules.recoveryOptions) {
    const output = result({ activity: "recovery", durationMinutes: "30", rpe: "2", recoveryWindow: window.value }).carbohydrate;
    assert.equal(output.kind, "low");
    assert.equal(output.gramsPerHour, null);
    assert.match(output.reason, /not a measurement of glycogen stores/);
  }
});

test("age, height and goal change context without changing numerical ranges", () => {
  const exercise = { activity: "endurance", durationMinutes: "120", rpe: "8", recoveryWindow: "under-4" };
  const baseline = result(exercise);
  for (const age of ["18", "64", "65", "90"]) {
    for (const heightCm of ["140", "180", "210"]) {
      for (const goal of rules.goalOptions) {
        const output = result({ ...exercise, age, heightCm, goal: goal.value });
        assert.deepEqual([output.protein.minGrams, output.protein.maxGrams], [20, 32]);
        assert.deepEqual(plain(output.carbohydrate.gramsPerHour), plain(baseline.carbohydrate.gramsPerHour));
        assert.match(output.heightGuidance, /does not adjust/);
      }
    }
  }
  assert.match(result({ age: "70" }).ageGuidance, /upper end/);
  assert.match(result({ goal: "fat-loss" }).goalGuidance, /Avoid automatically cutting/);
});

test("all sweat levels give qualitative advice without fabricated quantities", () => {
  for (const sweat of rules.sweatOptions) {
    const output = result({ sweat: sweat.value });
    assert.equal(typeof output.hydration.advice, "string");
    assert.match(output.hydration.reason, /cannot quantify fluid or sodium loss/);
    assert.doesNotMatch(JSON.stringify(output.hydration), /\d/);
    assert.deepEqual(Object.keys(output.hydration), ["advice", "reason"]);
  }
  assert.notEqual(result({ sweat: "low" }).hydration.advice, result({ sweat: "high" }).hydration.advice);
});

test("operational thresholds are explicitly described as coaching heuristics", () => {
  assert.match(rules.recoveryHeuristicsExplanation, /coaching heuristics/);
  assert.match(rules.recoveryHeuristicsExplanation, /not validated measurements/);
  assert.match(rules.recoveryHeuristicsExplanation, /not.*physiological cutoffs/);
  assert.match(rules.recoveryHeuristicsExplanation, /do not mean glycogen demand suddenly changes/);
  assert.match(rules.recoveryHeuristicsExplanation, /60 minutes at session RPE 7–10/);
  assert.match(rules.recoveryHeuristicsExplanation, /120 minutes at RPE 5–10/);
  assert.match(rules.recoveryHeuristicsExplanation, /Other combinations default to routine/);
  assert.match(rules.recoveryHeuristicsExplanation, /only if meaningful glycogen depletion actually occurred/);
});

// A small deterministic hook driver exercises the component/page event handlers
// and effects, not a duplicate implementation. Markup checks do not measure layout.
function hookDriver(create) {
  const slots = [];
  let cursor = 0;
  let effects = [];
  const same = (left, right) => left && right && left.length === right.length && left.every((value, i) => Object.is(value, right[i]));
  const hooks = {
    ...React,
    useState(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { value: typeof initial === "function" ? initial() : initial };
      return [slots[index].value, (next) => { slots[index].value = typeof next === "function" ? next(slots[index].value) : next; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!slots[index]) slots[index] = { current: initial };
      return slots[index];
    },
    useMemo(callback, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) slots[index] = { value: callback(), deps };
      return slots[index].value;
    },
    useCallback(callback, deps) { return hooks.useMemo(() => callback, deps); },
    useId() { return hooks.useMemo(() => "fixture-calculator", []); },
    useEffect(callback, deps) {
      const index = cursor++;
      if (!slots[index] || !same(slots[index].deps, deps)) {
        const previous = slots[index];
        slots[index] = { deps };
        effects.push(() => { previous?.cleanup?.(); slots[index].cleanup = callback(); });
      }
    },
  };
  const Component = create(hooks);
  return {
    render(props = {}) {
      cursor = 0;
      effects = [];
      const tree = Component(props);
      effects.forEach((effect) => effect());
      return tree;
    },
    async settle() { await new Promise(setImmediate); },
  };
}

function nodes(tree, predicate, ancestors = []) {
  if (!React.isValidElement(tree)) {
    return Array.isArray(tree) ? tree.flatMap((node) => nodes(node, predicate, ancestors)) : [];
  }
  return [
    ...(predicate(tree) ? [{ node: tree, ancestors }] : []),
    ...nodes(tree.props.children, predicate, [...ancestors, tree]),
  ];
}
function ImageStub({ src, alt, loading }) { return React.createElement("img", { src, alt, loading }); }
function calculatorDriver() {
  return hookDriver((hooks) => loadSource(componentPath, {
    react: hooks, "react/jsx-runtime": jsx, "next/image": ImageStub,
    "../../../lib/postWorkoutNutritionCalculator": rules,
    "../../../lib/postWorkoutCarbohydrateMeal": mealRules,
    "./PostWorkoutRecoveryEducation": recoveryEducation,
    "./PostWorkoutDailyCarbohydrateReference": dailyComponent,
  }).default);
}
function control(tree, name) {
  return nodes(tree, (node) => ["input", "select"].includes(node.type) && node.props.name === name)[0].node;
}
function fillCalculator(driver, values = base) {
  for (const [name, value] of Object.entries(values)) {
    control(driver.render(), name).props.onChange({ target: { value } });
  }
  return driver.render();
}

test("calculator updates immediately, removes stale results, and resets without side effects", () => {
  const driver = calculatorDriver();
  assert.doesNotMatch(renderToStaticMarkup(driver.render()), /20–32/);
  let tree = fillCalculator(driver);
  assert.match(renderToStaticMarkup(tree), /20–32/);
  control(tree, "weightKg").props.onChange({ target: { value: "100" } });
  tree = driver.render();
  assert.match(renderToStaticMarkup(tree), /25–40/);
  control(tree, "weightKg").props.onChange({ target: { value: "" } });
  control(tree, "weightKg").props.onBlur();
  tree = driver.render();
  assert.doesNotMatch(renderToStaticMarkup(tree), /25–40/);
  assert.equal(control(tree, "weightKg").props["aria-invalid"], true);
  const reset = nodes(tree, (node) => node.type === "button" && node.props.children === "Clear my entries")[0].node;
  reset.props.onClick();
  tree = driver.render();
  assert.equal(control(tree, "weightKg").props.value, "");
  assert.equal(control(tree, "weightKg").props["aria-invalid"], false);
  let prevented = false;
  nodes(tree, (node) => node.type === "form")[0].node.props.onSubmit({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
});

test("all nine controls have associated labels, stage legends and accessible errors", () => {
  const driver = calculatorDriver();
  let tree = driver.render();
  const controls = nodes(tree, (node) => ["input", "select"].includes(node.type));
  assert.equal(controls.length, 9);
  assert.equal(nodes(tree, (node) => node.type === "fieldset").length, 1);
  assert.equal(new Set(controls.map(({ node }) => node.props.id)).size, 9);
  const html = renderToStaticMarkup(tree);
  for (const { node } of controls) {
    assert.ok(html.includes(`for="${node.props.id}"`));
    assert.equal(node.props.required, true);
  }
  control(tree, "age").props.onBlur();
  tree = driver.render();
  const age = control(tree, "age");
  assert.match(age.props["aria-describedby"], /age-hint.*age-error/);
  assert.match(renderToStaticMarkup(tree), /id="fixture-calculator-age-error"/);
  assert.equal(nodes(tree, (node) => node.props.role === "status").length, 1);
  assert.match(html, /min-h-12/);
  assert.match(html, /data-pwn-input-grid/);
});

test("valid UI shows conditional hourly units, reasons and scientific limitations", () => {
  const driver = calculatorDriver();
  const tree = fillCalculator(driver, { ...base, activity: "endurance", durationMinutes: "120", rpe: "8", recoveryWindow: "under-4" });
  const html = renderToStaticMarkup(tree);
  assert.match(html, /80–96/);
  assert.match(html, /g\/hour/);
  assert.match(html, /Why this guidance/);
  assert.match(html, /not a universal single-meal prescription/);
  assert.match(html, /Nothing is saved or sent/);
  assert.match(html, /medical|Medical/);
});

test("long native-select choices have a wrapping mobile label without changing their values", () => {
  const driver = calculatorDriver();
  const tree = fillCalculator(driver, { ...base, activity: "mixed" });
  const label = nodes(tree, (node) => node.props["data-pwn-selected-option"] !== undefined)
    .find(({ node }) => node.props.children === rules.activityOptions.find((option) => option.value === "mixed").label).node;
  assert.match(label.props.className, /break-words.*sm:hidden/);
  assert.equal(label.props["aria-hidden"], "true"); // Native select already exposes the full option to assistive technology.
  assert.equal(control(tree, "activity").props.value, "mixed");
});

const course = loadSource("src/app/vip-webinars/_components/blueprintCourse.ts");
const blueprint = loadSource("src/app/vip-webinars/_components/BlueprintLesson.tsx", {
  "./PostWorkoutSalesMedia": salesMedia, "./postWorkoutSalesAssets": salesAssets,
  react: React, "react/jsx-runtime": jsx, "next/link": ({href,children}) => React.createElement("a",{href},children), "./BlueprintLesson.module.css": {}, "./blueprintCourse": course,
  "./PostWorkoutWebinarContent": presentation, "./PostWorkoutProteinRequirements": proteinLesson,
  "@/lib/commercialOffers": terms, "@/lib/vipCoaching/intake": {routes: {apply: "/vip-coaching/apply", wait: "/vip-coaching/waitlist"}},
  "@/app/_components/VipCapacity": {useVipAvailability: () => ({state:"open"})},
  "@/app/6-week-transformation/useChallengeWindow": {useChallengeWindow: () => ({challenge:{amountCents:9950}})},
});
const guidedProps = tree => nodes(tree, n => n.type === blueprint.default)[0].node.props;

function CalculatorMarker() { return React.createElement("aside", { "data-calculator": "true" }); }
function pageDriver(options = {}) {
  const currentSlug = options.slug ?? slug;
  const sections = options.sections ?? Array.from({ length: 7 }, (_, i) => ({ id: i === 5 ? sectionId : i === 6 ? membershipSectionId : `section-${i + 1}`, title: `Section ${i + 1}`, position: i + 1 }));
  const completed = options.completed ?? sections.slice(0, 5).map((section) => section.id);
  const blocks = options.blocks ?? [];
  const questions = options.questions ?? [];
  const queries = [];
  const writes = [];
  const redirects = [];
  const storageWrites = [];
  const mediaRequests = [];
  const contentRequests = [];
  const focusCalls = [];
  const timers = [];
  const saveControl = { failures: options.saveFailures ?? 0, storageFailures: options.storageFailures ?? 0,
    throwOnSave: options.throwOnSave ?? false, missingSession: options.missingSaveSession ?? false };
  let sessionReads = 0;
  const session = options.guest ? null : { user: { id: "fixture-user" }, access_token: "fixture-token" };
  const webinar = { id: "fixture-webinar", slug: currentSlug, title: "Fixture webinar", access_tier: options.tier ?? (options.free || currentSlug === slug ? "free" : "vip"), is_published: options.published ?? true };
  const router = { replace(path) { redirects.push(path); }, push(path) { redirects.push(path); } };
  const supabase = {
    auth: { async getSession() { sessionReads++; return { data: { session: sessionReads > 1 && saveControl.missingSession ? null : session }, error: null }; } },
    storage: { from(bucket) { return { getPublicUrl(path) { mediaRequests.push({ bucket, path }); return { data: { publicUrl: `https://assets.example.test/${bucket}/${path}` } }; } }; } },
    from(table) {
      const filters = [];
      const query = {
        select() { return query; },
        eq(key, value) { filters.push([key, value]); return query; },
        in(key, value) { filters.push([key, value]); return query; },
        async upsert(row) {
          writes.push({ table, row: plain(row) });
          if (options.saveGate) await options.saveGate;
          if (saveControl.throwOnSave) throw new Error("Fixture network failure");
          return { error: saveControl.failures-- > 0 ? { message: "Fixture save failure" } : null };
        },
        single() { return Promise.resolve(read()); },
        maybeSingle() { return Promise.resolve(read()); },
        then(resolve, reject) { return Promise.resolve(read()).then(resolve, reject); },
      };
      function read() {
        queries.push({ table, filters: plain(filters) });
        if (table === "vip_webinars") {
          if (filters.some(([key, value]) => key === "is_published" && value !== webinar.is_published)) return { data: null, error: { message: "Not found" } };
          return { data: webinar, error: null };
        }
        const data = {
          User: options.profile ?? { role: "member", subscription_tier: "vip", subscription_status: "active" },
          vip_webinar_sections: sections,
          vip_webinar_section_content: blocks,
          vip_webinar_quiz_questions: questions,
          vip_webinar_user_progress: options.progressPointerOnly ? { current_section_id: sectionId, completed: false } : { completed_section_ids: completed },
        };
        assert.ok(Object.hasOwn(data, table), `Unexpected table: ${table}`);
        return { data: data[table], error: null };
      }
      return query;
    },
  };
  const driver = hookDriver((hooks) => loadSource(pagePath, {
    react: hooks, "react/jsx-runtime": jsx,
    "next/link": ({ href, children }) => React.createElement("a", { href }, children),
    "next/image": ImageStub,
    "next/dynamic": () => CalculatorMarker,
    "next/navigation": { useParams: () => ({ slug: currentSlug }), useRouter: () => router },
    "../../../lib/supabaseClient": { createBrowserSupabaseClient: () => supabase },
    "../_components/PostWorkoutWebinarContent": presentation,
    "../_components/PostWorkoutWebinar.module.css": { masterclass: "post-workout-masterclass-fixture" },
    "../_components/PostWorkoutQuizResults": quizResults,
    "../_components/PostWorkoutProteinRequirements": proteinLesson,
    "../_components/PostWorkoutSales": sales,
    "../_components/BlueprintLesson": blueprint,
    "../_components/blueprintCourse": course,
  }, {
    process: { env: { NODE_ENV: options.environment ?? "production" } },
    console,
    document: { querySelector(selector){ return this.getElementById("pwn-options").querySelector(selector); }, getElementById(id) { return { querySelector(selector) { return {
      focus(options) { focusCalls.push({ action: "focus", id, selector, options }); },
      scrollIntoView(options) { focusCalls.push({ action: "scroll", id, selector, options }); },
    }; } }; } },
    window: {
      location: {hash: options.hash || ""}, history: {replaceState() {}},
      localStorage: { getItem() { return options.progressPointerOnly ? null : JSON.stringify(completed); }, setItem(key, value) {
        if (saveControl.storageFailures-- > 0) throw new Error("Fixture browser storage unavailable");
        storageWrites.push({ key, value });
      } },
      setTimeout(callback, delay) { timers.push({ callback, delay }); },
      matchMedia() { return { matches: options.reducedMotion ?? false }; },
    },
    async fetch(url, request) {
      if (url === "/api/post-workout-webinar") {
        contentRequests.push({ url, request });
        assert.equal(currentSlug, slug);
        assert.equal(request.credentials, "same-origin");
        assert.equal(request.headers.Authorization, session ? "Bearer fixture-token" : undefined);
        const status = !webinar.is_published ? 404 : options.registered || (session && options.subscriber !== false) ? 200 : 403;
        return { ok: status === 200, status, async json() {
          return status === 200 ? { webinar, sections, contentBlocks: blocks, quizQuestions: questions } : { error: "Unavailable" };
        } };
      }
      assert.equal(Boolean(options.guest), true, "No network calls expected for authenticated fixtures");
      if (String(url).startsWith("/api/free-webinar-access")) return { ok: true, async json() { return { valid: Boolean(options.free && currentSlug === "an-introduction-to-performance-nutrition") }; } };
      assert.equal(url, "/api/free-webinar-content");
      return { ok: true, async json() { return { sections, contentBlocks: blocks, quizQuestions: questions }; } };
    },
  }).default);
  return { ...driver, queries, writes, redirects, storageWrites, mediaRequests, contentRequests, sections, completed, focusCalls, timers, saveControl,
    async loaded() { driver.render(); await driver.settle(); return driver.render(); },
  };
}

test("mounts only in exact Section 6, inside its unlocked boundary, with the verified hero", async () => {
  const driver = pageDriver();
  const tree = await driver.loaded();
  const calculators = nodes(tree, (node) => node.type === CalculatorMarker);
  assert.equal(calculators.length, 1);
  assert.ok(calculators[0].ancestors.some((node) => node.type === "article" && node.key === sectionId));
  assert.ok(calculators[0].ancestors.some((node) => node.props["aria-hidden"] === false));
  const hero = nodes(tree, (node) => node.type === presentation.PostWorkoutSectionHero);
  assert.equal(hero.length, 1);
  assert.match(hero[0].node.props.src, new RegExp(heroPath.replaceAll(".", "\\.")));
  assert.ok(hero[0].ancestors.some((node) => node.props["aria-hidden"] === false));
  assert.deepEqual(driver.mediaRequests, [{ bucket: "vip-webinar-thumbnails", path: heroPath }]);
  const target = nodes(tree, (node) => node.type === "article" && node.key === sectionId)[0].node;
  assert.doesNotMatch(renderToStaticMarkup(target), /Content for this section is coming soon/);
  assert.equal(driver.writes.length, 0);
  assert.equal(driver.storageWrites.length, 0);
});

for (const otherSlug of ["an-introduction-to-performance-nutrition", "insulin-resistance-what-it-is-and-what-does-it-affect", "another-webinar"]) {
  test(`never mounts in ${otherSlug}, even with the same section ID`, async () => {
    const driver = pageDriver({ slug: otherSlug });
    assert.equal(nodes(await driver.loaded(), (node) => node.type === CalculatorMarker).length, 0);
    assert.equal(driver.mediaRequests.length, 0);
  });
}

test("same slug and sixth position with the wrong UUID do not mount the calculator", async () => {
  const driver = pageDriver({ sections: Array.from({ length: 7 }, (_, i) => ({
    id: `different-${i}`, title: i === 5 ? "Your Free Post-Workout Nutrition Calculator" : `Section ${i + 1}`, position: i + 1,
  })) });
  const tree = await driver.loaded();
  assert.equal(nodes(tree, (node) => node.type === CalculatorMarker).length, 0);
  assert.equal(nodes(tree, (node) => node.type === presentation.PostWorkoutSectionHero).length, 0);
  assert.match(renderToStaticMarkup(tree), /Content for this section is coming soon/);
});

test("locked Section 6 has no calculator or media request and Section 7 remains locked", async () => {
  const driver = pageDriver({ completed: [] });
  const tree = await driver.loaded();
  assert.equal(nodes(tree, (node) => node.type === CalculatorMarker).length, 0);
  assert.equal(driver.mediaRequests.length, 0);
  const target = nodes(tree, (node) => node.type === "article" && node.key === sectionId)[0].node;
  assert.equal(nodes(target, (node) => node.props.inert === true).length, 1);
});

test("existing blocks are preserved and an existing hero is not duplicated", async () => {
  const driver = pageDriver({ blocks: [
    { id: "hero", section_id: sectionId, content_type: "image", media_url: `https://assets.example.test/${heroPath}?token=fixture`, title: "Existing hero", position: 1 },
    { id: "text", section_id: sectionId, content_type: "text", title: "Keep this content", content: "Original teaching", position: 2 },
    { id: "video", section_id: sectionId, content_type: "video", title: "Coach Mike — Video Coming Soon", position: 3 },
  ] });
  const tree = await driver.loaded();
  assert.equal(nodes(tree, (node) => node.type === CalculatorMarker)[0].node.props.heroUrl, undefined);
  assert.equal(driver.mediaRequests.length, 0);
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Existing hero/);
  assert.match(html, /Original teaching/);
  assert.match(html, /Coach Mike video coming soon/);
  assert.equal(nodes(tree, (node) => node.type === "video").length, 0);
});

test("zero-question Section 6 completes explicitly without ever opening an empty quiz", async () => {
  const driver = pageDriver();
  let tree = await driver.loaded();
  const target = nodes(tree, (node) => node.type === "article" && node.key === sectionId)[0].node;
  assert.doesNotMatch(renderToStaticMarkup(target), /Take quiz/);
  assert.equal(driver.writes.length, 0);
  await nodes(target, (node) => node.type === "button" && node.props.children === "Complete section and continue")[0].node.props.onClick();
  assert.doesNotMatch(renderToStaticMarkup(driver.render()), /does not have quiz questions yet|Check answers/);
  tree = driver.render();
  assert.deepEqual(driver.writes, [{ table: "vip_webinar_user_progress", row: {
    user_id: "fixture-user", webinar_id: "fixture-webinar", completed_section_ids: [...driver.completed, sectionId], updated_at: driver.writes[0].row.updated_at,
  } }]);
  const seventh = nodes(tree, (node) => node.type === "article" && node.key === membershipSectionId)[0].node;
  assert.equal(nodes(seventh, (node) => node.props.inert === true).length, 0);
  assert.equal(driver.redirects.length, 0);
});

test("existing quiz answers still gate completion and preserve previous progress", async () => {
  const driver = pageDriver({ questions: [{ id: "question-6", section_id: sectionId, question_text: "Fixture question", options: ["Incorrect", "Correct"], correct_answer: "Correct" }] });
  let tree = await driver.loaded();
  const target = nodes(tree, (node) => node.type === "article" && node.key === sectionId)[0].node;
  nodes(target, (node) => node.type === "button" && node.props.children === "Take quiz")[0].node.props.onClick();
  tree = driver.render();
  const submit = () => nodes(tree, (node) => node.type === "button" && node.props.children === "Check answers")[0].node;
  assert.equal(submit().props.disabled, true);
  nodes(tree, (node) => node.type === "input" && node.props.value === "Incorrect")[0].node.props.onChange({ target: { value: "Incorrect" } });
  tree = driver.render();
  await submit().props.onClick();
  tree = driver.render();
  assert.match(renderToStaticMarkup(tree), /Review your answers/);
  assert.equal(driver.writes.length, 0);
  nodes(tree, (node) => node.type === quizResults.PostWorkoutQuizResults)[0].node.props.onReview();
  tree = driver.render();
  nodes(tree, (node) => node.type === "input" && node.props.value === "Correct")[0].node.props.onChange({ target: { value: "Correct" } });
  tree = driver.render();
  await submit().props.onClick();
  assert.deepEqual(driver.writes[0].row.completed_section_ids, [...driver.completed, sectionId]);
});

for (const environment of ["production", "development"]) {
  test(`unpublished target stays unavailable in ${environment}`, async () => {
    const driver = pageDriver({ published: false, environment });
    assert.equal(nodes(await driver.loaded(), (node) => node.type === CalculatorMarker).length, 0);
    assert.equal(driver.contentRequests.length, 1);
    assert.equal(driver.queries.length, 0);
    assert.equal(driver.queries.some((query) => query.table === "vip_webinar_sections"), false);
  });
}

test("unregistered unpaid accounts and guests cannot reach the calculator", async () => {
  for (const options of [{ subscriber: false }, { guest: true }]) {
    const driver = pageDriver(options);
    const tree = await driver.loaded();
    assert.equal(nodes(tree, (node) => node.type === CalculatorMarker).length, 0);
    assert.equal(driver.queries.some((query) => query.table === "vip_webinar_sections"), false);
    assert.equal(driver.writes.length, 0);
    assert.deepEqual(driver.redirects, [`/vip-webinars/${slug}/register`]);
  }
});

for (const guest of [true, false]) {
  test(`registered ${guest ? "guest" : "unpaid account"} completes Section 6 and unlocks the membership CTA`, async () => {
    const driver = pageDriver({ guest, subscriber: false, registered: true });
    let tree = await driver.loaded();
    assert.equal(nodes(tree, (node) => node.type === CalculatorMarker).length, 1);
    const section = () => nodes(tree, (node) => node.type === "article" && node.key === sectionId)[0].node;
    await nodes(section(), (node) => node.type === "button" && node.props.children === "Complete section and continue")[0].node.props.onClick();
    tree = driver.render();
    checkOffers(renderToStaticMarkup(tree));
    assert.deepEqual(guest ? JSON.parse(driver.storageWrites[0].value) : driver.writes[0].row.completed_section_ids, [...driver.completed, sectionId]);
    assert.equal(guest ? driver.writes.length : driver.storageWrites.length, 0);
    assert.ok(driver.queries.every((query) => query.table === "vip_webinar_user_progress"));
  });
}

test("restricted webinars require sign-in and the existing VIP entitlement", async () => {
  const slug = "insulin-resistance-what-it-is-and-what-does-it-affect";
  const guest = pageDriver({slug, guest:true});
  await guest.loaded();
  assert.deepEqual(guest.redirects, ["/login?redirect="+encodeURIComponent("/vip-webinars/"+slug)]);
  assert.deepEqual(guest.queries.map(q=>q.table), ["vip_webinars"]);
  for (const [subscription_tier,subscription_status,allowed] of [
    ["vip","active",true], ["vip","trial",true], ["vip","expired",false], ["app","active",false],
  ]) {
    const driver = pageDriver({slug,profile:{role:"member",subscription_tier,subscription_status}});
    const html = renderToStaticMarkup(await driver.loaded());
    assert.equal(driver.queries.some(q=>q.table==="vip_webinar_sections"),allowed);
    assert.equal(html.includes("VIP access required"),!allowed);
    assert.equal(driver.writes.length,0);
  }
  for (const tier of ["app","transformation","unknown"]) {
    const driver = pageDriver({slug,tier});
    assert.match(renderToStaticMarkup(await driver.loaded()),/Access to this webinar is not currently available/);
    assert.deepEqual(driver.queries.map(q=>q.table), ["vip_webinars"]);
  }
});

test("registered introductory guests retain local progress and the existing assessment flow", async () => {
  const driver = pageDriver({ slug: "an-introduction-to-performance-nutrition", guest: true, free: true, sections: [{ id: "intro-section", title: "Intro" }], completed: [] });
  let tree = await driver.loaded();
  assert.equal(nodes(tree, (node) => node.type === CalculatorMarker).length, 0);
  nodes(tree, (node) => node.type === "button" && node.props.children === "Take quiz")[0].node.props.onClick();
  tree = driver.render();
  await nodes(tree, (node) => node.type === "button" && node.props.children === "Check answers")[0].node.props.onClick();
  tree = driver.render();
  assert.equal(driver.writes.length, 0);
  assert.deepEqual(driver.storageWrites, [{ key: "elite-pocket-pt:free-webinar-progress:an-introduction-to-performance-nutrition", value: '["intro-section"]' }]);
  assert.match(renderToStaticMarkup(tree), /Build Your Performance Nutrition Starting Point/);
});

function sectionNode(tree, id) {
  return nodes(tree, (node) => node.type === "article" && node.key === id)[0].node;
}

function learnerMarkup(tree) {
  // React 19 hoists image preload links ahead of the body. Check image placement,
  // not resource hints, when asserting learner-visible ordering and duplicates.
  return renderToStaticMarkup(tree).replace(/<link\b[^>]*>/g, "");
}

test("Section 6 renders one hero, then its database introduction, then the calculator", async () => {
  const intro = { id: "intro", section_id: sectionId, content_type: "text", title: "Your Personalised Post-Workout Nutrition Calculator", body: "EDUCATIONAL INTRODUCTION\n\nApply the science to your next recovery meal.", sort_order: 1 };
  const driver = pageDriver({ free: true, blocks: [intro] });
  const html = learnerMarkup(sectionNode(await driver.loaded(), sectionId));
  assert.equal((html.match(/<img /g) || []).length, 1);
  assert.ok(html.indexOf(heroPath) < html.indexOf("EDUCATIONAL INTRODUCTION"));
  assert.ok(html.indexOf("EDUCATIONAL INTRODUCTION") < html.indexOf('data-calculator="true"'));
  assert.equal((html.match(/data-calculator="true"/g) || []).length, 1);
  assert.equal(driver.writes.length, 0);
});

test("late and repeated database hero references become one leading hero without moving other images", async () => {
  const blocks = [
    { id: "intro", section_id: sectionId, content_type: "text", body: "Educational introduction remains here.", sort_order: 1 },
    { id: "other-image", section_id: sectionId, content_type: "image", media_url: "https://assets.example.test/another.png", title: "Other image", sort_order: 2 },
    { id: "hero", section_id: sectionId, content_type: "image", media_url: `https://assets.example.test/${heroPath}?token=fixture`, title: "Verified hero", sort_order: 3 },
    { id: "hero-copy", section_id: sectionId, content_type: "image", media_url: `https://assets.example.test/${heroPath}#copy`, sort_order: 4 },
  ];
  const before = JSON.stringify(blocks);
  const driver = pageDriver({ blocks });
  const html = learnerMarkup(sectionNode(await driver.loaded(), sectionId));
  assert.equal((html.match(/post-workout-section-6-hero\.png/g) || []).length, 1);
  assert.ok(html.indexOf(heroPath) < html.indexOf("Educational introduction"));
  assert.ok(html.indexOf("Educational introduction") < html.indexOf("another.png"));
  assert.match(html, /token=fixture/);
  assert.equal(driver.mediaRequests.length, 0);
  assert.equal(JSON.stringify(blocks), before);
});

test("a bucket-relative hero reference resolves through the existing public asset helper", async () => {
  const driver = pageDriver({ blocks: [{ id: "hero", section_id: sectionId, content_type: "image", media_url: heroPath }] });
  const tree = await driver.loaded();
  assert.match(nodes(tree, (node) => node.type === presentation.PostWorkoutSectionHero)[0].node.props.src, /^https:\/\//);
  assert.equal(driver.mediaRequests.length, 1);
});

test("post-workout video placeholders never expose authoring bodies or a playable control", async () => {
  const blocks = [
    "Reserved for a 20–30-second introduction. Film after the webinar is complete.",
    "INTERNAL ONLY: Do not generate a substitute video.",
    "Unlabelled production comments must also stay hidden.",
  ].map((body, i) => ({ id: `video-${i}`, section_id: sectionId, content_type: "video", title: "Internal working title", body, media_url: null, sort_order: i }));
  const before = JSON.stringify(blocks);
  const driver = pageDriver({ blocks });
  const tree = sectionNode(await driver.loaded(), sectionId);
  const html = renderToStaticMarkup(tree);
  assert.equal((html.match(/Coach Mike video coming soon/g) || []).length, blocks.length);
  assert.doesNotMatch(html, /Reserved|Film after|INTERNAL|substitute|Unlabelled|Internal working title|<video|<iframe/);
  assert.equal(nodes(tree, (node) => node.type === "button").length, 1); // Existing quiz action only.
  assert.equal(JSON.stringify(blocks), before);
});

test("real video URLs and educational captions remain intact", async () => {
  const mediaUrl = "https://assets.example.test/coach-mike.mp4?version=1";
  const driver = pageDriver({ blocks: [{ id: "video", section_id: sectionId, content_type: "video", media_url: mediaUrl, title: "Recovery explained", body: "Protein supports recovery.\n\nProduction note: Replace the rough cut." }] });
  const tree = sectionNode(await driver.loaded(), sectionId);
  const video = nodes(tree, (node) => node.type === "video")[0].node;
  assert.equal(video.props.src, mediaUrl);
  assert.equal(video.props.controls, true);
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Protein supports recovery/);
  assert.doesNotMatch(html, /Production note|rough cut|Coach Mike video coming soon/);
});

test("infographic explanation follows its image, filters production notes and avoids a repeated title", async () => {
  const body = "THE RECOVERY EQUATION\n\nProtein supports repair.\n\nProduction note:\nUse a blue background.\n\nCarbohydrates support refuelling.\n\n<!-- Development comment: unfinished -->\n\nDo not generate a substitute image.";
  const blocks = [
    { id: "info", section_id: sectionId, content_type: "infographic", title: "THE RECOVERY EQUATION", body, media_url: "https://assets.example.test/equation.png", sort_order: 1 },
    { id: "following", section_id: sectionId, content_type: "text", body: "Following lesson stays after the infographic.", sort_order: 2 },
  ];
  const driver = pageDriver({ blocks });
  const html = learnerMarkup(sectionNode(await driver.loaded(), sectionId));
  assert.ok(html.indexOf("equation.png") < html.indexOf("Read the infographic explanation"));
  assert.ok(html.indexOf("Carbohydrates support refuelling") < html.indexOf("Following lesson"));
  assert.match(html, /Protein supports repair/);
  assert.doesNotMatch(html, /Production note|blue background|Development comment|unfinished|substitute image/);
  const explanation = presentation.learnerFacingMediaBody(body, "THE RECOVERY EQUATION");
  assert.equal(explanation, "Protein supports repair.\n\nCarbohydrates support refuelling.");
  assert.equal(blocks[0].body, body);
});

test("an empty or production-only infographic explanation creates no empty disclosure", () => {
  for (const body of ["", "Figure title", "INTERNAL ONLY\nDesigner instructions here.", "Reserved for an infographic.\n\nTODO: insert final art."]) {
    const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutInfographicExplanation, { body, title: "Figure title" }));
    assert.equal(html, "");
  }
});

test("explicit inline media notes are removed without removing the preceding educational sentence", () => {
  const body = "Protein supports recovery. Production note: Change the illustration.\n\nCarbohydrate replenishes glycogen.\nDevelopment comments:\nReplace the placeholder.";
  assert.equal(presentation.learnerFacingMediaBody(body), "Protein supports recovery.\n\nCarbohydrate replenishes glycogen.");
});

test("post-workout text uses headings, semantic numbered/bulleted lists and explicit line breaks", () => {
  const body = "HOW TO USE IT\r\n\r\n1. Enter your details.\r\n\r\n2. Review your recovery plan.\r\n\r\nQualifications:\r\nM.Sc — Sports Nutrition\r\nBA (Hons) — Sports Performance\r\n\r\n- Repair\r\n- Refuel\r\n\r\n## Practical application\r\nProtein: 0.25–0.40 g/kg per feeding.";
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, { body }));
  assert.match(html, /<h4[^>]*>HOW TO USE IT<\/h4>/);
  assert.match(html, /<ol[^>]*start="1"/);
  assert.match(html, /<li[^>]*value="2"[^>]*>Review your recovery plan/);
  assert.match(html, /Qualifications:<br\/>M.Sc — Sports Nutrition<br\/>BA/);
  assert.match(html, /<ul/);
  assert.match(html, /<h4[^>]*>Practical application<\/h4>/);
  assert.match(html, /0.25–0.40 g\/kg/);
  assert.doesNotMatch(html, /##/);
});

test("numbered lists retain starting numbers, restarts and indented continuation text", () => {
  const blocks = plain(presentation.parsePostWorkoutText("3) First option\n  Additional explanation\n4) Second option\n\n1. A fresh list\n\n0.25 g/kg is a decimal, not a list."));
  assert.deepEqual(blocks, [
    { kind: "ordered", items: [{ number: 3, text: "First option\nAdditional explanation" }, { number: 4, text: "Second option" }] },
    { kind: "ordered", items: [{ number: 1, text: "A fresh list" }] },
    { kind: "paragraph", text: "0.25 g/kg is a decimal, not a list." },
  ]);
});

test("text stays escaped and no HTML or links are executed from database content", () => {
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, { body: '<script>alert(1)</script>\nhttps://example.test/lesson' }));
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script|<a /);
});

const longDropdownBody = "Consider these recovery examples.\n\nMYTH 1: Every workout empties glycogen stores.\n\nSCIENCE:\nGlycogen use varies with the session.\n\nMYTH 2 — You must drink a shake immediately.\n\nSCIENCE:\nA normal meal can provide protein.\n\nTHE COACHING TAKEAWAY:\n\nMatch recovery to your training.";

test("long dropdowns split only at authored headings and retain every word in order", () => {
  const parts = plain(presentation.splitPostWorkoutDropdown(longDropdownBody));
  assert.equal(parts.length, 4);
  assert.equal(parts[0].title, null);
  assert.equal(parts[3].title, null);
  const reconstructed = parts.map((part) => [part.title, part.body].filter(Boolean).join("\n")).join("\n");
  assert.equal(reconstructed.replace(/\s+/g, " ").trim(), longDropdownBody.replace(/\s+/g, " ").trim());
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutDropdown, { title: "Myth vs Science", body: longDropdownBody }));
  assert.equal((html.match(/<details/g) || []).length, 2);
  assert.equal((html.match(/<summary/g) || []).length, 2);
  assert.match(html, /Consider these recovery examples/);
  assert.match(html, /Match recovery to your training/);
  assert.doesNotMatch(html, /<details open/);
});

test("scenario dropdown headings work and unfamiliar bodies stay whole", () => {
  const scenarios = "SCENARIO 1 — THE EVERYDAY GYM USER\n\nA balanced meal can support recovery.\n\nSCENARIO 2 — THE DOUBLE-SESSION ATHLETE\n\nPlan for the short turnaround.\n\nTHE TAKEAWAY\n\nConsider what comes next.";
  assert.equal(presentation.splitPostWorkoutDropdown(scenarios).filter((part) => part.title).length, 2);
  const body = "An unstructured teaching passage.\n\nKeep every paragraph intact.";
  assert.deepEqual(plain(presentation.splitPostWorkoutDropdown(body)), [{ title: null, body }]);
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutDropdown, { title: "Read more", body }));
  assert.equal((html.match(/<details/g) || []).length, 1);
  assert.match(html, /Keep every paragraph intact/);
});

test("post-workout fallback dropdowns use the improved presentation", async () => {
  const driver = pageDriver({ blocks: [{ id: "dropdown", section_id: sectionId, content_type: "dropdown", title: "Myth vs Science", body: longDropdownBody, dropdown_items: null }] });
  const tree = await driver.loaded();
  assert.equal(nodes(tree, (node) => node.type === presentation.PostWorkoutDropdown).length, 1);
  assert.match(renderToStaticMarkup(tree), /Match recovery to your training/);
});

test("structured dropdown_items keep their existing accordion behaviour and content", async () => {
  const driver = pageDriver({ blocks: [{ id: "dropdown", section_id: sectionId, content_type: "dropdown", title: "Structured", body: "Fallback should not replace structured items.", dropdown_items: [{ title: "First item", content: "First teaching point." }, { heading: "Second item", body: "Second teaching point." }] }] });
  let tree = await driver.loaded();
  assert.equal(nodes(tree, (node) => node.type === presentation.PostWorkoutDropdown).length, 0);
  const accordions = nodes(tree, (node) => node.type.name === "WebinarAccordion");
  assert.equal(accordions.length, 2);
  assert.deepEqual(accordions.map(({ node }) => [node.props.title, node.props.body]), [["First item", "First teaching point."], ["Second item", "Second teaching point."]]);
  function renderFirstAccordion() {
    tree = driver.render();
    const item = nodes(tree, (node) => node.type.name === "WebinarAccordion")[0].node;
    return item.type(item.props);
  }
  let accordion = renderFirstAccordion();
  let button = nodes(accordion, (node) => node.type === "button")[0].node;
  assert.equal(button.props["aria-expanded"], false);
  button.props.onClick();
  accordion = renderFirstAccordion();
  button = nodes(accordion, (node) => node.type === "button")[0].node;
  assert.equal(button.props["aria-expanded"], true);
  assert.match(renderToStaticMarkup(accordion), /First teaching point/);
  button.props.onClick();
  assert.equal(nodes(renderFirstAccordion(), (node) => node.type === "button")[0].node.props["aria-expanded"], false);
});

test("title matching normalizes whitespace without deleting letter s", async () => {
  for (const [sectionTitle, imageTitle, expectedHeadingCount] of [["Sports Science", " Sports\t Science ", 0], ["Mas", "Mass", 1]]) {
    const driver = pageDriver({ sections: [{ id: "title-fixture", title: sectionTitle }], completed: [], blocks: [{ id: "image", section_id: "title-fixture", content_type: "image", title: imageTitle, media_url: "https://assets.example.test/title.png" }] });
    const tree = await driver.loaded();
    assert.equal(nodes(tree, (node) => node.type === "h3").length, expectedHeadingCount);
  }
});

const ctaLabel = "Start Your Membership";
const completedToSix = ["section-1", "section-2", "section-3", "section-4", "section-5", sectionId];

test("Section 7 sales CTA follows approved content, precedes the quiz and stays inside its access boundary", async () => {
  const driver = pageDriver({ free: true, completed: completedToSix, blocks: [{ id: "sales", section_id: membershipSectionId, content_type: "text", body: "Final sales message." }] });
  const tree = await driver.loaded();
  const component = nodes(tree, (node) => node.type === sales.default);
  assert.equal(component.length, 1);
  assert.ok(component[0].ancestors.some((node) => node.type === "article" && node.key === membershipSectionId));
  assert.ok(component[0].ancestors.some((node) => node.props["aria-hidden"] === false));
  const html = renderToStaticMarkup(sectionNode(tree, membershipSectionId));
  checkOffers(html);
  assert.ok(html.indexOf("Final sales message") < html.lastIndexOf(ctaLabel));
  assert.ok(html.lastIndexOf(ctaLabel) < html.indexOf("Complete section and continue"));
  assert.equal(driver.writes.length, 0);
  assert.equal(driver.redirects.length, 0);
});

for (const [label, options] of [
  ["locked Section 7", {}],
  ["wrong UUID in seventh position", { completed: completedToSix, sections: [...completedToSix, "wrong-section-7"].map((id, i) => ({ id, title: i === 6 ? "The Elite Pocket PT App" : `Section ${i + 1}`, sort_order: i + 1 })) }],
  ["introductory webinar", { slug: "an-introduction-to-performance-nutrition", completed: completedToSix }],
  ["insulin-resistance webinar", { slug: "insulin-resistance-what-it-is-and-what-does-it-affect", completed: completedToSix }],
  ["unpublished target", { completed: completedToSix, published: false }],
]) {
  test(`membership CTA is absent for ${label}`, async () => {
    const driver = pageDriver(options);
    assert.equal(nodes(await driver.loaded(), (node) => node.type === sales.default).length, 0);
  });
}

for (const otherSlug of ["an-introduction-to-performance-nutrition", "insulin-resistance-what-it-is-and-what-does-it-affect"]) {
  test(`existing content presentation remains unchanged for ${otherSlug}`, async () => {
    const driver = pageDriver({ slug: otherSlug, sections: [{ id: "legacy", title: "Existing lesson" }], completed: [], blocks: [
      { id: "text", section_id: "legacy", content_type: "text", body: "1. Original numbered text\nSecond line" },
      { id: "image", section_id: "legacy", content_type: "infographic", title: "Original infographic", media_url: "https://assets.example.test/legacy.png", body: "Legacy hidden image body" },
      { id: "video", section_id: "legacy", content_type: "video", title: "Original video", body: "Original video description" },
      { id: "dropdown", section_id: "legacy", content_type: "dropdown", title: "Original dropdown", body: longDropdownBody },
    ] });
    const tree = await driver.loaded();
    const html = renderToStaticMarkup(tree);
    assert.match(html, /1\. Original numbered text Second line/);
    assert.match(html, /Original video description/);
    assert.match(html, /VIDEO PLACEHOLDER/);
    assert.doesNotMatch(html, /<ol|<br|Read the infographic explanation|Legacy hidden image body|Coach Mike video coming soon/);
    assert.equal(nodes(tree, (node) => node.type === presentation.PostWorkoutDropdown).length, 0);
    assert.equal(nodes(tree, (node) => node.type.name === "WebinarAccordion").length, 1);
    assert.doesNotMatch(html, /data-pwn-|data-post-workout|post-workout-masterclass-fixture|Course contents/);
  });
}

const normalizeTeaching = (text) => text.replace(/\s+/g, " ").trim();
function parsedTeachingText(blocks) {
  return blocks.map((block) => block.kind === "ordered" || block.kind === "unordered"
    ? block.items.map((item) => item.text).join(" ") : block.text).join(" ");
}

test("short prose reflows without changing words; substantial paragraphs and explicit larger breaks remain distinct", () => {
  const body = "Training provides a stimulus.\n\nNutrition supports recovery.\n\nBoth depend on context.\n\n\nThis starts a deliberate new paragraph.\n\nA substantial paragraph contains two sentences. Both must remain together.\n\nA separate thought follows.";
  const blocks = plain(presentation.parsePostWorkoutText(body));
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].text, "Training provides a stimulus. Nutrition supports recovery. Both depend on context.");
  assert.equal(blocks[1].text, "This starts a deliberate new paragraph.");
  assert.equal(blocks[2].text, "A substantial paragraph contains two sentences. Both must remain together.");
  assert.equal(normalizeTeaching(parsedTeachingText(blocks)), normalizeTeaching(body));
});

test("editorial grouping preserves scientific quantities, references, equations and credential line breaks", () => {
  const body = "A practical starting range is 0.25–0.40 g/kg.\n\nIt is not a universal maximum.\n\n80 × 0.25 = 20 g\n80 × 0.40 = 32 g\n\nQualifications:\nM.Sc — Sports Nutrition\nBA (Hons) — Sports Performance\n\nREFERENCES\n\nJäger R et al. Protein and Exercise. 2017.\n\nThomas DT et al. Nutrition and Athletic Performance. 2016.";
  const blocks = plain(presentation.parsePostWorkoutText(body));
  assert.equal(normalizeTeaching(parsedTeachingText(blocks)), normalizeTeaching(body));
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, { body }));
  assert.match(html, /80 × 0.25 = 20 g<br\/>80 × 0.40 = 32 g/);
  assert.match(html, /Qualifications:<br\/>M.Sc — Sports Nutrition<br\/>BA/);
  assert.equal(blocks.filter((block) => block.kind === "paragraph" && /et al\./.test(block.text)).length, 2);
});

test("authored scenarios, numbered teaching headings and conclusions gain semantic panels without invented copy", () => {
  const body = "QUESTION 1 — WHAT DID I DO?\n\nConsider the duration.\n\nConsider the effort.\n\nATHLETE A — ROUTINE RECOVERY\n\nThere is time for a normal meal.\n\n1. REPAIR — PROTEIN\n\nProtein supplies amino acids.\n\nTHE IMPORTANT DISTINCTION\n\nContext changes the immediate priority.";
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, { body }));
  assert.equal((html.match(/data-pwn-teaching="scenario"/g) || []).length, 1);
  assert.match(html, /data-pwn-comparison/);
  assert.match(html, /data-pwn-process-step/);
  assert.equal((html.match(/data-pwn-teaching="takeaway"/g) || []).length, 1);
  assert.match(html, /<h4>1\. REPAIR — PROTEIN<\/h4>/);
  assert.equal(normalizeTeaching(parsedTeachingText(presentation.parsePostWorkoutText(body))), normalizeTeaching(body));
  assert.doesNotMatch(html, /<input|<button|role="quiz"/);
});

test("comparison passages and reflective questions remain teaching content, never quiz controls", () => {
  const body = "Imagine two people.\n\nPerson A trains in the morning.\n\nPerson B trains in the evening.\n\nWho recovers better?\n\nWhat else would you need to know?";
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, { body }));
  assert.match(html, /data-pwn-comparison/);
  assert.match(html, /sm:grid-cols-2/);
  assert.equal((html.match(/data-pwn-question=/g) || []).length, 1);
  assert.doesNotMatch(html, /<input|<button|<form|<fieldset/);
  assert.equal(normalizeTeaching(parsedTeachingText(presentation.parsePostWorkoutText(body))), normalizeTeaching(body));
});

test("the reading measure, responsive typography and all CSS rules are scoped to the post-workout root", async () => {
  const css = readFileSync(new URL("../src/app/vip-webinars/_components/PostWorkoutWebinar.module.css", import.meta.url), "utf8");
  require("postcss").parse(css).walkRules((rule) => {
    assert.ok(rule.selector.startsWith(".masterclass"), rule.selector);
    // CSS modules rename classes: do not accidentally target hashed copies of Tailwind utilities.
    assert.ok([...rule.selector.matchAll(/\.[a-zA-Z][\w-]*/g)].every(([name]) => name === ".masterclass"), rule.selector);
  });
  assert.match(css, /@media \(min-width: 640px\)/);
  assert.match(css, /@media \(max-width: 639px\)/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(css, /:focus-visible/);
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, { body: "Readable teaching text." }));
  assert.match(html, /max-w-\[70ch\]/);
  assert.match(html, /text-base.*sm:text-\[1.0625rem\]/);
  const tree = await pageDriver().loaded();
  assert.equal(tree.props["data-post-workout"], true);
  assert.match(tree.props.className, /post-workout-masterclass-fixture font-sans/);
});

test("full-size infographic access preserves the existing image and provides an accessible small-screen alternative", async () => {
  const url = "https://assets.example.test/original-infographic.png";
  const tree = await pageDriver({ blocks: [{ id: "figure", section_id: sectionId, content_type: "infographic", title: "Recovery priorities", media_url: url, body: "The complete scientific explanation." }] }).loaded();
  const link = nodes(tree, (node) => node.props.href === url)[0].node;
  assert.equal(link.props.target, "_blank");
  assert.equal(link.props.rel, "noopener noreferrer");
  assert.match(link.props["aria-label"], /Recovery priorities.*opens in a new tab/);
  assert.equal(nodes(tree, (node) => node.type === presentation.PostWorkoutImage && node.props.src === url).length, 1);
  assert.match(renderToStaticMarkup(tree), /The complete scientific explanation/);
});

test("course navigation reflects existing unlock state and never completes or opens a locked section", async () => {
  const driver = pageDriver({ completed: [] });
  const tree = await driver.loaded();
  const nav = nodes(tree, (node) => node.type === "nav" && node.props["aria-label"] === "Webinar sections")[0].node;
  assert.equal(nodes(nav, (node) => node.type === "a").length, 1);
  assert.equal(nodes(nav, (node) => node.props["aria-disabled"] === "true").length, 6);
  assert.equal(driver.writes.length, 0);
  assert.equal(driver.storageWrites.length, 0);
});

test("all seven sections, 51 content blocks and 18 quiz prompts/options survive the presentation upgrade", async () => {
  const sections = Array.from({ length: 7 }, (_, i) => ({ id: i === 5 ? sectionId : i === 6 ? membershipSectionId : `section-${i + 1}`, title: `Lesson ${i + 1}`, sort_order: i + 1 }));
  const types = [...Array(23).fill("text"), ...Array(5).fill("dropdown"), ...Array(6).fill("image"), ...Array(11).fill("infographic"), ...Array(6).fill("video")];
  const blocks = types.map((type, i) => ({ id: `block-${i}`, section_id: sections[i % 7].id, content_type: type, title: `Authored title ${i}`, body: `Authored educational wording ${i}.`, media_url: ["image", "infographic"].includes(type) ? `https://assets.example.test/image-${i}.png` : null, sort_order: i }));
  const questions = sections.filter((section) => section.id !== sectionId).flatMap((section, i) => Array.from({ length: 3 }, (_, j) => ({ id: `q-${i}-${j}`, section_id: section.id, question_text: `Authored question ${i}-${j}?`, options: [`Answer ${i}-${j} A`, `Answer ${i}-${j} B`], correct_answer: `Answer ${i}-${j} A` })));
  const snapshot = JSON.stringify({ sections, blocks, questions });
  const driver = pageDriver({ sections, blocks, questions, completed: sections.map((section) => section.id) });
  let tree = await driver.loaded();
  assert.deepEqual(nodes(tree, (node) => node.props["data-pwn-section"]).map(({ node }) => node.props["data-pwn-section"]), sections.map((section) => section.id));
  const html = renderToStaticMarkup(tree);
  for (const block of blocks.filter((block) => ["text", "dropdown", "infographic"].includes(block.content_type))) assert.ok(html.includes(block.body), block.id);
  for (const block of blocks.filter(block => block.media_url)) assert.ok(html.includes(block.media_url), block.id);
  assert.equal(nodes(tree, (node) => node.type === presentation.PostWorkoutVideoPlaceholder).length, 5);
  let quizCount = 0;
  for (const section of sections.filter(s => s.id !== sectionId)) {
    nodes(sectionNode(tree, section.id), (node) => node.type === "button" && node.props.children === "Take quiz")[0].node.props.onClick();
    tree = driver.render();
    const expected = questions.filter((question) => question.section_id === section.id);
    const fields = nodes(tree, (node) => node.type === "fieldset" && node.props["data-pwn-quiz-question"]);
    assert.equal(fields.length, expected.length);
    for (const [index, field] of fields.entries()) {
      assert.ok(renderToStaticMarkup(field.node).includes(expected[index].question_text));
      assert.deepEqual(nodes(field.node, (node) => node.type === "input").map(({ node }) => node.props.value), expected[index].options);
    }
    quizCount += fields.length;
    nodes(tree, (node) => node.type === "button" && node.props.children === "Cancel")[0].node.props.onClick();
    tree = driver.render();
  }
  assert.equal(quizCount, 18);
  assert.equal(JSON.stringify({ sections, blocks, questions }), snapshot);
  assert.equal(driver.writes.length, 0);
});

const gradedQuestions = Array.from({ length: 3 }, (_, index) => ({
  id: `graded-${index}`, section_id: "section-1", question_text: `Existing question ${index + 1}?`,
  options: [`Correct ${index + 1}`, `Incorrect ${index + 1}`], correct_answer: `Correct ${index + 1}`,
  ...(index === 1 ? { explanation: "Existing authored explanation. Keep this wording." } : {}),
}));

function resultNode(tree) {
  return nodes(tree, (node) => node.type === quizResults.PostWorkoutQuizResults)[0]?.node;
}

async function prepareQuiz(driver, correctCount = 3, targetSection = "section-1") {
  let tree = await driver.loaded();
  nodes(sectionNode(tree, targetSection), (node) => node.type === "button" && node.props.children === "Take quiz")[0].node.props.onClick();
  tree = driver.render();
  const radios = nodes(tree, (node) => node.type === "input" && node.props.type === "radio");
  const names = [...new Set(radios.map(({ node }) => node.props.name))];
  for (let index = 0; index < names.length; index++) {
    const input = radios.filter(({ node }) => node.props.name === names[index])[index < correctCount ? 0 : 1].node;
    input.props.onChange({ target: { value: input.props.value } });
  }
  tree = driver.render();
  return nodes(tree, (node) => node.type === "button" && node.props.children === "Check answers")[0].node;
}

for (const correct of [0, 2, 3]) {
  test(`post-workout grading shows ${correct}/3 immediately and preserves the all-correct completion rule`, async () => {
    const driver = pageDriver({ completed: [], questions: gradedQuestions });
    const submit = await prepareQuiz(driver, correct);
    await submit.props.onClick();
    const tree = driver.render();
    const result = resultNode(tree);
    assert.equal(result.props.result.correct, correct);
    assert.equal(result.props.result.graded, 3);
    assert.equal(result.props.result.passed, correct === 3);
    const html = renderToStaticMarkup(result);
    assert.match(html, new RegExp(`${correct}/3`));
    assert.match(html, new RegExp(`${Math.round(correct / 3 * 100)}% correct`));
    assert.equal(nodes(tree, (node) => node.type === quizResults.PostWorkoutQuizDialog)[0].node.props.focusKey, "result");
    assert.equal(driver.writes.length, correct === 3 ? 1 : 0);
    assert.equal(nodes(sectionNode(tree, "section-2"), (node) => node.props.inert === true).length, correct === 3 ? 0 : 1);
    assert.equal(driver.redirects.length, 0);
    assert.equal(driver.timers.length, 0);
    if (correct === 3) assert.match(html, /Section complete.*Continue to next section/s);
    else assert.doesNotMatch(html, /Section complete|Continue to next section/);
    assert.match(html, /Existing authored explanation\. Keep this wording\./);
    assert.equal((html.match(/data-pwn-answer-explanation=/g) || []).length, 1);
    assert.equal((html.match(/Correct answer:/g) || []).length, 3 - correct);
  });
}

test("failed attempts retain answer selection for review and successful retry, without changing matching rules", async () => {
  const driver = pageDriver({ completed: [], questions: gradedQuestions });
  await (await prepareQuiz(driver, 2)).props.onClick();
  resultNode(driver.render()).props.onReview();
  let tree = driver.render();
  assert.equal(resultNode(tree), undefined);
  assert.equal(nodes(tree, (node) => node.type === "input" && node.props.value === "Incorrect 3")[0].node.props.checked, true);
  nodes(tree, (node) => node.type === "input" && node.props.value === "Correct 3")[0].node.props.onChange({ target: { value: "Correct 3" } });
  tree = driver.render();
  await nodes(tree, (node) => node.type === "button" && node.props.children === "Check answers")[0].node.props.onClick();
  assert.equal(resultNode(driver.render()).props.result.correct, 3);
  assert.equal(driver.writes.length, 1);
});

test("zero-question completion confirms the section without inventing a score or percentage", async () => {
  const driver = pageDriver();
  const tree = await driver.loaded();
  await nodes(sectionNode(tree, sectionId), n => n.type === "button" && n.props.children === "Complete section and continue")[0].node.props.onClick();
  const result = resultNode(driver.render());
  assert.equal(result.props.result.graded, 0);
  assert.equal(result.props.result.responses.length, 0);
  const html = renderToStaticMarkup(result);
  assert.match(html, /Section complete/);
  assert.doesNotMatch(html, /data-pwn-result-score|% correct|0\/0|100%/);
});

test("ungraded questions retain their existing completion treatment without inflating the score", async () => {
  const driver = pageDriver({ completed: [], questions: [gradedQuestions[0], { id: "reflection", section_id: "section-1", question_text: "Your reflection", options: [], correct_answer: null }] });
  let tree = await driver.loaded();
  nodes(sectionNode(tree, "section-1"), (node) => node.type === "button" && node.props.children === "Take quiz")[0].node.props.onClick();
  tree = driver.render();
  nodes(tree, (node) => node.type === "input" && node.props.value === "Correct 1")[0].node.props.onChange({ target: { value: "Correct 1" } });
  nodes(tree, (node) => node.type === "textarea")[0].node.props.onChange({ target: { value: "My original response." } });
  tree = driver.render();
  await nodes(tree, (node) => node.type === "button" && node.props.children === "Check answers")[0].node.props.onClick();
  const result = resultNode(driver.render());
  assert.equal(result.props.result.graded, 1);
  assert.equal(result.props.result.responses[1].correct, null);
  assert.match(renderToStaticMarkup(result), /1 response is not automatically graded/);
  assert.equal(driver.writes.length, 1);
});

test("results render before a slow save finishes and repeated submissions cannot duplicate the save", async () => {
  let release;
  const saveGate = new Promise((resolve) => { release = resolve; });
  const driver = pageDriver({ completed: [], questions: gradedQuestions, saveGate });
  const submit = await prepareQuiz(driver);
  const pending = submit.props.onClick();
  await driver.settle();
  let result = resultNode(driver.render());
  assert.equal(result.props.saveStatus, "saving");
  assert.match(renderToStaticMarkup(result), /3\/3|100% correct/);
  assert.match(renderToStaticMarkup(result), /Saving your progress/);
  await submit.props.onClick();
  assert.equal(driver.writes.length, 1);
  release();
  await pending;
  result = resultNode(driver.render());
  assert.equal(result.props.saveStatus, "account");
  assert.match(renderToStaticMarkup(result), /Progress saved to your account/);
});

for (const options of [{ saveFailures: 1 }, { throwOnSave: true }, { missingSaveSession: true }, { guest: true, registered: true, storageFailures: 1 }]) {
  test(`progress failure remains visible and retryable: ${JSON.stringify(options)}`, async () => {
    const driver = pageDriver({ ...options, completed: [], questions: gradedQuestions });
    await (await prepareQuiz(driver)).props.onClick();
    let tree = driver.render();
    let result = resultNode(tree);
    assert.equal(result.props.saveStatus, "failed");
    assert.match(renderToStaticMarkup(result), /Progress is not saved.*may be lost/s);
    assert.doesNotMatch(renderToStaticMarkup(result), /Progress saved to/);
    // Keep the existing in-memory unlock rule, with an honest persistence warning.
    assert.equal(nodes(sectionNode(tree, "section-2"), (node) => node.props.inert === true).length, 0);
    result.props.onClose();
    tree = driver.render();
    const notice = nodes(tree, (node) => node.type === quizResults.PostWorkoutProgressStatus)[0].node;
    assert.equal(notice.props.status, "failed");
    assert.match(renderToStaticMarkup(notice), /Retry saving progress/);
    driver.saveControl.throwOnSave = false;
    driver.saveControl.missingSession = false;
    await notice.props.onRetry();
    tree = driver.render();
    assert.equal(nodes(tree, (node) => node.type === quizResults.PostWorkoutProgressStatus).length, 0);
    assert.equal(options.guest ? driver.storageWrites.length : driver.writes.length, options.saveFailures || options.throwOnSave ? 2 : 1);
  });
}

for (const reducedMotion of [false, true]) {
  test(`Continue focuses and scrolls to the next section only on request (reduced motion: ${reducedMotion})`, async () => {
    const driver = pageDriver({ completed: [], questions: gradedQuestions, reducedMotion });
    await (await prepareQuiz(driver)).props.onClick();
    let tree = driver.render();
    assert.equal(driver.focusCalls.length, 0);
    resultNode(tree).props.onContinue();
    tree = driver.render();
    assert.equal(resultNode(tree), undefined);
    assert.deepEqual(plain(driver.focusCalls), [
      { action: "focus", id: "lesson-section-2", selector: "h2", options: { preventScroll: true } },
      { action: "scroll", id: "lesson-section-2", selector: "h2", options: { block: "start", behavior: reducedMotion ? "auto" : "smooth" } },
    ]);
    assert.equal(driver.redirects.length, 0);
  });
}

test("final completion stays visible and its action focuses coaching options without redirecting", async () => {
  const driver = pageDriver({ completed: completedToSix, questions: gradedQuestions.map((question) => ({ ...question, section_id: membershipSectionId })) });
  await (await prepareQuiz(driver, 3, membershipSectionId)).props.onClick();
  let tree = driver.render();
  const result = resultNode(tree);
  assert.equal(result.props.result.webinarComplete, true);
  assert.match(renderToStaticMarkup(result), /Masterclass complete.*View coaching options/s);
  checkOffers(renderToStaticMarkup(tree));
  assert.equal(driver.timers.length, 0);
  assert.equal(driver.redirects.length, 0);
  result.props.onContinue();
  tree = driver.render();
  assert.equal(resultNode(tree), undefined);
  assert.equal(driver.focusCalls[0].id, `lesson-${membershipSectionId}`);
  assert.equal(driver.focusCalls[0].selector, "[data-pwn-options]");
});

test("native dialog focuses the result, resets scroll, handles Escape and restores focus/body scrolling", () => {
  const effects = [];
  const calls = [];
  const panel = { scrollTop: 850 };
  const heading = { focus(options) { calls.push(["heading", options]); } };
  const first = { getClientRects: () => [1], focus() { calls.push(["first-control"]); } };
  const last = { getClientRects: () => [1], focus() { calls.push(["last-control"]); } };
  const hidden = { getClientRects: () => [], focus() { assert.fail("Hidden control must not receive focus"); } };
  const dialog = { showModal() { calls.push(["showModal"]); }, close() { calls.push(["close"]); }, querySelector(selector) { return selector === "[data-pwn-quiz]" ? panel : heading; }, querySelectorAll() { return [first, last, hidden]; } };
  class Element { isConnected = true; focus(options) { calls.push(["restore", options]); } }
  const document = { activeElement: new Element(), body: { style: { overflow: "auto" } } };
  const component = loadSource("src/app/vip-webinars/_components/PostWorkoutQuizResults.tsx", {
    react: { ...React, useRef() { return { current: dialog }; }, useEffect(callback) { effects.push(callback); } }, "react/jsx-runtime": jsx,
  }, { document, HTMLElement: Element });
  let closed = false;
  const tree = component.PostWorkoutQuizDialog({ children: null, focusKey: "result", onClose() { closed = true; } });
  assert.equal(tree.type, "dialog");
  assert.equal(tree.props["aria-labelledby"], "pwn-result-title");
  const cleanup = effects[0]();
  effects[1]();
  assert.equal(panel.scrollTop, 0);
  assert.equal(document.body.style.overflow, "hidden");
  assert.ok(calls.some(([name]) => name === "showModal"));
  assert.ok(calls.some(([name]) => name === "heading"));
  for (const [active, shiftKey, expected] of [[last, false, "first-control"], [first, true, "last-control"], [heading, false, "first-control"], [heading, true, "last-control"]]) {
    document.activeElement = active;
    let trapped = false;
    tree.props.onKeyDown({ key: "Tab", shiftKey, currentTarget: dialog, preventDefault() { trapped = true; } });
    assert.equal(trapped, true);
    assert.equal(calls.at(-1)[0], expected);
  }
  let prevented = false;
  tree.props.onCancel({ preventDefault() { prevented = true; } });
  assert.equal(prevented && closed, true);
  cleanup();
  assert.equal(document.body.style.overflow, "auto");
  assert.ok(calls.some(([name]) => name === "restore"));
});

for (const otherSlug of ["an-introduction-to-performance-nutrition", "insulin-resistance-what-it-is-and-what-does-it-affect"]) {
  test(`legacy quiz completion remains unchanged for ${otherSlug}`, async () => {
    const driver = pageDriver({ slug: otherSlug, sections: [{ id: "section-1", title: "Original lesson" }], completed: [], questions: gradedQuestions });
    await (await prepareQuiz(driver)).props.onClick();
    const tree = driver.render();
    assert.equal(resultNode(tree), undefined);
    assert.equal(nodes(tree, (node) => node.type === quizResults.PostWorkoutQuizDialog).length, 0);
    assert.equal(driver.writes.length, 1);
    if (otherSlug.startsWith("an-introduction")) assert.match(renderToStaticMarkup(tree), /Build Your Performance Nutrition Starting Point/);
    else { assert.equal(driver.timers[0].delay, 1800); driver.timers[0].callback(); assert.deepEqual(driver.redirects, ["/vip-webinars"]); }
  });
}

// A content-only snapshot of the published, approved curriculum. It contains no
// contacts, users or credentials and is never imported by the application.
const approvedCurriculum = JSON.parse(readFileSync(new URL('./fixtures/post-workout-webinar.json', import.meta.url), 'utf8'));
const readableHtml = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

function practiceDriver() {
  return hookDriver((hooks) => loadSource(presentationPath, { react: hooks, 'react/jsx-runtime': jsx, 'next/image': ImageStub }).KnowledgeCheck);
}
const practiceProps = { question: 'An approved question?', options: ['Approved correct answer', 'Other answer'], correctAnswer: 'Approved correct answer', explanation: 'The original approved explanation.' };
for (const [answer, correct] of [['Approved correct answer', true], ['Other answer', false]]) {
  test(`optional knowledge check gives accessible feedback without progression: ${answer}`, () => {
    const driver = practiceDriver();
    let tree = driver.render(practiceProps);
    assert.equal(nodes(tree, n => n.type === 'button')[0].node.props.disabled, true);
    assert.equal(nodes(tree, n => n.props['data-pwn-practice-feedback']).length, 0);
    nodes(tree, n => n.type === 'input' && n.props.value === answer)[0].node.props.onChange();
    tree = driver.render(practiceProps);
    assert.equal(nodes(tree, n => n.props['data-pwn-practice-feedback']).length, 0, 'selection alone is not submission');
    nodes(tree, n => n.type === 'form')[0].node.props.onSubmit({ preventDefault() {} });
    tree = driver.render(practiceProps);
    assert.equal(nodes(tree, n => n.props['data-pwn-practice-feedback'])[0].node.props['data-pwn-practice-feedback'], correct ? 'correct' : 'review');
    const html = renderToStaticMarkup(tree);
    assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/);
    assert.match(html, /The original approved explanation/);
    assert.match(html, /Optional practice/);
    assert.doesNotMatch(html, /Section complete|% correct|progress saved/i);
    nodes(tree, n => n.type === 'input' && n.props.value !== answer)[0].node.props.onChange();
    assert.equal(nodes(driver.render(practiceProps), n => n.props['data-pwn-practice-feedback']).length, 0, 'changing selection clears stale feedback');
  });
}

test('knowledge checks never guess an answer when approved answer data is missing or inconsistent', () => {
  for (const changes of [{ correctAnswer: '' }, { correctAnswer: 'Not among the choices' }, { options: [] }, { question: '' }]) {
    assert.equal(practiceDriver().render({ ...practiceProps, ...changes }), null);
  }
});

test('coaching insights preserve the exact authored passage and never add a quotation', () => {
  const source = approvedCurriculum.contentBlocks.find(b => b.id === '92b52e5a-d964-4eac-bbd8-4169078b021e');
  const html = renderToStaticMarkup(React.createElement(presentation.PostWorkoutEditorial, source));
  assert.match(html, /data-pwn-insight/);
  const text = readableHtml(html);
  assert.ok(text.includes('Instead of asking, "What\'s the most important meal?"'));
  assert.ok(text.includes('Ask, "What does my body need after the work I\'ve just asked it to do?"'));
  assert.ok(text.includes('Not because eating immediately after training guarantees muscle growth.'));
  assert.doesNotMatch(html, /<blockquote/);
});

test('research details and scientific explanations remain available with native accessible disclosure controls', () => {
  const refs = renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody, { body: 'SCIENTIFIC REFERENCES\n\nAuthor A et al. Original Study. 2020.\n\nLimitations remain intact.' }));
  assert.match(refs, /<details data-pwn-references/);
  assert.match(refs, /<summary>SCIENTIFIC REFERENCES/);
  assert.match(refs, /Author A et al\. Original Study\. 2020\./);
  assert.match(refs, /Limitations remain intact/);
  const explanation = renderToStaticMarkup(React.createElement(presentation.PostWorkoutInfographicExplanation, { title: 'An approved figure', body: 'Essential scientific description.' }));
  assert.match(explanation, /<details open=""/);
  assert.match(explanation, /Essential scientific description/);
});

test('progress percentage uses completed sections only and section transitions use approved next objectives', () => {
  const progress = renderToStaticMarkup(React.createElement(presentation.WebinarProgress, { completed: 2, total: 7 }, 'Navigation'));
  assert.match(progress, /2 of 7 sections completed/);
  assert.match(progress, /29%/);
  assert.match(progress, /<progress max="7" value="2" aria-label="Completed webinar sections"/);
  const final = renderToStaticMarkup(React.createElement(presentation.SectionTransition, { complete: true }, 'Quiz control'));
  assert.match(final, /Revisit your learning/);
  assert.doesNotMatch(final, /and complete the masterclass/);
  for (const complete of [false, true]) {
    const html = renderToStaticMarkup(React.createElement(presentation.SectionTransition, { complete, nextTitle: 'Approved next title', nextDescription: 'Approved objective.', nextId: 'next' }, 'Quiz control'));
    assert.match(html, /Approved next title/);
    assert.match(html, /Approved objective/);
    assert.equal(html.includes('href="#lesson-next"'), complete);
    assert.equal(html.includes('Section complete'), complete);
  }
});

test('practice controls are absent from locked chapters and every non-target webinar', async () => {
  const sections = [{ id: 'first', title: 'First' }, { id: 'second', title: 'Second' }];
  const blocks = sections.map(s => ({ id: `${s.id}-text`, section_id: s.id, content_type: 'text', body: 'Approved prose.' }));
  const questions = sections.map(s => ({ id: `${s.id}-question`, section_id: s.id, question_text: practiceProps.question, options: practiceProps.options, correct_answer: practiceProps.correctAnswer }));
  for (const currentSlug of [slug, 'an-introduction-to-performance-nutrition', 'insulin-resistance-what-it-is-and-what-does-it-affect']) {
    const driver = pageDriver({ slug: currentSlug, sections, blocks, questions, completed: [] });
    const tree = await driver.loaded();
    const checks = nodes(tree, n => n.type === presentation.KnowledgeCheck);
    assert.equal(checks.length, currentSlug === slug ? 1 : 0);
    assert.equal(driver.writes.length, 0);
    assert.equal(driver.storageWrites.length, 0);
  }
});

test("Blueprint keeps the science, figures, all references and qualifiers in their own lesson only", async () => {
  const fixture = approvedCurriculum;
  const before = JSON.stringify(fixture);
  const blocks = [...fixture.contentBlocks.filter(b=>b.content_type!=="video"), ...publishedVideos];
  for (const [index,section] of fixture.sections.entries()) {
    const driver = pageDriver({sections:fixture.sections, blocks, questions:fixture.quizQuestions, completed:fixture.sections.slice(0,index).map(s=>s.id)});
    const tree = await driver.loaded();
    const html = renderToStaticMarkup(tree);
    const copy = readableHtml(html);
    assert.equal((html.match(/data-pwn-chapter=/g)||[]).length,1);
    assert.equal(guidedProps(tree).questions,[3,2,2,1,2,0,0][index]);
    assert.doesNotMatch(html,/data-pwn-practice=|Coach Mike video coming soon/);
    if (index < 6) assert.doesNotMatch(html,/TO BE ADDED|data-sales-testimonials/);
    else checkMedia(html,stories);
    if (index < 5) {
      const check = html.indexOf("data-pwn-completion");
      for (const label of ["<video ", "Explore the science", "Visual guide", "Research references", "</details>"]) {
        const pos = html.lastIndexOf(label);
        assert.ok(pos >= 0 && pos < check, "Lesson " + (index+1) + " must present " + label + " before assessment");
      }
    }
    for (const block of blocks.filter(b=>b.section_id===section.id && index<5)) {
      if (block.content_type === "infographic") assert.ok(html.includes(block.media_url),block.title);
      if (block.content_type === "text" && !block.title.startsWith("Section ")) assert.ok(copy.includes(block.title),block.title);
      if (block.body?.includes("SCIENTIFIC REFERENCES")) {
        for (const source of block.body.split("SCIENTIFIC REFERENCES")[1].split("\n").filter(Boolean)) {
          assert.ok(copy.includes(source.trim()),source);
        }
      }
    }
    assert.equal(driver.writes.length + driver.storageWrites.length, 0);
  }
  assert.equal(JSON.stringify(fixture),before);
});

test("all published keys match a unique choice, including the four corrected answer positions", () => {
  const qs=approvedCurriculum.quizQuestions;
  assert.equal(qs.length,18);
  for(const q of qs) assert.equal(q.options.filter(value=>value===q.correct_answer).length,1);
  for(const prefix of ["0df66185","8e31f1e2","811ecb48","6e8ef9c6"]){
    const q=qs.find(row=>row.id.startsWith(prefix));
    assert.equal(q.options[0],q.correct_answer);
  }
  assert.equal(qs.filter(q=>course.keepQuestion(q.id)).length,10);
  assert.ok(course.keepQuestion("future-author-question"));
});

test("anchors never skip a locked lesson, previous lessons remain accessible and stale anchors resume safely",()=>{
  const ids=approvedCurriculum.sections.map(s=>s.id);
  assert.ok(course.matchesBlueprint(ids));
  assert.equal(course.matchesBlueprint([...ids].reverse()),false);
  assert.equal(course.resumeLesson(ids.slice(0,2),"#lesson-"+ids[6]),2);
  assert.equal(course.resumeLesson(ids.slice(0,2),"#lesson-"+ids[1]),1);
  assert.equal(course.resumeLesson(ids.slice(0,2),"#unknown"),2);
  assert.equal(course.resumeLesson(ids,""),6);
});

test('approved images keep the resilient renderer without changing legacy handling', async () => {
  const hero = presentation.PostWorkoutSectionHero({ src: 'verified.png', alt: 'Approved hero' });
  assert.equal(nodes(hero, n => n.type === presentation.PostWorkoutImage)[0].node.props.src, 'verified.png');
  const legacy = await pageDriver({ slug:'insulin-resistance-what-it-is-and-what-does-it-affect', blocks:[{id:'legacy-image',section_id:sectionId,content_type:'image',media_url:'https://example.test/legacy.png'}] }).loaded();
  assert.equal(nodes(legacy, n=>n.type===ImageStub)[0].node.props.unoptimized,true);
  assert.equal(nodes(legacy, n=>n.type===presentation.PostWorkoutImage).length,0);
});

test('production design tokens, reduced motion and narrow-screen reflow remain scoped', () => {
  const css = readFileSync(new URL('../src/app/vip-webinars/_components/PostWorkoutWebinar.module.css', import.meta.url), 'utf8');
  for (const colour of ['#0c1729','#0055ff','#199df2','#334155','#f3f6fa','#ffffff']) assert.ok(css.includes(colour));
  assert.match(css, /max-width: 1200px/);
  assert.match(css, /--pwn-reading: 760px/);
  assert.match(css, /aspect-ratio: 1672 \/ 941/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /safe-area-inset/);
  assert.match(css, /scroll-margin-top: 148px/);
  const postcss = require('postcss');
  postcss.parse(css).walkRules(rule => assert.ok(postcss.list.comma(rule.selector).every(s => s.trim().startsWith('.masterclass'))));
});

test('locked post-workout chapters defer educational rendering until existing completion unlocks them', async () => {
  const fixture = approvedCurriculum;
  const driver = pageDriver({ sections: fixture.sections, blocks: fixture.contentBlocks, questions: fixture.quizQuestions, completed: [] });
  let tree = await driver.loaded();
  assert.equal(guidedProps(tree).index,0);
  guidedProps(tree).onSelect(1);
  assert.equal(guidedProps(driver.render()).index,0);
  guidedProps(tree).onCheck();
  tree=driver.render();
  const firstId=fixture.sections[0].id;
  for(const question of fixture.quizQuestions.filter(q=>q.section_id===firstId && course.keepQuestion(q.id))) {
    nodes(tree,n=>n.type==='input'&&n.props.value===question.correct_answer)[0].node.props.onChange({ target: { value: question.correct_answer } });
    tree=driver.render();
  }
  await nodes(tree,n=>n.type==='button'&&n.props.children==='Check answers')[0].node.props.onClick();
  tree=driver.render();
  assert.equal(resultNode(tree).props.result.graded,3);
  resultNode(tree).props.onContinue();
  assert.equal(guidedProps(driver.render()).index,1);
  guidedProps(driver.render()).onSelect(0);
  assert.equal(guidedProps(driver.render()).index,0);
  assert.equal(driver.writes.length,1);
});

test('Person A and Person B receive equal semantic comparison headings without rewritten wording',()=>{
 const body='Person A wakes early, eats breakfast, then trains.\n\nPerson B trains, then eats afterwards.';
 const html=renderToStaticMarkup(React.createElement(presentation.PostWorkoutTextBody,{body}));
 assert.match(html,/<h4>Person A<\/h4>/);assert.match(html,/<h4>Person B<\/h4>/);
 assert.equal(readableHtml(html),normalizeTeaching(body));
});

function imageDriver() {
  const timers = [];
  const driver = hookDriver(hooks => loadSource(presentationPath, {react:hooks,'react/jsx-runtime':jsx,'next/image':ImageStub}, {
    window:{ setTimeout(callback,ms){timers.push({callback,ms});return timers.length;},clearTimeout(){} },
  }).PostWorkoutImage);
  return {...driver,timers};
}

test('image failure retries the identical original, then exposes a compact accessible retry state', () => {
 const driver=imageDriver(), props={src:'https://assets.example.test/approved.png',alt:'Approved scientific figure',priority:true};
 let tree=driver.render(props),img=nodes(tree,n=>n.type===ImageStub)[0].node;
 assert.equal(img.props.unoptimized,false);assert.equal(img.props.loading,'eager');assert.equal(img.props.fetchPriority,'high');
 assert.equal(tree.props.style.aspectRatio,'1672 / 941');assert.equal(img.props.className,'object-contain');
 img.props.onError();tree=driver.render(props);img=nodes(tree,n=>n.type===ImageStub)[0].node;
 assert.equal(img.props.src,props.src);assert.equal(img.props.unoptimized,true);
 img.props.onError();tree=driver.render(props);
 assert.equal(nodes(tree,n=>n.type===ImageStub).length,0);assert.equal(tree.props.style,undefined);
 assert.match(renderToStaticMarkup(tree),/Image unavailable/);assert.equal(nodes(tree,n=>n.type==='a')[0].node.props.href,props.src);
 nodes(tree,n=>n.type==='button')[0].node.props.onClick();tree=driver.render(props);
 img=nodes(tree,n=>n.type===ImageStub)[0].node;assert.equal(img.props.unoptimized,true);
 img.props.onLoad();tree=driver.render(props);assert.equal(tree.props['data-pwn-image-state'],'loaded');
 assert.doesNotMatch(renderToStaticMarkup(tree),/Loading image/);
});

test('image timeout is bounded and offscreen images remain lazy without starting failure timers', () => {
 const driver=imageDriver(),props={src:'/approved.png',alt:'Approved figure',priority:true};
 driver.render(props);assert.equal(driver.timers.at(-1).ms,12000);driver.timers.at(-1).callback();
 let tree=driver.render(props);assert.equal(tree.props['data-pwn-delivery'],'original');
 driver.timers.at(-1).callback();tree=driver.render(props);assert.equal(tree.props['data-pwn-image-state'],'failed');
 const lazy=imageDriver(),offscreen=lazy.render({...props,priority:false});
 assert.equal(nodes(offscreen,n=>n.type===ImageStub)[0].node.props.loading,'lazy');assert.equal(lazy.timers.length,0);
});

test('product gallery uses four approved landing-page screenshots at original proportions with enlargement',()=>{
 const gallery=presentation.PostWorkoutProductGallery();
 const figures=nodes(gallery,n=>n.type==='figure');assert.equal(figures.length,4);
 assert.deepEqual(plain(presentation.postWorkoutProductScreens.map(s=>s.title)),['Home','Workout','Nutrition','Health']);
 for(const {node} of figures){
  const image=nodes(node,n=>n.type===presentation.PostWorkoutImage)[0].node;
  assert.equal(image.props.width,1320);assert.equal(image.props.height,2868);
  assert.ok(readFileSync(new URL('../public'+image.props.src,import.meta.url)).length>0);
  assert.equal(nodes(node,n=>n.type==='a')[0].node.props.target,'_blank');
 }
});

test('unverified demonstration slots have no fake video, source or play button',()=>{
 const html=renderToStaticMarkup(React.createElement(presentation.PostWorkoutProductDemos));
 assert.equal((html.match(/Demonstration video coming soon/g)||[]).length,2);
 assert.doesNotMatch(html,/<video|<source|<button|core-stability-workout-demo/);
 assert.match(html,/Exercise demonstration/);assert.match(html,/Food-logging demonstration/);
});

test('verified demo component supplies accessible native controls, captions and visible error recovery',()=>{
 const driver=hookDriver(hooks=>loadSource(presentationPath,{react:hooks,'react/jsx-runtime':jsx,'next/image':ImageStub}).PostWorkoutDemoMedia);
 const props={title:'Approved demo',description:'Approved description',src:'/verified.mp4',captions:'/verified.vtt'};
 let tree=driver.render(props),video=nodes(tree,n=>n.type==='video')[0].node;
 assert.equal(video.props.controls,true);assert.equal(video.props.preload,'none');assert.equal(video.props.autoPlay,undefined);
 assert.equal(nodes(video,n=>n.type==='track')[0].node.props.src,props.captions);
 video.props.onError();tree=driver.render(props);assert.equal(nodes(tree,n=>n.type==='video').length,0);
 assert.match(renderToStaticMarkup(tree),/temporarily unavailable/);
 nodes(tree,n=>n.type==='button')[0].node.props.onClick();assert.equal(nodes(driver.render(props),n=>n.type==='video').length,1);
});

for(const currentSlug of [slug,'an-introduction-to-performance-nutrition','insulin-resistance-what-it-is-and-what-does-it-affect']){
 test(`product showcase scoping in ${currentSlug}`,async()=>{
  const driver=pageDriver({slug:currentSlug,completed:['section-1','section-2','section-3','section-4','section-5',sectionId],blocks:[{id:'coach',section_id:membershipSectionId,content_type:'text',title:'Approved authority',body:'M.Sc — Sports Nutrition'}]});
  const tree=await driver.loaded();assert.equal(nodes(tree,n=>n.type===sales.default).length,currentSlug===slug?1:0);
 });
}

test('any zero-question post-workout section completes directly, preserves calculator, and retries failed persistence',async()=>{
 const driver=pageDriver({saveFailures:1});let tree=await driver.loaded();
 const before=nodes(tree,n=>n.type===CalculatorMarker)[0].node;
 await nodes(sectionNode(tree,sectionId),n=>n.type==='button'&&n.props.children==='Complete section and continue')[0].node.props.onClick();
 tree=driver.render();assert.equal(nodes(tree,n=>n.type===CalculatorMarker)[0].node.type,before.type);
 assert.equal(resultNode(tree).props.saveStatus,'failed');assert.equal(resultNode(tree).props.result.graded,0);
 assert.doesNotMatch(renderToStaticMarkup(resultNode(tree)),/Progress saved|% correct/);
 await resultNode(tree).props.onRetry();tree=driver.render();assert.equal(resultNode(tree).props.saveStatus,'account');
 assert.equal(driver.writes.length,2);
 const generic=pageDriver({sections:[{id:'no-quiz',title:'No quiz'}],completed:[]});tree=await generic.loaded();
 await nodes(tree,n=>n.type==='button'&&n.props.children==='Complete section and continue')[0].node.props.onClick();
 assert.equal(resultNode(generic.render()).props.result.webinarComplete,true);
});

test('all five practice explanations are exact excerpts of their own approved lesson, and fail closed when content changes',()=>{
 const f=approvedCurriculum;let count=0;
 for(const section of f.sections.slice(0,5)){
  const q=f.quizQuestions.filter(q=>q.section_id===section.id).sort((a,b)=>a.sort_order-b.sort_order)[0];
  const bodies=f.contentBlocks.filter(b=>b.section_id===section.id).map(b=>b.body||'');
  const excerpt=presentation.approvedPracticeExplanation(q.id,bodies);
  assert.ok(excerpt);assert.ok(bodies.some(b=>b.includes(excerpt)));
  assert.equal(presentation.approvedPracticeExplanation(q.id,['Changed lesson.']),'');count++;
 }
 assert.equal(count,5);
});

test('product showcase never mounts for a locked Section 7 or a different section UUID',async()=>{
 for(const [target,completed] of [[membershipSectionId,[]],['unrelated',['section-1','section-2','section-3','section-4','section-5',sectionId]]]){
  const sections=[...completedToSix,target].map((id,i)=>({id,title:`Section ${i+1}`,sort_order:i+1}));
  const driver=pageDriver({sections,completed,blocks:[{id:'sales',section_id:target,content_type:'text',title:'Sales',body:'Approved original wording.'}]});
  const tree=await driver.loaded();assert.equal(nodes(tree,n=>n.type===sales.default).length,0);
 }
});

test('repeated zero-question clicks during a save neither reopen the quiz nor duplicate persistence',async()=>{
 let release;const gate=new Promise(resolve=>{release=resolve});
 const driver=pageDriver({saveGate:gate});let tree=await driver.loaded();
 const button=nodes(sectionNode(tree,sectionId),n=>n.type==='button'&&n.props.children==='Complete section and continue')[0].node;
 const pending=button.props.onClick();await driver.settle();await button.props.onClick();
 tree=driver.render();assert.ok(resultNode(tree));assert.equal(resultNode(tree).props.saveStatus,'saving');
 assert.equal(driver.writes.length,1);assert.doesNotMatch(renderToStaticMarkup(tree),/Check answers|does not have quiz questions yet/);
 release();await pending;
});

test('gallery labels remain readable on navy and gallery reflows to one column on narrow phones',()=>{
 const css=readFileSync(new URL('../src/app/vip-webinars/_components/PostWorkoutWebinar.module.css',import.meta.url),'utf8');
 assert.match(css,/\[data-pwn-gallery\] h4 \{ color: white/);
 assert.match(css,/@media\(max-width: 479px\)[\s\S]*\[data-pwn-gallery\] \{ grid-template-columns: minmax\(0,1fr\)/);
 assert.match(css,/\[data-pwn-image-error\] :is\(button,a\)[^}]*min-height: 44px/);
});

// Presentation upgrade: protect source content and keep proposals out of runtime.
test('protein redesign selects only the exact approved slug, section and content block', async () => {
  const block = approvedCurriculum.contentBlocks.find(b => b.id === proteinLesson.PROTEIN_REQUIREMENTS_BLOCK_ID);
  assert.ok(proteinLesson.isProteinRequirementsBlock(slug, block.section_id, block.id));
  for (const tuple of [['another',block.section_id,block.id],[slug,'wrong',block.id],[slug,block.section_id,'wrong']]) assert.equal(proteinLesson.isProteinRequirementsBlock(...tuple), false);
  const open = await pageDriver({sections:approvedCurriculum.sections,blocks:approvedCurriculum.contentBlocks,completed:approvedCurriculum.sections.slice(0,2).map(s=>s.id)}).loaded();
  assert.match(readableHtml(renderToStaticMarkup(open)),/Trommelen J et al\..*2023\./);
  const locked = await pageDriver({sections:approvedCurriculum.sections,blocks:approvedCurriculum.contentBlocks,completed:[]}).loaded();
  assert.doesNotMatch(renderToStaticMarkup(locked),/Trommelen J et al/);
});

test('protein lesson preserves qualifications, whole-body caveat, study limits and entire coaching text', () => {
  const block = approvedCurriculum.contentBlocks.find(b => b.id === proteinLesson.PROTEIN_REQUIREMENTS_BLOCK_ID);
  const parsed = proteinLesson.parseProteinRequirements(block.body);
  assert.equal(parsed.paragraphs.length,25);
  const html=renderToStaticMarkup(React.createElement(proteinLesson.default,{title:block.title,body:block.body}));
  const text=readableHtml(html).replace(/\s+([,.])/g,'$1');
  for(const i of [0,1,2,3,15,17,18,19,20,21,22,23,24]) assert.ok(text.includes(parsed.paragraphs[i]),parsed.paragraphs[i]);
  for(const factor of parsed.factors) assert.ok(text.includes(factor));
  assert.equal((html.match(/data-protein-card="/g)||[]).length,3);
  assert.equal((html.match(/data-protein-factors/g)||[]).length,1);
  for (const {mass,lower,upper} of proteinLesson.proteinWorkedExamples) {
    assert.ok(text.includes(`${mass} × 0.25 = ${lower} g`));
    assert.ok(text.includes(`${mass} × 0.40 = ${upper} g`));
    assert.ok(text.includes(`${lower}–${upper} g.`));
  }
});

test('changed source structure falls back to complete prose without stale example cards', () => {
  const block = approvedCurriculum.contentBlocks.find(b => b.id === proteinLesson.PROTEIN_REQUIREMENTS_BLOCK_ID);
  for(const body of [block.body+'\n\nNew approved material.',block.body.replace('15–24 g.','15–25 g.')]){
    assert.equal(proteinLesson.parseProteinRequirements(body),null);
    const html=renderToStaticMarkup(React.createElement(proteinLesson.default,{title:block.title,body}));
    assert.doesNotMatch(html,/data-protein-card/);
    assert.ok(readableHtml(html).includes(body.endsWith('material.')?'New approved material.':'15–25 g.'));
  }
});

test('range SVG plots floating intervals on a shared linear axis and provides a complete textual equivalent', () => {
  const driver=hookDriver(hooks=>loadSource(proteinPath,{...proteinImports,react:hooks}).ProteinRangeGraph);
  const tree=driver.render();
  const groups=nodes(tree,n=>n.props['data-protein-interval']);
  assert.equal(groups.length,3);
  for(const {node} of groups){
    const lower=node.props['data-lower'],upper=node.props['data-upper'];
    const bar=nodes(node,n=>n.type==='rect')[0].node;
    assert.equal(bar.props.x,`${20+lower/50*75}%`);
    assert.equal(bar.props.width,`${(upper-lower)/50*75}%`);
  }
  const html=renderToStaticMarkup(tree);
  assert.match(html,/60 kg: 15–24 g\. 80 kg: 20–32 g\. 100 kg: 25–40 g/);
  assert.match(html,/not measured physiological response data/);
  assert.match(html,/role="img" aria-labelledby=/);
});

test('worked-example radios change both calculations and announce the exact range without side effects', () => {
  const driver=hookDriver(hooks=>loadSource(proteinPath,{...proteinImports,react:hooks}).ProteinWorkedExample);
  for(const mass of [60,100,80]){
    let tree=driver.render();
    nodes(tree,n=>n.type==='input'&&n.props.value===mass)[0].node.props.onChange();tree=driver.render();
    const html=renderToStaticMarkup(tree),text=readableHtml(html);
    assert.ok(text.includes(`${mass} × 0.25`));assert.ok(text.includes(`${mass} × 0.40`));
    assert.ok(text.includes(`${mass*.25}–${mass*.4} g`));
    assert.equal(nodes(tree,n=>n.type==='input'&&n.props.checked).length,1);
    assert.match(html,/<output aria-live="polite" aria-atomic="true"/);
  }
});

test('all original personalised calculator explanations remain visible in the three-stage layout', () => {
  for(const values of [base,{...base,weightKg:'82',age:'70',activity:'endurance',durationMinutes:'120',recoveryWindow:'under-4'},{...base,activity:'recovery',rpe:'2',sweat:'low'}]) {
    const expected=rules.evaluatePostWorkoutNutrition(values).result;
    const tree=fillCalculator(calculatorDriver(),values),html=renderToStaticMarkup(tree),text=readableHtml(html);
    assert.deepEqual(nodes(tree,n=>n.props['data-pwn-calculator-stage']).map(({node})=>node.props['data-pwn-calculator-stage']),['1','2','3']);
    assert.equal(nodes(tree,n=>n.props['data-pwn-target']).length,3);
    for(const wording of [expected.protein.explanation,expected.ageGuidance,expected.heightGuidance,expected.goalGuidance,expected.carbohydrate.explanation,expected.carbohydrate.reason,expected.hydration.advice,expected.hydration.reason,expected.sessionSummary]) assert.ok(text.includes(wording),wording);
    assert.doesNotMatch(html,/data-pwn-daily-quantity/); // No numerical daily reference before explicit selection.
  }
});

test('82 kg baseline and rapid recovery retain existing rounding and no daily output', () => {
  const routine=result({weightKg:'82'});
  assert.deepEqual([routine.protein.minGrams,routine.protein.maxGrams],[21,33]);
  assert.equal(routine.carbohydrate.gramsPerHour,null);
  const rapid=result({weightKg:'82',activity:'mixed',durationMinutes:'60',rpe:'7',recoveryWindow:'under-4'});
  assert.deepEqual(plain(rapid.carbohydrate.gramsPerHour),{min:82,max:98});
});

test('amino-acid teaching is static, complete and qualified rather than a personalised supplement prescription', () => {
  const html=renderToStaticMarkup(React.createElement(recoveryEducation.default)),text=readableHtml(html);
  for(const phrase of ['Nine essential amino acids','Leucine, isoleucine and valine','not supply the complete essential amino acid profile','BCAA supplements are not necessary','not an additional supplement requirement','not establish a single threshold','does not prescribe a personalised leucine or BCAA dose','Digestion','absorption','Amino acid availability','Muscle protein synthesis','previous meal','30-minute','glycogen']) assert.ok(text.includes(phrase),phrase);
  assert.match(html,/2–3/);assert.match(html,/PMC10400406/);assert.match(html,/Wilkinson et al\. \(2023\)/);
  assert.doesNotMatch(html,/<input|<select|<form|data-pwn-quantity/);
});

test('original automatic-context proposal stays outside runtime and its review arithmetic remains correct', () => {
  const proposal=JSON.parse(readFileSync(new URL('../docs/post-workout-carbohydrate-proposal.json',import.meta.url),'utf8'));
  assert.equal(proposal.status,'owner-review-only');assert.equal(proposal.activeInCalculator,false);
  for(const range of proposal.ranges) assert.deepEqual(range.example82kg,[82*range.min,82*range.max]);
  for(const path of [componentPath,libPath,pagePath,proteinPath,'src/app/vip-webinars/_components/PostWorkoutRecoveryEducation.tsx']) {
    const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/carbohydrate-proposal|g\/kg\/day|dailyCarbohydrate/);
  }
});

test('new presentation has scoped responsive grids, tabular numbers and reduced-motion support', () => {
  const css=readFileSync(new URL('../src/app/vip-webinars/_components/PostWorkoutWebinar.module.css',import.meta.url),'utf8');
  assert.match(css,/data-pwn-input-grid.*repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/data-pwn-target-grid.*repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css,/max-width: 639px/);
  const proteinCss=readFileSync(new URL('../src/app/vip-webinars/_components/PostWorkoutProteinRequirements.module.css',import.meta.url),'utf8');
  require('postcss').parse(proteinCss).walkRules(rule=>assert.ok(require('postcss').list.comma(rule.selector).every(s=>s.trim().startsWith('.lesson'))));
  assert.match(proteinCss,/font-variant-numeric: tabular-nums/);assert.match(proteinCss,/prefers-reduced-motion/);assert.match(proteinCss,/min-height: 48px/);
});

for (const [category, lower, upper, expected] of [
  ['light',3,5,[246,410]],['moderate',5,7,[410,574]],
  ['high-endurance',6,10,[492,820]],['very-high-endurance',8,12,[656,984]],
]) {
  test(`approved daily carbohydrate reference: ${category}, 82 kg`, () => {
    const value=dailyRules.evaluateDailyCarbohydrateReference('82',category);
    assert.equal(value.status,'ready');
    assert.deepEqual([value.band.lower,value.band.upper],[lower,upper]);
    assert.deepEqual([value.lowerGramsPerDay,value.upperGramsPerDay],expected);
  });
}

test('daily reference uses existing weight bounds, decimal parsing and whole-gram rounding', () => {
  for(const weight of ['30','300','82.5',' 70.5 ']) {
    const value=dailyRules.evaluateDailyCarbohydrateReference(weight,'light');
    assert.equal(value.status,'ready');
    assert.deepEqual([value.lowerGramsPerDay,value.upperGramsPerDay],[Math.round(Number(weight)*3),Math.round(Number(weight)*5)]);
  }
  for(const weight of ['', ' ', '29.9','300.1','-82','0x52','8.2e1','82kg','NaN','Infinity','82.',null,undefined,82]) {
    const value=dailyRules.evaluateDailyCarbohydrateReference(weight,'light');
    assert.equal(value.status,'invalid-weight',String(weight));
    assert.equal(value.lowerGramsPerDay,undefined);
  }
});

test('daily reference has no default or inferred category and rejects unknown categories', () => {
  for(const weight of ['','82','300']) assert.equal(dailyRules.evaluateDailyCarbohydrateReference(weight,'').status,'unselected');
  for(const category of ['strength','rapid','constructor','HIGH',' high-endurance ',null,undefined]) assert.equal(dailyRules.evaluateDailyCarbohydrateReference('82',category).status,'invalid-category');
  assert.equal(dailyRules.dailyTrainingDemandOptions.length,4);
  assert.doesNotMatch(readFileSync(new URL('../'+dailyLibPath,import.meta.url),'utf8'),/\brpe\b|durationMinutes|recoveryWindow|\bgoal\b|\bage\b|heightCm/);
});

function dailyNode(tree) {return nodes(tree,n=>n.type===dailyComponent.default)[0].node;}
function dailyHtml(tree) {return renderToStaticMarkup(dailyNode(tree));}
function chooseDaily(driver, value) {dailyNode(driver.render()).props.onTrainingDemandChange(value);return driver.render();}

test('weight and explicit category changes immediately update daily output independently of session fields', () => {
  const driver=calculatorDriver();let tree=driver.render();
  assert.equal(dailyNode(tree).props.trainingDemand,'');
  assert.doesNotMatch(dailyHtml(tree),/data-pwn-daily-quantity/);
  // Only weight and this explicit selection are needed, without a new questionnaire.
  control(tree,'weightKg').props.onChange({target:{value:'82'}});
  tree=chooseDaily(driver,'moderate');assert.match(readableHtml(dailyHtml(tree)),/410–574 g\/day/);
  assert.match(readableHtml(dailyHtml(tree)),/82 kg × 5–7 g\/kg\/day/);
  tree=chooseDaily(driver,'high-endurance');assert.match(readableHtml(dailyHtml(tree)),/492–820 g\/day/);
  control(tree,'weightKg').props.onChange({target:{value:'100'}});tree=driver.render();
  assert.match(readableHtml(dailyHtml(tree)),/600–1000 g\/day/);
  // Session/goal changes cannot choose or alter a daily band.
  for(const [name,value] of Object.entries({...base,weightKg:'100',age:'70',goal:'fat-loss',activity:'recovery',rpe:'1',durationMinutes:'30',recoveryWindow:'none-48'})) control(driver.render(),name).props.onChange({target:{value}});
  tree=driver.render();assert.equal(dailyNode(tree).props.trainingDemand,'high-endurance');assert.match(readableHtml(dailyHtml(tree)),/600–1000 g\/day/);
});

test('blank/invalid weight clears stale daily output; clear entries also clears the category', () => {
  const driver=calculatorDriver();fillCalculator(driver,{...base,weightKg:'82'});let tree=chooseDaily(driver,'very-high-endurance');
  assert.match(readableHtml(dailyHtml(tree)),/656–984 g\/day/);
  for(const weight of ['','301']){
    control(tree,'weightKg').props.onChange({target:{value:weight}});tree=driver.render();
    assert.doesNotMatch(dailyHtml(tree),/data-pwn-daily-quantity/);assert.match(dailyHtml(tree),/Enter a body weight from 30 to 300 kg/);
  }
  control(tree,'weightKg').props.onChange({target:{value:'82'}});tree=driver.render();
  assert.match(readableHtml(dailyHtml(tree)),/656–984 g\/day/);
  nodes(tree,n=>n.type==='button'&&n.props.children==='Clear my entries')[0].node.props.onClick();tree=driver.render();
  assert.equal(dailyNode(tree).props.trainingDemand,'');assert.equal(control(tree,'weightKg').props.value,'');assert.doesNotMatch(dailyHtml(tree),/data-pwn-daily-quantity/);
});

test('daily choice never alters protein, rapid thresholds or hourly quantities', () => {
  const scenarios=[
    {activity:'mixed',durationMinutes:'60',rpe:'7',recoveryWindow:'under-4',hourly:[82,98]},
    {activity:'endurance',durationMinutes:'120',rpe:'5',recoveryWindow:'4-to-8',hourly:[82,98]},
    {activity:'hiit',durationMinutes:'20',rpe:'10',recoveryWindow:'under-4',hourly:null},
    {activity:'mixed',durationMinutes:'90',rpe:'9',recoveryWindow:'8-to-24',hourly:null},
    {activity:'recovery',durationMinutes:'30',rpe:'2',recoveryWindow:'under-4',hourly:null},
  ];
  for(const {hourly,...scenario} of scenarios){
    const driver=calculatorDriver();fillCalculator(driver,{...base,weightKg:'82',...scenario});
    const originals=nodes(driver.render(),n=>n.props['data-pwn-target']).map(({node})=>renderToStaticMarkup(node));
    for(const band of dailyRules.dailyTrainingDemandOptions){
      const tree=chooseDaily(driver,band.value);
      assert.deepEqual(nodes(tree,n=>n.props['data-pwn-target']).map(({node})=>renderToStaticMarkup(node)),originals);
      const html=renderToStaticMarkup(tree);assert.match(html,/21–33/);
      if(hourly){assert.match(html,/Rapid glycogen restoration — g\/hour/);assert.match(html,/82–98/);}else assert.doesNotMatch(html,/Rapid glycogen restoration — g\/hour/);
      const value=dailyRules.evaluateDailyCarbohydrateReference('82',band.value);
      assert.match(readableHtml(dailyHtml(tree)),new RegExp(`${value.lowerGramsPerDay}–${value.upperGramsPerDay} g/day`));
    }
  }
});

test('daily and hourly guidance have distinct units, exact caveat, citation and accessible live output', () => {
  const html=renderToStaticMarkup(React.createElement(dailyComponent.default,{weightKg:'82',trainingDemand:'light',onTrainingDemandChange(){}}));
  const text=readableHtml(html);
  assert.match(text,/Daily carbohydrate reference — g\/day/);
  assert.ok(text.includes('These values are educational references based on overall training demands. They are not an individual prescription or a single post-workout meal target. Select the category that best reflects your overall training load.'));
  assert.match(text,/not additional carbohydrate to add on top/);assert.match(html,/10.1016\/j.jand.2015.12.006/);
  assert.match(html,/<output aria-live="polite" aria-atomic="true" aria-labelledby=/);
  assert.match(html,/name="dailyTrainingDemand"/);assert.match(html,/aria-describedby=/);
  assert.doesNotMatch(html,/calorie|glycogen depletion is|supplement|g\/hour/);
  const calls=[];
  const driver=hookDriver(hooks=>loadSource(dailyComponentPath,{...dailyImports,react:hooks}).default);
  const tree=driver.render({weightKg:'82',trainingDemand:'',onTrainingDemandChange:value=>calls.push(value)});
  const select=nodes(tree,n=>n.type==='select')[0].node;
  assert.equal(select.props.value,'');assert.equal(select.props['aria-invalid'],false);
  assert.equal(nodes(tree,n=>n.type==='label')[0].node.props.htmlFor,select.props.id);
  select.props.onChange({target:{value:'moderate'}});assert.deepEqual(calls,['moderate']);
});

test('new daily calculation has no persistence or analytics side effects', () => {
  for(const path of [dailyLibPath,dailyComponentPath,componentPath]) {
    const source=readFileSync(new URL('../'+path,import.meta.url),'utf8');
    assert.doesNotMatch(source,/localStorage|sessionStorage|document\.cookie|fetch\(|sendBeacon|analytics|track\(|supabase/);
  }
  // These VM imports expose no browser storage or network clients; interactions
  // above execute real components and pure functions without those capabilities.
  const driver=calculatorDriver();fillCalculator(driver);chooseDaily(driver,'light');
  assert.equal(dailyNode(calculatorDriver().render()).props.trainingDemand,'');
});

for (const [weight, expected] of [['83',[42,58]],['60',[30,42]],['80',[40,56]],['100',[50,70]],['30',[15,21]],['300',[150,210]],['70.5',[35,49]],['45',[23,32]],['85',[43,60]]]) {
  test(`non-rapid meal estimate: ${weight} kg, nearest whole grams`, () => {
    const value=mealRules.calculatePostWorkoutCarbohydrateMeal(weight);
    assert.deepEqual([value.minGrams,value.maxGrams],expected);
    assert.equal(value.weightKg,Number(weight));
  });
}

test('meal estimate rejects invalid weight using existing weight-validation conventions', () => {
  for(const weight of ['', ' ', '29.9','300.1','-83','0x53','8.3e1','83kg','NaN','Infinity','83.',null,undefined,83]) assert.equal(mealRules.calculatePostWorkoutCarbohydrateMeal(weight),null,String(weight));
  assert.deepEqual(plain(mealRules.calculatePostWorkoutCarbohydrateMeal(' 83 ')),{weightKg:83,minGrams:42,maxGrams:58});
});

test('every valid recovery scenario has a numeric carbohydrate result, with meal/hour mutually exclusive', () => {
  const driver=calculatorDriver();
  for(const activity of rules.activityOptions) for(const recovery of rules.recoveryOptions) for(const [durationMinutes,rpe] of [['30','2'],['20','10'],['60','7'],['120','5']]) {
    const values={...base,weightKg:'83',activity:activity.value,recoveryWindow:recovery.value,durationMinutes,rpe};
    const expected=rules.evaluatePostWorkoutNutrition(values).result;
    const tree=fillCalculator(driver,values),carb=nodes(tree,n=>n.props['data-pwn-target']==='carbohydrate')[0].node;
    const quantities=nodes(carb,n=>Object.hasOwn(n.props,'data-pwn-quantity'));
    assert.equal(quantities.length,1);
    const text=readableHtml(renderToStaticMarkup(carb));
    if(expected.carbohydrate.kind==='rapid') {
      assert.match(text,/83–100 g\/hour/);assert.ok(text.includes(expected.carbohydrate.explanation));
      assert.equal(nodes(carb,n=>Object.hasOwn(n.props,'data-pwn-meal-quantity')).length,0);
      assert.doesNotMatch(text,/g\/meal|0\.5–0\.7|Practical meal-planning/);
    } else {
      assert.match(text,/42–58 g\/meal/);assert.match(text,/Post-workout carbohydrates/);assert.match(text,/Practical meal-planning range/);
      assert.ok(text.includes('This is a practical coaching estimate for planning a carbohydrate-containing recovery meal, not a universal physiological requirement. Adjust according to training demands, previous intake and the next session.'));
      assert.match(text,/do not add this amount on top of the daily reference/);
      assert.doesNotMatch(text,/g\/hour|guarantee/);
    }
  }
});

test('meal quantity updates, announces per-meal units and clears whenever the overall result is invalid', () => {
  const driver=calculatorDriver();let tree=fillCalculator(driver,{...base,weightKg:'83'});
  const mealText=()=>readableHtml(renderToStaticMarkup(nodes(tree,n=>Object.hasOwn(n.props,'data-pwn-meal-quantity'))[0].node));
  assert.match(mealText(),/42–58 g\/meal/);
  const status=nodes(tree,n=>n.props.role==='status')[0].node;
  assert.match(readableHtml(renderToStaticMarkup(status)),/42 to 58 grams per post-workout meal/);
  control(tree,'weightKg').props.onChange({target:{value:'100'}});tree=driver.render();assert.match(mealText(),/50–70 g\/meal/);
  control(tree,'age').props.onChange({target:{value:'17'}});tree=driver.render();assert.equal(nodes(tree,n=>Object.hasOwn(n.props,'data-pwn-meal-quantity')).length,0);
  control(tree,'age').props.onChange({target:{value:'30'}});tree=driver.render();assert.match(mealText(),/50–70 g\/meal/);
  control(tree,'weightKg').props.onChange({target:{value:''}});tree=driver.render();assert.equal(nodes(tree,n=>Object.hasOwn(n.props,'data-pwn-meal-quantity')).length,0);
});

test('meal range never changes protein, hydration or the selected daily reference', () => {
  const driver=calculatorDriver();let tree=fillCalculator(driver,{...base,weightKg:'83'});tree=chooseDaily(driver,'moderate');
  const originalDaily=dailyHtml(tree);assert.match(readableHtml(originalDaily),/415–581 g\/day/);
  for(const activity of ['strength','recovery','endurance']) {
    tree=fillCalculator(driver,{...base,weightKg:'83',activity,durationMinutes:'30',rpe:'2'});
    const output=rules.evaluatePostWorkoutNutrition({...base,weightKg:'83',activity,durationMinutes:'30',rpe:'2'}).result;
    assert.equal(dailyHtml(tree),originalDaily);
    assert.match(readableHtml(renderToStaticMarkup(nodes(tree,n=>n.props['data-pwn-target']==='protein')[0].node)),/21–33 g/);
    assert.ok(readableHtml(renderToStaticMarkup(tree)).includes(output.hydration.advice));
    assert.match(readableHtml(renderToStaticMarkup(tree)),/42–58 g\/meal/);
  }
  assert.doesNotMatch(readFileSync(new URL('../'+mealLibPath,import.meta.url),'utf8'),/fetch\(|localStorage|sessionStorage|analytics|dailyTrainingDemand|\brpe\b|durationMinutes|recoveryWindow|\bgoal\b|\bage\b/);
});

test('amino acid membership is visual, nested and complete with six other EAAs', () => {
  const tree=recoveryEducation.default();
  const figure=nodes(tree,n=>Object.hasOwn(n.props,'data-pwn-amino-hierarchy'))[0].node;
  assert.equal(figure.type,'figure');assert.ok(figure.props['aria-label']);
  const eaa=nodes(figure,n=>Object.hasOwn(n.props,'data-pwn-eaa-set'))[0].node;
  const bcaa=nodes(eaa,n=>Object.hasOwn(n.props,'data-pwn-bcaa-set'))[0].node;
  const members=nodes(bcaa,n=>Object.hasOwn(n.props,'data-pwn-bcaa-members'))[0].node;
  assert.equal(members.type,'ul');assert.equal(nodes(members,n=>n.type==='li').length,3);
  const names=nodes(members,n=>n.type==='strong').map(({node})=>node.props.children);
  assert.deepEqual(names,['Leucine','Isoleucine','Valine']);
  const dots=nodes(eaa,n=>Object.hasOwn(n.props,'data-pwn-amino-dots'))[0].node;
  assert.equal(nodes(dots,n=>n.type==='span').length,6);assert.equal(dots.props['aria-hidden'],'true');
  const html=renderToStaticMarkup(tree);assert.doesNotMatch(html,/data-pwn-amino-grid|>09<|>01<|>03</);
  assert.match(html,/Supplies all nine essential amino acids/);
  assert.match(html,/leucine is part of the BCAA group/);
});

test('essential amino-acid message and leucine qualifications stay visible while supporting science is expandable', () => {
  const tree=recoveryEducation.default();
  const details=nodes(tree,n=>Object.hasOwn(n.props,'data-pwn-amino-detail'))[0].node;
  assert.equal(details.type,'details');assert.equal(details.props.open,undefined);
  assert.equal(nodes(details,n=>n.type==='summary').length,1);
  const takeaway=nodes(tree,n=>Object.hasOwn(n.props,'data-pwn-amino-takeaway'))[0];
  assert.equal(takeaway.ancestors.some(n=>n.type==='details'),false);
  assert.match(readableHtml(renderToStaticMarkup(takeaway.node)),/Leucine signalling alone cannot replace the complete supply of EAAs/);
  const reference=nodes(tree,n=>Object.hasOwn(n.props,'data-pwn-leucine-reference'))[0];
  assert.equal(reference.ancestors.some(n=>n.type==='details'),false);
  const visible=readableHtml(renderToStaticMarkup(reference.node));
  assert.match(visible,/2–3 g leucine per feeding/);assert.match(visible,/not a universal threshold or an additional supplement requirement/);
  const detail=readableHtml(renderToStaticMarkup(details));
  for(const phrase of ['Digestion','absorption','Amino acid availability','Muscle protein synthesis','BCAA supplements are not necessary','does not prescribe a personalised leucine or BCAA dose']) assert.ok(detail.includes(phrase),phrase);
  for(const source of ['PMC5477153','PMC5568273','PMC10400406'])assert.match(renderToStaticMarkup(details),new RegExp(source));
});


test("professional profile renders credentials once, exact biography, mission and authorised experience only", () => {
  const html = renderToStaticMarkup(React.createElement(sales.default, {blocks:salesBlocks()}));
  for(const credential of ["M.Sc", "BA (Hons)", "PGCE", "SENr"]) assert.equal(readableHtml(html).split(credential).length - 1, 1);
  assert.match(html,/data-profile-experience/);assert.match(html,/>20\+</);
  assert.match(html,/data-profile-mission/);assert.match(html,/data-profile-principles/);
  assert.match(html,/Olympic sport, Premier League football, UFC and CrossFit Games competition/);
  assert.doesNotMatch(html,/10,000|experience-olympic/);
  const body=salesBlocks().find(b=>b.id===sales.salesSourceIds.coach).body;
  for(const extra of ["New approved biography detail.", "An additional approved philosophy paragraph."]) {
    const rendered=renderToStaticMarkup(React.createElement(accordions.CoachProfessionalProfile,{body:body+"\n\n"+extra,sourceId:"coach",media:salesAssets.postWorkoutSalesMedia}));
    assert.ok(readableHtml(rendered).includes(extra));
  }
});

test("professional photos and people metric require explicit approval, without substitute media",()=>{
  const body=salesBlocks().find(b=>b.id===sales.salesSourceIds.coach).body;
  const media={...salesAssets.postWorkoutSalesMedia,peopleWorkedWith:{label:"10,000+ people worked with",approved:false},experiencePhotos:{olympic:{src:"/approved-photo.jpg",alt:"Approved professional context",width:1920,height:1080,approved:false}}};
  let html=renderToStaticMarkup(React.createElement(accordions.CoachProfessionalProfile,{body,sourceId:"coach",media}));
  assert.doesNotMatch(html,/10,000|approved-photo.jpg/);
  media.peopleWorkedWith.approved=true;media.experiencePhotos.olympic.approved=true;
  html=renderToStaticMarkup(React.createElement(accordions.CoachProfessionalProfile,{body,sourceId:"coach",media}));
  assert.match(html,/10,000/);assert.match(html,/approved-photo.jpg/);assert.match(html,/no official partnership or endorsement/);
});

test("both premium accordions use native disclosure semantics and the same accessible header",()=>{
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks:salesBlocks()}));
  assert.equal((html.match(/data-sales-accordion=/g)||[]).length,2);
  assert.equal((html.match(/data-accordion-chevron=/g)||[]).length,2);
  assert.equal((html.match(/data-accordion-subtitle=/g)||[]).length,2);
  assert.doesNotMatch(html,/<details[^>]+data-sales-accordion[^>]+open/);
  const css=readFileSync(new URL('../src/app/vip-webinars/_components/PostWorkoutSales.module.css',import.meta.url),'utf8');
  assert.match(css,/> summary:focus-visible/);assert.match(css,/prefers-reduced-motion: reduce/);
  assert.match(css,/data-sales-accordion[^}]+border-radius: 16px/s);
  assert.match(css,/data-accordion-chevron[^}]+220ms/s);
  assert.match(css,/> summary::-webkit-details-marker/);
});

test("reflection has five independent unselected radio groups, changes and clears without side effects",()=>{
  const driver=hookDriver(hooks=>loadSource(accordionsPath,{...accordionImports,react:hooks}).OptionalSelfReflection);
  let tree=driver.render({});
  assert.equal(nodes(tree,n=>n.type==="fieldset").length,5);
  assert.equal(nodes(tree,n=>n.type==="input").length,15);
  assert.equal(nodes(tree,n=>n.type==="input"&&n.props.checked).length,0);
  for(let i=0;i<5;i++) {
    const radio=nodes(tree,n=>n.type==="input")[i*3+i%3].node;
    radio.props.onChange();tree=driver.render({});
    assert.equal(nodes(tree,n=>n.type==="input"&&n.props.checked).length,i+1);
  }
  assert.deepEqual(nodes(tree,n=>n.type==="legend").map(({node})=>node.props.children),Array.from(accordions.reflectionQuestions));
  assert.match(renderToStaticMarkup(tree),/Optional self-reflection, not a validated assessment/);
  assert.match(renderToStaticMarkup(tree),/There is no score/);
  nodes(tree,n=>n.type==="button")[0].node.props.onClick();tree=driver.render({});
  assert.equal(nodes(tree,n=>n.type==="input"&&n.props.checked).length,0);
  const source=readFileSync(new URL('../'+accordionsPath,import.meta.url),'utf8');
  assert.doesNotMatch(source,/localStorage|sessionStorage|fetch\(|supabase|analytics|onComplete|useEffect/);
});

test("application recap keeps approved context, timing and complete connected-system message",()=>{
  const body=salesBlocks().find(b=>b.id===sales.salesSourceIds.transition).body;
  const html=renderToStaticMarkup(React.createElement(accordions.KnowledgeIntoAction,{body,sourceId:"transition"}));
  assert.match(html,/data-learning-recap/);assert.match(html,/data-application-sequence/);
  assert.match(html,/protein quantity and timing matter/);
  assert.match(html,/dietary fat does not need to be eliminated/);
  assert.match(html,/across weeks and months/);
  assert.match(html,/data-connected-system/);
  assert.match(html,/make effective coaching principles easier to apply consistently/);
  const changed=body.replace('THIS IS WHERE ELITE POCKET PT COMES IN.','New approved transition.');
  const fallback=renderToStaticMarkup(React.createElement(accordions.KnowledgeIntoAction,{body:changed,sourceId:"transition"}));
  assert.match(fallback,/New approved transition/);assert.match(fallback,/disconnected notes, spreadsheets/);
});

test("coaching SVG has named relationships, unique accessible description and conceptual qualification",()=>{
  const html=renderToStaticMarkup(React.createElement(accordions.CoachingPhilosophyDiagram));
  for(const word of ["Individual","Training","Nutrition","Health","Recovery","Consistency"])assert.ok(html.includes(word));
  assert.match(html,/<svg[^>]+role="img"[^>]+aria-labelledby=/);
  assert.match(html,/<title[^>]*>An individual-centred/);assert.match(html,/<desc/);
  assert.match(html,/not measured scientific data or a causal model/);
  assert.equal((html.match(/<line /g)||[]).length,5);
});

test("three coach briefs and five testimonials use exact media filenames",()=>{
  assert.deepEqual(Array.from(salesAssets.coachEpisodeBriefs,b=>b.filename),[
    "coach-mike-why-i-created-elite-pocket-pt.mp4","coach-mike-nutrition-philosophy.mp4","coach-mike-training-philosophy.mp4"]);
  assert.deepEqual(Array.from(testimonials.memberStories,b=>b.video), stories.map(k=>pinned[k][0]));
  const html=renderToStaticMarkup(React.createElement(salesMedia.CoachPhilosophySeries,{media:salesAssets.postWorkoutSalesMedia}));
  assert.equal((html.match(/data-sales-placeholder=/g)||[]).length,0);
  assert.equal((html.match(/<video /g)||[]).length,2);
  checkMedia(html,["nutrition","training"]);
  assert.ok(html.indexOf('data-sales-media-slot="nutrition"') < html.indexOf('data-sales-media-slot="training"'));
});

test("approved founder fallback never overrides pinned philosophy sources or adds a longevity episode",()=>{
  const video=(id)=>({...approvedVideoFixture,id,src:`/${id}.mp4`,orientation:"landscape"});
  const media={...salesAssets.postWorkoutSalesMedia,coach:video("founder"),philosophy:{nutrition:video("nutrition"),training:video("training"),longevity:video("longevity")}};
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks:salesBlocks(),media}));
  assert.equal((html.match(/src="\/founder.mp4"/g)||[]).length,1);
  assert.equal((html.match(/<video /g)||[]).length,8);
  assert.equal((html.match(/data-sales-placeholder=/g)||[]).length,0);
  checkMedia(html, portraits);

  assert.doesNotMatch(html,/src="\/(nutrition|training|longevity)\.mp4"/);
  assert.ok(html.indexOf('data-sales-block="2"')<html.indexOf('data-sales-block="3"'));
  assert.ok(html.indexOf('data-sales-coach-series')>html.indexOf('data-sales-accordion="application"'));
  assert.ok(html.indexOf('data-sales-coach-series')<html.indexOf('data-sales-block="5"'));
  assert.doesNotMatch(html,/autoplay|src="\/longevity.mp4"/);
  assert.match(html,/All viewing is optional/);
});

test("actual media duration is required and displayed without substituting target runtime",()=>{
  for(const value of [undefined,0,-1,NaN,Infinity]) assert.equal(salesAssets.isApprovedSalesVideo({...approvedVideoFixture,durationSeconds:value}),false);
  const html=renderToStaticMarkup(React.createElement(salesMedia.ApprovedSalesVideo,{video:approvedVideoFixture}));
  assert.match(html,/Video duration: 95 seconds/);assert.match(html,/>1:35</);
});

test("landscape overrides cannot expose unapproved customer content",()=>{
  const member={memberName:"Isolated test",category:"Test fixture",marketingConsentConfirmed:true,video:{...approvedVideoFixture,orientation:"landscape"}};
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks:salesBlocks(),media:{...salesAssets.postWorkoutSalesMedia,testimonials:[member]}}));
  assert.match(html,/data-sales-block="7"/);
  assert.equal(parts(html,"data-sales-placeholder").length,1);
  checkReserved(html,["founder"]);
  assert.doesNotMatch(html,/Isolated test|fixture\.mp4|Sam, 39/);
  assert.equal((html.match(/<video /g)||[]).length,6);
  checkMedia(html,["nutrition","training","testimonial-02"]);
});

for(const environment of ["development","production"]) test(`${environment} preserves both the pre-upload and published media states without development UI`,()=>{
  const salesModule=loadSource(salesPath,salesImports,{process:{env:{NODE_ENV:environment}}});
  const html=renderToStaticMarkup(React.createElement(salesModule.default,{blocks:salesBlocks()}));
  for (const published of [false,true]) {
    const blocks=salesBlocks().map(b=>published && b.id===founderBlock.id ? {...b,...founderBlock} : b);
    const output=renderToStaticMarkup(React.createElement(salesModule.default,{blocks}));
    const missing=published ? [] : ["founder"];
    assert.equal(parts(output,"data-sales-media-slot").length,8);
    assert.equal(parts(output,"data-sales-placeholder").length,missing.length);
    assert.equal((output.match(/VIDEO TO BE ADDED/g)||[]).length,missing.length);
    assert.doesNotMatch(output,/Development only|data-sales-dev-preview|<track|<iframe/);
    assert.equal((output.match(/<video /g)||[]).length,published?8:7);
    checkMedia(output,published?Object.keys(pinned):portraits);
    checkReserved(output,missing);
  }
  const opening=nodes(salesModule.default({blocks:salesBlocks()}),n=>n.props['data-sales-opening']!==undefined)[0].node;
  const children=React.Children.toArray(opening.props.children);
  assert.equal(children[0].type,'figure');assert.equal(children[1].type,salesMedia.FounderVideo);
  assert.ok(html.indexOf('data-sales-block="5"')<html.indexOf('data-sales-block="7"'));
  assert.ok(html.indexOf('data-sales-block="8"')<html.indexOf('data-sales-block="7"'));
  assert.ok(html.indexOf('data-sales-block="7"')<html.indexOf('data-sales-block="9"'));
  const tree=salesMedia.SalesVideoSlot({brief:{id:"test",title:"Example slot",category:"Coach Mike",targetDuration:"60–90 seconds",orientation:"landscape",ordinal:"01"}});
  assert.equal(nodes(tree,n=>['button','a','video','img'].includes(n.type)||n.props.tabIndex!==undefined||n.props.onClick).length,0);
  assert.match(renderToStaticMarkup(tree),/Intended length: 60–90 seconds/);
});

test("membership choice reveals both exact store listings and website options without checkout",()=>{
  assert.deepEqual(Array.from(terms.appStores, store=>store.href),[salesUrl,playUrl]);
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks:salesBlocks()}));
  checkOffers(html);
  assert.doesNotMatch(html,/#pricing|Open the pricing page|Choose the monthly|\$29 USD PER MONTH|START YOUR ELITE POCKET PT MEMBERSHIP/);
  const driver=hookDriver(hooks=>{
    const mod=loadSource(salesPath,{...salesImports,react:hooks});
    return nodes(mod.default({blocks:salesBlocks()}),n=>n.type.name==="CoachingOptions")[0].node.type;
  });
  const before=driver.render();
  const host=nodes(before,n=>n.type===comparison.default)[0].node;
  assert.equal(host.props.idPrefix,"pwn-section-7");
  assert.equal(host.props.headingLevel,3);
  assert.equal(host.props.placement,"webinar");
  assert.equal(host.props.availability,undefined);
  assert.equal(host.props.routes,undefined);
  host.props.onMembership();
  const expanded=renderToStaticMarkup(driver.render());
  assert.equal(parts(expanded,"data-app-store","apple").length,1);
  assert.equal(parts(expanded,"data-app-store","google").length,1);
  assert.equal(parts(expanded,"data-web-membership").length,1);
  assert.match(expanded,/href="\/#get-started"/);
  assert.match(expanded,/View Stripe web checkout options/);
  assert.match(expanded,/store-badges\/app-store\.svg/);
  assert.match(expanded,/store-badges\/google-play\.png/);
  assert.ok(expanded.includes(terms.iosTrialNotice));
  assert.doesNotMatch(expanded,/buy\.stripe\.com|api\/stripe|3DAYFREE/);
  const links=nodes(sales.AppDownloadLinks(),n=>n.type==='a');assert.equal(links.length,2);
  for(const {node} of links){assert.equal(node.props.target,'_blank');assert.equal(node.props.rel,'noopener noreferrer');assert.match(node.props['aria-label'],/Download Elite Pocket PT \(opens in a new tab\)/);}
  assert.deepEqual(links.map(({node})=>node.props.href),[salesUrl,playUrl]);
  const source=readFileSync(new URL('../'+salesPath,import.meta.url),'utf8');
  assert.doesNotMatch(source,/openCheckout|stripe|fetch\(|localStorage|sessionStorage/);
});

const newBase = publicMedia + "post-workout-nutrition/coach-mike-how-to-work-with-us";
const newVideo = { ...approvedVideoFixture, title:"How to Work With Us", orientation:"landscape",
  src:newBase+".mp4", poster:newBase+"-poster.jpg", captions:newBase+".en.vtt" };
for(const [reason, change] of Object.entries({
  absent:null, pending:{approved:false}, title:{title:""}, description:{description:" "},
  portrait:{orientation:"portrait"}, source:{src:pinned.training[0]}, poster:{poster:"/unrelated.jpg"},
  captions:{captions:""}, transcript:{transcript:""}, runtime:{durationSeconds:0},
  protocol:{src:"javascript:void(0)"}, domain:{src:newVideo.src.replace("supabase.co","example.org")},
})) test(`separate work-with-us slot is entirely hidden for ${reason}`,()=>{
  const video=change && {...newVideo,...change};
  assert.equal(renderToStaticMarkup(React.createElement(salesMedia.WorkWithUsVideo,{video})),"");
});
test("only an approved standalone recording mounts between proof and the shared comparison",()=>{
  assert.equal(salesAssets.postWorkoutSalesMedia.workWithUs,undefined);
  const blocks=salesBlocks().map(b=>b.id===founderBlock.id?{...b,...founderBlock}:b);
  const media={...salesAssets.postWorkoutSalesMedia,workWithUs:newVideo};
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks,media}));
  checkMedia(html,Object.keys(pinned));checkOffers(html);
  const intro=slot(html,"work-with-us");
  for(const field of ["src","poster","captions","transcript"]) assert.ok(intro.includes(newVideo[field]));
  assert.match(intro,/controls.*preload="none"/);
  assert.match(intro,/<track kind="captions"/);
  assert.doesNotMatch(intro,/autoplay|VIDEO TO BE ADDED/);
  assert.equal(parts(html,"data-sales-media-slot").length,9);
  assert.ok(html.indexOf("testimonial-05")<html.indexOf("work-with-us"));
  assert.ok(html.indexOf("work-with-us")<html.indexOf("Start Your Membership"));
});
test("withdrawn or malformed explicit testimonial never falls back to a pinned client or leaks a name, URL or quote",()=>{
  for(const id of ["01","02","03","04","05"]) for(const patch of [{marketingConsentConfirmed:false},{category:""},{video:{...approvedVideoFixture,transcript:""}}]) {
    const members=[{slot:id,memberName:"Hidden person",quote:"Hidden quote",category:"VIP",marketingConsentConfirmed:true,video:approvedVideoFixture,...patch}];
    const html=renderToStaticMarkup(React.createElement(salesMedia.ApprovedMemberTestimonials,{members}));
    assert.equal(parts(html,"data-sales-media-slot","testimonial-"+id).length,0);
    assert.doesNotMatch(html,/Hidden person|Hidden quote|fixture\.mp4/);
    assert.ok(!html.includes(pinned["testimonial-"+id][0]));
    checkMedia(html,[id==="01" ? "testimonial-02" : "testimonial-01"]);
  }
});
test("webinar uses central prices and safe informational links while routes are unavailable",()=>{
  const source=readFileSync(new URL("../"+salesPath,import.meta.url),"utf8");
  assert.doesNotMatch(source,/\$(29|99|199)\b|occupied:|reserved:|vip-coaching\/|available places/i);
  const html=renderToStaticMarkup(React.createElement(sales.default,{blocks:salesBlocks()}));
  checkOffers(html);
  const [app,challenge,vip]=parts(html,"data-offer");
  for(const offer of [app,challenge,vip]) {
    assert.equal((offer.match(/<details/g)||[]).length,1);
    assert.ok(offer.indexOf("<summary")>offer.indexOf("</h4>"));
  }
  assert.match(app,/\$29.*month.*\$199.*year.*Start Your Membership.*<details/s);
  assert.match(challenge,/Checking availability.*\$199.*once.*disabled.*Checking registration.*<details/s);
  assert.doesNotMatch(challenge,/\$99|signup/);
  assert.match(vip,/\$199.*month.*Maximum 10 coaching places.*disabled.*Checking coaching places.*<details/s);
  assert.doesNotMatch(vip,/\d+ taken|\d+ available|\d+ reserved/);
});
test("the final step offers exactly three verified paths after completion without changing the curriculum",async()=>{
  const fixture=approvedCurriculum;
  const before=JSON.stringify(fixture);
  const driver=pageDriver({sections:fixture.sections,blocks:fixture.contentBlocks,questions:fixture.quizQuestions,
    completed:fixture.sections.slice(0,6).map(s=>s.id)});
  const tree=await driver.loaded();
  assert.match(renderToStaticMarkup(tree),/<h2[^>]*>How to work with us<\/h2>/);
  assert.doesNotMatch(renderToStaticMarkup(tree),/data-offer=/);
  await guidedProps(tree).onCheck();
  const result=resultNode(driver.render());
  assert.equal(result.props.result.webinarComplete,true);
  assert.equal(result.props.result.graded,0);
  result.props.onContinue();
  const html=renderToStaticMarkup(driver.render());
  assert.equal((html.match(/data-offer=/g)||[]).length,3);
  for(const text of ["/#get-started","/vip-coaching/apply","/6-week-transformation#registration","$29","$199","$99.50","INTENT50","First transformation only","One payment, no automatic renewal.","Your next step","Put your knowledge into practice.","Three ways to work with Elite Pocket PT.","50% off"])assert.ok(html.includes(text),text);
  assert.ok(readableHtml(html).includes("Look better now. Feel better now. Be independent for longer."));
  assert.doesNotMatch(html,/coming soon|data-sales-screen/i);
  assert.doesNotMatch(parts(html,"data-pwn-options")[0],/placeholder|TO BE ADDED/i);
  assert.equal(parts(html,"data-sales-placeholder").length,0);
  assert.equal((html.match(/data-sales-media-slot="testimonial-/g)||[]).length,5);

  checkMedia(html,portraits);
  assert.ok(html.indexOf("data-sales-coach-series") < html.indexOf("data-sales-testimonials"));
  assert.ok(html.indexOf("testimonial-05") < html.indexOf("data-pwn-options"));
  assert.equal(before,JSON.stringify(fixture));
  assert.equal(driver.writes.length,1);
});

test("pointer-only webinar rows preserve prior lessons and save locally without database changes", async () => {
  const driver = pageDriver({ progressPointerOnly: true });
  const tree = await driver.loaded();
  const target = nodes(tree, n => n.type === "article" && n.key === sectionId)[0].node;
  const complete = nodes(target, n => n.type === "button" && n.props.children === "Complete section and continue")[0].node;
  await complete.props.onClick();
  assert.equal(driver.writes.length, 0);
  assert.equal(driver.storageWrites.length, 1);
  assert.match(driver.storageWrites[0].key, /member:fixture-user:/);
  assert.deepEqual(JSON.parse(driver.storageWrites[0].value), [...driver.completed, sectionId]);
});
