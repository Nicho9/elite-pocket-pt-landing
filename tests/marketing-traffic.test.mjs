import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import ts from "typescript";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");

// Exercise the real presentation and event handlers with isolated synthetic data.
// No credentials, production customers, database calls or browser sessions are used.
function load(file, imports, fetch, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const loaded = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loaded, exports: loaded.exports, AbortController, AbortSignal, URL, URLSearchParams, Request, Response, fetch, ...globals,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`);
      return imports[name];
    },
  });
  return loaded.exports;
}

function driver(create) {
  const slots = [];
  let cursor = 0, effects = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const hooks = {
    ...React,
    useState(initial) {
      const i = cursor++;
      slots[i] ??= { value: typeof initial === "function" ? initial() : initial };
      return [slots[i].value, value => { slots[i].value = typeof value === "function" ? value(slots[i].value) : value; }];
    },
    useRef(initial) { const i = cursor++; slots[i] ??= { current: initial }; return slots[i]; },
    useCallback(callback, deps) {
      const i = cursor++;
      if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: callback };
      return slots[i].value;
    },
    useEffect(callback, deps) {
      const i = cursor++;
      if (!slots[i] || !same(slots[i].deps, deps)) {
        const previous = slots[i]; slots[i] = { deps };
        effects.push(() => { previous?.cleanup?.(); slots[i].cleanup = callback(); });
      }
    },
  };
  const component = create(hooks);
  return {
    render(props = {}) { cursor = 0; effects = []; const tree = component(props); effects.forEach(fn => fn()); return tree; },
    async settle() { await new Promise(setImmediate); },
  };
}
function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(n => nodes(n, predicate));
  if (!React.isValidElement(tree) || tree.props.hidden) return [];
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props.children, predicate)];
}
function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join(" ").replace(/\s+/g, " ");
  if (React.isValidElement(tree)) return tree.props.hidden ? "" : text(tree.props.children);
  return tree == null || typeof tree === "boolean" ? "" : String(tree);
}
const button = (tree, label) => nodes(tree, n => n.type === "button" && text(n).trim() === label)[0];
const token = async () => "synthetic-admin";

// Synthetic contract fixtures; genuine provider responses are verified separately.
const fixedNow = "2026-12-10T20:15:00.000Z"; // Already 11 December in Dubai.
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [fixedNow])); }
  static now() { return new Date(fixedNow).getTime(); }
}
function adapter(overrides = {}) {
  const requests = [];
  const fetchFixture = async input => {
    const u = new URL(input); requests.push(u);
    const by = u.searchParams.get("by"), lifetime = !u.searchParams.has("since");
    if (overrides.reject === by || overrides.allFail) return Response.json({}, { status: by === "utmSource" ? 402 : 503 });
    const since = u.searchParams.get("since") ?? "2026-04-30T00:00:00.000Z";
    let until = u.searchParams.get("until") ?? "2026-12-11T00:00:00.000Z";
    if (by) {
      const bucket = by === "day" ? 86400000 : 3600000;
      until = new Date((Math.floor(Date.parse(until) / bucket) + 1) * bucket).toISOString();
    }
    const days = (Date.parse(until) - Date.parse(since)) / 86400000;
    const data = by === "day" ? Array.from({ length: days }, (_, i) => ({ timestamp: new Date(Date.parse(since) + i * 86400000).toISOString(), visitors: 1, pageviews: 2 }))
      : by ? [{ visitors: 1, pageviews: 2, [by]: by === "requestPath" ? "/" : "example.invalid" }]
      : { visitors: 1, pageviews: lifetime ? 100 : days * 2 };
    if (by === "day" && overrides.extraBucket) data.push({ timestamp: until, visitors: 1, pageviews: 2 });
    if (by === overrides.mismatch) until = new Date(Date.parse(until) + 3600000).toISOString();
    return Response.json({ version: 1, query: { since, until }, data });
  };
  const shared = load("lib/marketing/trafficReport.ts", {}, fetchFixture, { Date: Clock });
  const route = load("app/api/admin/marketing/traffic/route.ts", {
    "../../newsletter/auth": { requireNewsletterAdmin: async () => overrides.auth ?? {} },
    "../../../../../lib/marketing/trafficReport": shared,
  }, fetchFixture, { Date: Clock, process: { env: { VERCEL_ANALYTICS_TOKEN: "synthetic-token" } } });
  return { requests, get: period => route.GET(new Request(`http://local/api/admin/marketing/traffic?period=${period}`)) };
}

test("7/14/30-day totals, daily bins and hourly breakdowns share completed UTC boundaries", async () => {
  for (const period of [7, 14, 30]) {
    const a = adapter(); const response = await a.get(period); const r = await response.json();
    assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("vary"), "Authorization, Cookie");
    assert.equal(r.reporting_period.until, "2026-12-10T00:00:00.000Z");
    assert.equal(r.daily.data.length, period);
    assert.equal(r.totals.data.pageviews, r.daily.data.reduce((n, x) => n + x.pageviews, 0));
    for (const name of ["totals", "daily", "pages", "referrals", "campaigns"]) {
      assert.equal(r[name].query.since, r.reporting_period.since);
      assert.equal(r[name].query.until, r.reporting_period.until);
    }
    for (const u of a.requests.filter(u => u.searchParams.has("by"))) assert.equal(u.searchParams.get("until"), "2026-12-09T23:59:59.999Z");
    assert.equal(a.requests.filter(u => !u.searchParams.has("since")).length, 1);
    assert.equal(r.lifetime.query.since, "2026-04-30T00:00:00.000Z");
    assert.equal(r.engagement_duration, null);
  }
});

