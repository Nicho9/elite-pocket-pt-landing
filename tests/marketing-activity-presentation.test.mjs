import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const jsx = require("react/jsx-runtime");

// Exercise the real presentation and event handlers with isolated synthetic data.
// No credentials, production customers, database calls or browser sessions are used.
function load(file, imports, fetch) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const loaded = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loaded, exports: loaded.exports, AbortController, AbortSignal, URL, URLSearchParams, Request, Response, fetch,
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
  if (Array.isArray(tree)) return tree.map(text).join(" ");
  if (React.isValidElement(tree)) return tree.props.hidden ? "" : text(tree.props.children);
  return tree == null || typeof tree === "boolean" ? "" : String(tree);
}
const button = (tree, label) => nodes(tree, n => n.type === "button" && text(n).trim() === label)[0];
const token = async () => "synthetic-admin";

const presentation = load("lib/marketing/newsletterPresentation.ts", {});
const sample = [
  { id: "10000000-0000-4000-8000-000000000001", subject: "Synthetic legacy", legacy: true, sent_date: null, analytics: { sent: 9, failed: 2, opened: 3, clicked: 1, openEvents: 5, clickEvents: 2 } },
  { id: "10000000-0000-4000-8000-000000000002", subject: "Synthetic current", legacy: false, sent_date: "2026-12-09T20:30:00Z", analytics: { sent: 10, accepted: 8, delivered: 0, failed: 1, opened: 2, clicked: 1, openEvents: 4, clickEvents: 3 } },
];
const getToken = token;
const imports = hooks => ({ react: hooks, "next/link": "a", "react/jsx-runtime": jsx, "../../../lib/marketing/newsletterPresentation": presentation });
const html = tree => renderToStaticMarkup(tree).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

test("Dubai sending dates, inclusive bounds, undated history and campaign selection", () => {
  const { dubaiDay, selectCampaigns } = presentation;
  assert.equal(dubaiDay("2026-12-09T20:30:00Z"), "2026-12-10");
  assert.equal(dubaiDay("invalid"), null);
  assert.equal(selectCampaigns(sample, "", "2026-12-10", "2026-12-10", "all").length, 2);
  assert.equal(selectCampaigns(sample, "", "2026-12-10", "2026-12-10", "dated").length, 1);
  assert.equal(selectCampaigns(sample, "", "2026-12-11", "", "all")[0].id, sample[0].id);
  assert.equal(selectCampaigns(sample, "", "", "", "undated")[0].sent_date, null);
  assert.equal(selectCampaigns(sample, sample[1].id, "", "", "all").length, 1);
  assert.equal(selectCampaigns(sample, "", "2026-12-11", "2026-12-10", "all").length, 0);
});

test("destination projection retains event counts but excludes recipients and URL identifiers", () => {
  const projected = presentation.newsletterDestinationReport({ legacy: false, recipientAnalytics: [{ email: "private@example.invalid" }], secret: "private", destinations: [
    { id: "link", destination: "https://example.invalid/customer/secret?email=private@example.invalid#token", category: "website", events: 12, unique_clickers: 4, email: "private@example.invalid" },
    { id: "unsubscribe", destination: "https://example.invalid/unsubscribe/secret", category: "unsubscribe", events: 2, unique_clickers: 1 },
  ] });
  assert.equal(projected.destinations[0].destination, "example.invalid");
  assert.equal(projected.destinations[0].events, 12); assert.equal(projected.destinations[0].unique_clickers, 4);
  assert.equal(projected.destinations[1].destination, "Private or unavailable destination");
  assert.doesNotMatch(JSON.stringify(projected), /private@example|recipientAnalytics|secret|\?email|customer/);
  assert.equal(presentation.newsletterDestinationReport({ legacy: true }).destinations, null);
});

