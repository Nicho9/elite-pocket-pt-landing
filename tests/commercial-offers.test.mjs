import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
function load(path, imports = {}, env = {}) {
  const source = ts.transpileModule(read(path), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  } }).outputText;
  const exports = {};
  Function("exports", "require", "process", "requestAnimationFrame", source)(exports, id => {
    assert.ok(Object.hasOwn(imports, id), "Unexpected import " + id);
    return imports[id];
  }, { env }, fn => fn());
  return exports;
}
const config = load("src/lib/commercialOffers.ts");
const actions = load("src/lib/resolveCommercialAction.ts", { "./commercialOffers": config });
const capacityModule = load("src/app/_components/VipCapacity.tsx", {
  react: React, "react/jsx-runtime": require("react/jsx-runtime"),
  "@/lib/commercialOffers": config, "@/lib/vipCoaching/intake": {}, "./VipCapacity.module.css": {},
});
const videoModule = (files = "", react = React) => load("src/app/_components/CoachingVideo.tsx", {
  react, "react/jsx-runtime": require("react/jsx-runtime"), "./CoachingVideo.module.css": {},
}, { EPPT_COACHING_FILES: files });
const Comparison = load("src/app/_components/OfferComparison.tsx", {
  react: React, "react/jsx-runtime": require("react/jsx-runtime"), "next/link": "a",
  "@/lib/commercialOffers": config, "@/lib/resolveCommercialAction": actions,
  "./OfferComparison.module.css": {}, "./CoachingVideo": videoModule(), "../6-week-transformation/useChallengeWindow":{useChallengeWindow:()=>({registration:false})},
  "./VipCapacity":{__esModule:true,default:capacityModule.default,useVipAvailability:()=>null}, "@/lib/vipCoaching/intake": {routes:{},validSnapshot:()=>false},
}).default;
const routes = { join: "/6-week-transformation", apply: "/fixture/application", wait: "/fixture/list" };
const now = Date.parse("2026-12-26T10:00:00+04:00");
const common = { revision: config.displayRevision, verifiedAt: now - 1, expiresAt: now + 5000 };
const vip = { ...common, reconciled: true, occupied: 2, reserved: 0, applicationsOpen: true, waitingListOpen: true };
const challenge = { ...common, ownerApproved: true, enrolmentOpen: true, seatsAvailable: true,
  currency: "USD", amountCents: 9950, opensAt: now, closesAt: config.offers.challenge.closesAt,
  accessStartsOn: "2027-01-01", accessEndsOn: "2027-02-11" };
const resolve = (id, params, bindings = routes, at = now) => actions.resolveCommercialAction(id, { [id]: params }, bindings, at);