test("plan errors and incompatible coverage affect only the relevant section", async () => {
  const r = await (await adapter({ reject: "utmSource", mismatch: "referrerHostname" }).get(7)).json();
  assert.equal(r.campaigns, null); assert.equal(r.section_errors.campaigns, "plan_required");
  assert.equal(r.referrals, null); assert.equal(r.section_errors.referrals, "period_unavailable");
  assert.ok(r.pages && r.daily && r.totals && r.lifetime);
  const extra = await (await adapter({ extraBucket: true }).get(7)).json();
  assert.equal(extra.daily, null); assert.equal(extra.section_errors.daily, "period_unavailable");
});

test("administrator guard, period validation and complete outage remain explicit", async () => {
  const denied = adapter({ auth: { error: { status: 403 } } });
  assert.equal((await denied.get(7)).status, 403); assert.equal(denied.requests.length, 0);
  const invalid = adapter(); assert.equal((await invalid.get(90)).status, 400); assert.equal(invalid.requests.length, 0);
  assert.equal((await adapter({ allFail: true }).get(7)).status, 503);
});

const query = { since: "2026-11-10T00:00:00.000Z", until: "2026-12-10T00:00:00.000Z" };
const sample = {
  period_days: 30, reporting_period: query, as_of: "2026-12-10T13:00:00Z",
  totals: { query, data: { visitors: 3, pageviews: 6 } },
  daily: { query, data: [{ timestamp: "2026-12-09T00:00:00Z", visitors: 1, pageviews: 2 }, { timestamp: "2026-12-08T00:00:00Z", visitors: 2, pageviews: 4 }] },
  pages: { query, data: [{ requestPath: "/", visitors: 3, pageviews: 6 }] },
  referrals: { query, data: [{ referrerHostname: "instagram.com", visitors: 3, pageviews: 4 }, { referrerHostname: "l.instagram.com", visitors: 2, pageviews: 2 }] },
  campaigns: null, section_errors: { campaigns: "plan_required" },
  lifetime: { query: { ...query, since: "2026-04-30T00:00:00Z" }, data: { visitors: 10, pageviews: 20 } },
};
function ui(fetch) {
  return driver(hooks => load("app/admin/marketing/TrafficAnalytics.tsx", { react: hooks, "react/jsx-runtime": jsx }, fetch).default);
}
test("traffic presentation distinguishes coverage, UTC bins, Dubai times, visitors and attribution", async () => {
  const d = ui(async () => Response.json(sample)); const props = { getToken: token };
  d.render(props); await d.settle(); const tree = d.render(props); const content = text(tree);
  assert.match(content, /10 Nov 2026, 04:00.*10 Dec 2026, 04:00 Dubai/);
  assert.match(content, /UTC, not Dubai calendar days/);
  assert.match(content, /not marketing tracking sessions, app accounts or attributable customer journeys/);
  assert.match(content, /Historical visitors 10 Historical page views 20/);
  assert.match(content, /30 Apr 2026, 04:00/); assert.match(content, /17:00 Dubai/);
  assert.match(content, /UTM-source data unavailable on the connected provider plan/);
  assert.match(content, /Engagement duration Not measured/);
  assert.doesNotMatch(content, /Campaign traffic|31 days|Direct \/ unidentified/);
  const rows = nodes(tree, n => n.type === "tr");
  assert.ok(rows.some(r => /instagram.com 3 4/.test(text(r))));
  assert.ok(rows.some(r => /l.instagram.com 2 2/.test(text(r))));
  assert.equal(nodes(tree, n => n.type === "title")[0].props.children[0], "2026-12-08");
});

test("failed period refresh retains correctly labelled prior data, controls and independent sections", async () => {
  let fail = false; const requests = [];
  const d = ui(async url => { requests.push(url); return fail ? Response.json({}, { status: 503 }) : Response.json(sample); });
  const props = { getToken: token };d.render(props); await d.settle(); let tree = d.render(props);
  button(tree, "Page views").props.onClick(); tree = d.render(props);
  assert.match(nodes(tree, n => n.type === "svg")[0].props["aria-label"], /pageviews.*UTC/);
  fail = true;button(tree, "7 days").props.onClick();d.render(props);await d.settle();tree=d.render(props);
  assert.match(text(tree), /Update unavailable. Showing previous results/);
  assert.match(text(tree), /Last 30 completed UTC days/);assert.match(requests.at(-1), /period=7$/);
  button(tree, "Refresh").props.onClick();d.render(props);await d.settle();assert.equal(requests.length, 3);
});

test("zero remains zero while missing history, daily series and pages remain unavailable", async () => {
  const d=ui(async()=>Response.json({ ...sample, totals: { query, data: { visitors: 0, pageviews: 0 } }, daily: null, pages: null, lifetime: null }));
  const props={getToken:token};d.render(props);await d.settle();const content=text(d.render(props));
  assert.match(content,/Visitors 0 Page views 0 Views per visitor —/);
  assert.match(content,/Trend data unavailable/);assert.match(content,/Page data unavailable/);
  assert.match(content,/Historical totals and coverage unavailable/);
});