test("newsletter displays acknowledgements, legacy unknown delivery, real zero, events and filtering/reset", async () => {
  let fail = false; const requests = [];
  const d = driver(hooks => load("app/admin/marketing/NewsletterReport.tsx", imports(hooks), async url => {
    requests.push(url); if (fail) return { ok: false };
    return { ok: true, json: async () => url.includes("?") ? { legacy: true, destinations: null } : { campaigns: sample } };
  }).default);
  const props = { getToken, revision: 0, audience: 14 };
  assert.match(text(d.render(props)), /Loading newsletter/); await d.settle(); let tree = d.render(props);
  assert.match(text(tree), /Selected campaigns 2 Sending acknowledgements 17 Failed submissions 3 Recorded open events 9 Recorded click events 5/);
  const rows = nodes(tree, n => n.type === "tr").slice(1);
  assert.match(text(rows[0]), /Date unavailable.*9 Unavailable 2 3 1 5 2/);
  assert.match(text(rows[1]), /10\/12\/2026.*8 0 1 2 1 4 3/);
  assert.match(text(tree), /must not be added as globally unique people/);
  nodes(tree, n => n.type === "select")[0].props.onChange({ target: { value: sample[0].id } });
  d.render(props); await d.settle(); tree = d.render(props);
  assert.match(text(tree), /Historical destination-level reporting is unavailable/);
  assert.equal(requests.filter(u => u.includes("?")).length, 1);
  nodes(tree, n => n.type === "select")[1].props.onChange({ target: { value: "dated" } });
  tree = d.render(props); assert.match(text(tree), /selected campaign is outside/);
  button(tree, "Reset newsletter filters").props.onClick(); tree = d.render(props);
  assert.equal(nodes(tree, n => n.type === "select")[0].props.value, "");
  fail = true; button(tree, "Refresh newsletter").props.onClick(); d.render(props); await d.settle(); tree = d.render(props);
  assert.match(text(tree), /Refresh unavailable. Showing previous newsletter results/);
  assert.match(text(tree), /Selected campaigns 2/);
});

test("activity unavailable, verified zero and original-currency totals remain distinct", async () => {
  let payload = { schema_version: 1, available: false, as_of: null, webinars: [ { id: "webinar", slug: "post-workout-nutrition", title: "Synthetic webinar", access_tier: "free", is_published: true } ] };
  const requests = [];
  const d = driver(hooks => load("app/admin/marketing/ActivityReport.tsx", imports(hooks), async url => {
    requests.push(url);
    return { ok: true, json: async () => payload };
  }).default);
  let props = { getToken, section: "webinars" }; d.render(props); await d.settle(); let tree = d.render(props);
  assert.match(html(tree), /Recorded registrations Unavailable/); assert.match(html(tree), /Waitlist entries are not confirmed webinar registrations/);
  payload = { schema_version: 1, available: true, as_of: "2026-12-10T08:00:00Z", clients: 3, appointments: 0, assessments: 1, reports_delivered: 2, subsequent_app_registrations: 1, subsequent_registrations_currently_paying: 0 };
  props = { getToken, section: "consultations" }; d.render(props); await d.settle(); tree = d.render(props);
  assert.match(html(tree), /Recorded appointments 0/); assert.match(html(tree), /Reports delivered 2/); assert.match(html(tree), /neither overlap nor timing establishes causal marketing conversion/);
  payload = { schema_version: 1, available: true, as_of: "2026-12-10T08:00:00Z", currencies: [{ currency: "AED", transactions: 2, verified_transaction_value: "12345678901234567890.12", transactions_marked_refunded: 1 }], verified_payment_transactions: 2 };
  props = { getToken, section: "payments" }; d.render(props); await d.settle(); tree = d.render(props);
  assert.match(html(tree), /12,345,678,901,234,567,890.12/); assert.match(html(tree), /not refund-adjusted net revenue or attributed revenue/);
  assert.deepEqual(requests, ["webinars", "consultations", "payments"].map(section => `/api/admin/marketing/business?section=${section}`));
});