for (const placement of ["home", "webinar", "promotion", "landing"]) test(placement + " renders all prices, details and safe fallbacks", () => {
  const html = renderToStaticMarkup(React.createElement(Comparison, { placement, idPrefix: placement }));
  assert.equal(html.match(/<details/g)?.length, 3);
  assert.equal(html.match(/<article/g)?.length, 3);
  assert.equal(html.match(/id="get-started"/g)?.length ?? 0, placement === "home" ? 1 : 0);
  for (const term of ["$29", "$199", "Enrolment closed", "Explore Webinars", "Start Your Membership", "Meet Coach Mike", "Maximum 10 coaching places"])
    assert.ok(html.includes(term), term);
  assert.doesNotMatch(html, /Join the Transformation|Apply for VIP|Waiting List|8 available|2 taken|stripe|\/signup|\$99/);
});
test("a fresh, approved January window leads only to registration", () => {
  const a = resolve("challenge", challenge);
  assert.equal(a.href, "/6-week-transformation#registration");
  assert.equal(a.enabled, true);
  assert.equal(a.label, "Join the Six-Week Transformation");
  assert.equal(a.status, "Registration open");
  assert.equal(resolve("challenge",challenge,routes,challenge.closesAt).enabled,false);
  assert.equal(config.usd(config.offers.challenge.promotionCents), "$99.50");
  assert.equal(config.usd(config.offers.challenge.standardCents), "$199");
});
for (const [key,value] of Object.entries({ ownerApproved:false, enrolmentOpen:false, seatsAvailable:false,
  amountCents:19900, currency:"GBP", closesAt:now, opensAt:now+1, revision:"stale", verifiedAt:now+1,
  expiresAt:now, accessStartsOn:"2027-01-44", accessEndsOn:"2026-11-01" })) {
  test("challenge closed for invalid " + key, () => {
    const a = resolve("challenge", {...challenge,[key]:value});
    assert.equal(a.enabled,false);
    assert.equal(a.href,"/vip-webinars");
  });
}
test("only reconciled VIP applications display 2 taken and 8 available", () => {
  const a = resolve("vip", vip);
  assert.equal(a.label, "Apply for VIP Coaching");
  assert.equal(a.href, routes.apply);
  assert.equal(a.status,"2 taken · 8 available");
});
test("full VIP capacity uses the approved waiting list only", () => {
  const full = {...vip, occupied:10};
  const a = resolve("vip",full);
  assert.equal(a.label,"Join the VIP Waiting List");
  assert.equal(a.href,routes.wait);
  for (const state of [resolve("vip",full,{apply:routes.apply}),resolve("vip",{...full,waitingListOpen:false})]) {
    assert.equal(state.enabled,false);
    assert.equal(state.status,"Currently full");
  }
});
test("reserved places reduce availability and never inflate the occupied count", () => {
  assert.equal(resolve("vip", {...vip, occupied:1, reserved:3}).status, "1 taken · 6 available");
  assert.equal(resolve("vip", {...vip, occupied:1, reserved:9}).href, routes.wait);
  assert.equal(resolve("vip", {...vip, reserved:undefined}).enabled, false);
  assert.equal(resolve("vip", {...vip, reserved:9}).enabled, false);
  assert.equal(resolve("vip", {...vip, closed:true}).enabled, false);
});
for (const invalid of [{reconciled:false},{occupied:11},{occupied:-1},{occupied:2.5},{applicationsOpen:false},{expiresAt:now},{revision:"old"}]) {
  test("VIP unavailable for " + JSON.stringify(invalid), () => {
    const a = resolve("vip", {...vip,...invalid});
    assert.equal(a.enabled,false);
    assert.doesNotMatch(a.status,/\d/);
  });
}
test("missing or unsafe destinations never enable restricted actions", () => {
  for (const route of [undefined, "//evil.example", "/checkout", "/api/stripe", "/elite-8-week-transformation/signup", "javascript:void(0)", "/login", "/a/../checkout"]) {
    const bindings={join:route,apply:route,wait:route};
    for (const [id,state] of [["vip",vip],["vip",{...vip,occupied:10}],["challenge",challenge]]) {
      assert.equal(resolve(id,state,bindings).enabled,false);
    }
  }
});
test("use all three approved coach photographs and preserve all other website media and six client accounts", () => {
  for (const path of ["src/app/page.tsx","src/app/elite-8-week-transformation/page.tsx","src/app/elite-band/page.tsx"]) {
    const before = execFileSync("git",["show","250fb1a4919bbc6724a6899846bdf8b6d9dfcf77:"+path],{encoding:"utf8"});
    const assets = s => s.match(/"\/[^"]+\.(?:jpg|png|mp4|webp)"/gi)?.sort();
    const original = assets(before);
    const expected = path === "src/app/page.tsx"
      ? original.filter(asset => asset !== '"/hero/coach-mike-profile.png"')
        .concat('"/hero/coach-mike-outside-gym.jpg"').sort() : original;
    assert.deepEqual(assets(read(path)), expected);
    if (path==="src/app/page.tsx") {
      const biography = read(path).split('<section id="coach-mike"')[1].split("</section>")[0];
      assert.deepEqual(assets(biography), ['"/hero/coach-mike-athlete.png"', '"/hero/coach-mike-competitor.png"', '"/hero/coach-mike-outside-gym.jpg"']);
      assert.doesNotMatch(biography, /rotateCoach|translate-[xy]|border-|bg-linear/);
      const accounts=s=>s.match(/quote: "[^\n]+\n\s+label: "[^\n]+\n\s+tag: "[^\n]+\n\s+image: "[^\n]+/g);
      assert.equal(accounts(before).length,6);
      assert.deepEqual(accounts(read(path)),accounts(before));
    }
  }
});
test("archived signup cannot mount the payment flow or submit credentials", () => {
  for(const suffix of ["","signup/"]) {
    const page=read("src/app/elite-8-week-transformation/"+suffix+"page.tsx");
    assert.doesNotMatch(page,/£250|\/signup|<form|<input|[Jj]oin the programme|fetch\(|checkout/);
    assert.match(page,/Registration is closed/);
  }
});

// Simulate the client after the effect has received a clock tick. No live bindings.
for (const [occupied, label] of [[2, "Apply for VIP Coaching"], [10, "Join the VIP Waiting List"]]) {
  test("compact comparison exposes only the correct verified route at occupancy " + occupied, () => {
    const View = load("src/app/_components/OfferComparison.tsx", {
      react: { useState: () => [now, () => {}], useEffect: () => {} },
      "react/jsx-runtime": require("react/jsx-runtime"), "next/link": "a",
      "@/lib/commercialOffers": config, "@/lib/resolveCommercialAction": actions,
      "./OfferComparison.module.css": {}, "./CoachingVideo": videoModule(), "../6-week-transformation/useChallengeWindow":{useChallengeWindow:()=>({registration:false})},
      "./VipCapacity":{__esModule:true,default:capacityModule.default,useVipAvailability:()=>null}, "@/lib/vipCoaching/intake": {routes:{},validSnapshot:()=>false},
    }).default;
    const html = renderToStaticMarkup(React.createElement(View, {
      placement: "webinar", idPrefix: "lesson", headingLevel: 3, routes,
      availability: { vip: { ...vip, occupied }, challenge:{...challenge,ownerApproved:false} },
    }));
    assert.ok(html.includes(label));
    assert.equal(html.match(/data-seat=/g)?.length, 10);
    assert.equal(html.match(/data-seat="occupied"/g)?.length, occupied);
    assert.ok(html.includes(occupied === 2 ? routes.apply : routes.wait));
    assert.ok(!html.includes(occupied === 2 ? routes.wait : routes.apply));
    for (const term of ["$199", "Enrolment closed", "/vip-webinars", "/#get-started"]) {
      assert.ok(html.includes(term), term);
    }
    assert.ok(!html.includes(routes.join+"#registration"));
    assert.equal(html.match(/<h4/g)?.length, 3);
    assert.doesNotMatch(html, /<form|<input|stripe|checkout/i);
  });
}

const slots = {
  founder: ["coach-mike-founder-story.mp4", "1:30"],
  longevity: ["functional-longevity-explained.mp4", "1:30"],
  membership: ["app-membership-explained.mp4", "1:00"],
  challenge: ["six-week-transformation-explained.mp4", "1:00"],
  vip: ["vip-coaching-explained.mp4", "1:00"],
};
test("unpublished coaching clips display safe public placeholders", () => {
  const hidden = videoModule("unrelated.mp4,coach-mike-founder-story.vtt");
  for (const [id, [, time]] of Object.entries(slots)) {
    const html = renderToStaticMarkup(React.createElement(hidden.CoachingVideo, { id }));
    assert.match(html, /Video coming soon/);
    assert.match(html, /data-placeholder="true"/);
    assert.ok(html.includes(time));
    assert.doesNotMatch(html, /<video|<button|<source|src=|\\.mp4/);
  }

  const single = videoModule(slots.longevity[0]);
  const founder = renderToStaticMarkup(React.createElement(single.CoachingVideo, { id: "founder" }));
  const longevity = renderToStaticMarkup(React.createElement(single.CoachingVideo, { id: "longevity" }));
  assert.match(founder, /data-placeholder="true"/);
  assert.match(longevity, /<video/);
  assert.match(longevity, /<button/);
  assert.doesNotMatch(longevity, /data-placeholder|autoPlay|src=/i);
});

test("owner preview labels all five placements without interactive or playable substitutes", () => {
  const { CoachingVideo } = videoModule("review-only");
  for (const [id, [, time]] of Object.entries(slots)) {
    const html = renderToStaticMarkup(React.createElement(CoachingVideo, { id }));
    assert.match(html, /Video coming soon/);
    assert.ok(html.includes(time));
    assert.doesNotMatch(html, /<video|<button|<source|src=|\\.mp4/);
  }
});

test("each approved clip loads only on play and pauses when its offer closes", () => {
  for (const [id, [file]] of Object.entries(slots)) {
    const calls = [];
    let toggle;
    const details = {
      open: true, addEventListener(name, fn) { assert.equal(name, "toggle"); toggle = fn; },
    };
    const player = {
      closest: () => details, play: async () => { calls.push("play"); }, pause: () => calls.push("pause"),
    };
    const hooks = { useRef: () => ({current: player}), useEffect: fn => fn(), useState: v => [v, () => {}] };
    const el = videoModule(file, hooks).CoachingVideo({ id });
    const [video, button] = el.type(el.props).props.children.props.children;
    assert.equal(video.props.preload, "none");
    assert.equal(video.props.playsInline, true);
    assert.equal(video.props.controls, true);
    assert.equal(video.props.autoPlay, undefined);
    assert.equal(video.props.src, undefined);
    assert.equal(button.props.type, "button");
    toggle();
    assert.equal(player.src, undefined);
    assert.deepEqual(calls, []);
    button.props.onClick();
    assert.equal(player.src, "/videos/coaching/" + file);
    assert.deepEqual(calls, ["play"]);
    details.open = false;
    toggle();
    assert.deepEqual(calls, ["play","pause"]);
  }
});