test("consultation summary remains available when the uninstalled extension fails", async () => {
  const d = driver(hooks => load("app/admin/marketing/ActivityReport.tsx", imports(hooks), async () => ({ ok: false })).default);
  const props = { getToken, section: "consultations", consultation: { clients: 4, subsequent_app_registrations: 2, subsequent_registrations_currently_paying: 1 } };
  d.render(props); await d.settle(); const view = html(d.render(props));
  assert.match(view, /Consultation clients 4/); assert.match(view, /Recorded appointments Unavailable/); assert.match(view, /Subsequent app registrations 2/);
});

function route(file, responses, authorized = true) {
  const calls = [];
  const client = { rpc(name, args) { calls.push({ name, args }); return { abortSignal: async () => responses[name] }; }, from(name) { calls.push({ table: name }); return { select(columns) { calls.push({ columns }); return { order() { return { abortSignal: async () => responses.catalogue }; } }; } }; } };
  const { GET } = load(`app/api/admin/marketing/${file}/route.ts`, {
    "../../newsletter/auth": { requireNewsletterAdmin: async () => authorized ? { user: {} } : { error: Response.json({ error: "Denied" }, { status: 403 }) } },
    "../../../../../lib/marketing/server": { createMarketingClient: () => client },
    "../../../../../lib/marketing/newsletterPresentation": presentation,
  });
  return { calls, get: query => GET(new Request(`http://localhost/api/admin/marketing/${file}${query ?? ""}`)) };
}

test("newsletter API preserves summary, restricts detail to reported campaigns and projects private data", async () => {
  const r = route("newsletter", { marketing_newsletter_campaigns_v1: { data: sample }, newsletter_report_v1: { data: { legacy: false, recipientAnalytics: [{ email: "private@example.invalid" }], destinations: [] } } });
  const summary = await r.get(); assert.deepEqual(await summary.json(), { campaigns: sample }); assert.equal(summary.headers.get("Cache-Control"), "private, no-store");
  assert.equal((await r.get("?campaign=invalid")).status, 400);
  assert.equal((await r.get("?campaign=10000000-0000-4000-8000-000000000099")).status, 404);
  assert.equal(r.calls.filter(c => c.name === "newsletter_report_v1").length, 0);
  const detail = await r.get(`?campaign=${sample[1].id}`); assert.deepEqual(await detail.json(), { legacy: false, destinations: [] });
  assert.equal(r.calls.at(-1).args.p_kind, "production"); assert.equal(r.calls.at(-1).args.p_offset, 0);
  const denied = route("newsletter", {}, false); assert.equal((await denied.get()).status, 403); assert.equal(denied.calls.length, 0);
});

test("business sections validate selection, restrict access and provide a metric-free catalogue fallback", async () => {
  const denied = route("business", {}, false); assert.equal((await denied.get("?section=webinars")).status, 403); assert.equal(denied.calls.length, 0);
  const r = route("business", { marketing_webinar_activity_v1: { error: { code: "PGRST202" } }, catalogue: { data: [{ id: "webinar", title: "Synthetic" }] }, marketing_consultation_activity_v1: { error: {} } });
  assert.equal((await r.get("?section=unknown")).status, 400); assert.equal(r.calls.length, 0);
  const result = await r.get("?section=webinars"); assert.deepEqual(await result.json(), { schema_version: 1, available: false, as_of: null, webinars: [{ id: "webinar", title: "Synthetic" }] });
  assert.equal(r.calls.find(c => c.columns)?.columns, "id,slug,title,access_tier,is_published");
  assert.equal((await r.get("?section=consultations")).status, 503);
});

test("business default response is unchanged and sections call only their own reporting function", async () => {
  const original = { schema_version: 1, accounts: { registered: 0 }, contacts: {}, newsletter: {}, acquisition_sources: [], channel_performance: [], retained_field: "unchanged" };
  const payload = { schema_version: 1, as_of: "2026-12-10T08:00:00Z", clients: 0, currencies: [], webinars: [] };
  const r = route("business", {
    marketing_business_dashboard_v1: { data: original },
    marketing_webinar_activity_v1: { data: payload },
    marketing_consultation_activity_v1: { data: payload },
    marketing_historical_payments_v1: { data: payload },
  });
  const response = await r.get();
  assert.deepEqual(await response.json(), original);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Vary"), "Authorization, Cookie");
  assert.deepEqual(r.calls.map(c => c.name), ["marketing_business_dashboard_v1"]);
  for (const [section, name] of [["webinars", "marketing_webinar_activity_v1"], ["consultations", "marketing_consultation_activity_v1"], ["payments", "marketing_historical_payments_v1"]]) {
    const before = r.calls.length;
    const response = await r.get(`?section=${section}`);
    assert.deepEqual(await response.json(), { ...payload, available: true });
    assert.equal(r.calls.length, before + 1); assert.equal(r.calls.at(-1).name, name);
  }
  const before = r.calls.length;
  assert.equal((await r.get("?section=")).status, 400);
  assert.equal(r.calls.length, before);
});

test("business section failures remain independent of the default summary and other sections", async () => {
  const r = route("business", {
    marketing_business_dashboard_v1: { error: {} },
    marketing_historical_payments_v1: { error: {} },
    marketing_consultation_activity_v1: { data: { schema_version: 1, as_of: "2026-12-10T08:00:00Z", clients: 2 } },
  });
  assert.equal((await r.get()).status, 503);
  assert.equal((await r.get("?section=payments")).status, 503);
  const good = await r.get("?section=consultations");
  assert.equal(good.status, 200); assert.equal((await good.json()).clients, 2);
});

test("section switching cancels stale work and a failed refresh retains only that section's results", async () => {
  const pending = [];
  const d = driver(hooks => load("app/admin/marketing/ActivityReport.tsx", imports(hooks), (url, options) => new Promise(resolve => pending.push({ url, options, resolve }))).default);
  let props = { getToken, section: "webinars" };
  d.render(props); await d.settle();
  props = { getToken, section: "consultations" }; d.render(props); await d.settle();
  assert.equal(pending[0].options.signal.aborted, true);
  pending[0].resolve({ ok: true, json: async () => ({ schema_version: 1, available: true, webinars: [{ id: "stale", title: "Stale webinar" }] }) });
  pending[1].resolve({ ok: true, json: async () => ({ schema_version: 1, available: true, clients: 8, appointments: 0 }) });
  await d.settle(); let tree = d.render(props);
  assert.match(html(tree), /Consultation clients 8/); assert.doesNotMatch(html(tree), /Stale webinar/);
  nodes(tree, n => n.type === "button" && /Refresh\s+activity/.test(text(n)))[0].props.onClick();
  d.render(props); await d.settle();
  pending[2].resolve({ ok: false }); await d.settle(); tree = d.render(props);
  assert.match(html(tree), /Refresh unavailable. Showing previous results/);
  assert.match(html(tree), /Consultation clients 8/);
});

test("Blueprint lead totals remain separate from member progress and the introduction", async () => {
  const webinars = [
    { slug: "post-workout-nutrition", server_participants: 1, server_completions: 0 },
    { slug: "an-introduction-to-performance-nutrition", recorded_registrations: 7 },
  ];
  const report = { registration_coverage: "post_workout_register", recorded_registrations: 4,
    registered_participants: 3, registered_completions: 2, directory: null };
  const r = route("business", {
    marketing_webinar_activity_v1: { data: { schema_version: 1, as_of: "2026-12-28", webinars } },
    post_workout_report_v1: { data: report },
  });
  const result = await (await r.get("?section=webinars")).json();
  assert.equal(result.webinars[0].registered_completions, 2);
  assert.equal(result.webinars[0].server_completions, 0);
  assert.equal(result.webinars[1].recorded_registrations, 7);
  assert.equal(result.webinars[1].registered_participants, undefined);
  assert.equal(r.calls[1].args.p.directory, undefined);
});
