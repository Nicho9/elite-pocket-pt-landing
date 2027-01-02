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
const css = new Proxy({}, { get: (_, key) => String(key) });

// Exercise the real presentation and event handlers with isolated synthetic data.
// No credentials, production customers, database calls or browser sessions are used.
function load(file, imports, fetch) {
  const dashboard=file.endsWith("page.tsx");
  if(dashboard){
    const react=imports.react;
    imports["../../../lib/marketing/navigation"]={useMarketingNavigation(){
      const [navigation,updateNavigation]=react.useState({section:"overview"});
      return {navigation,updateNavigation};
    }};
    imports["./WebsiteBehaviour"]=()=>null;
    imports["./MarketingDirectorRecommendations"]=()=>null;
    imports["./AnalysisPanel"]={default:()=>null,analysisUrl:"/api/admin/marketing/analysis"};
    imports["./useReportSection"]=load(file.replace("page.tsx","useReportSection.tsx"),imports,fetch);
  }
  imports["./OrganicSocial"]=()=>null;
  imports["./PaidAdvertising"]=()=>null;
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../src/app/admin/marketing/${file}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const loaded = { exports: {} };
  vm.runInNewContext(outputText, {
    module: loaded, exports: loaded.exports, AbortController, URLSearchParams, fetch,
    require(name) {
      assert.ok(Object.hasOwn(imports, name), `Unexpected dependency: ${name}`);
      return imports[name];
    },
  });
  if(dashboard){const inner=()=>loaded.exports.default().props.children.type();return inner;}
  if(file.endsWith("useReportSection.tsx"))return loaded.exports;
  return loaded.exports.default;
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
const button = (tree, label) => {
  const button=nodes(tree,n=>n.type==="button"&&text(n).trim()===label)[0];
  if(button)return button;
  const select=nodes(tree,n=>n.type==="select"&&n.props["aria-label"]==="Acquisition report")[0];
  const option=nodes(select,n=>n.type==="option"&&text(n).trim()===(label==="Revenue"?"Payment attribution":label))[0];
  return option&&{props:{onClick:()=>select.props.onChange({target:{value:option.props.value}})}};
};
const token = async () => "synthetic-admin";
const business = {
  as_of: "2026-12-10T08:00:00Z",
  accounts: { paying: 7, registered: 31, with_access: 12, excluded: 2 },
  contacts: { unique_contacts: 77, without_app_accounts: 51 },
  newsletter: { all_newsletter_contacts: 60, lead_only: 40, accepted: 120 },
  consultation_acquisition: { clients: 4, subsequent_app_registrations: 2, subsequent_registrations_currently_paying: 1 },
  acquisition_sources: [{ source: "friend_referral", registrations: 10, paying_customers: 3, accounts_with_access: 5 }],
  channel_performance: [],
};

test("overview prioritises live-response fields, preserves zero and routes all seven summaries", async () => {
  const destinations = [];
  const d = driver(hooks => load("BusinessOverview.tsx", { react: hooks, "react/jsx-runtime": jsx, "./NewsletterReport": () => null, "./ActivityReport": () => null }, async url => {
    assert.equal(url, "/api/admin/marketing/business");
    return { ok: true, json: async () => business };
  }));
  const props = { getToken: token, revision: 0, section: "overview", onNavigate: value => destinations.push(value) };
  d.render(props); await d.settle(); const tree = d.render(props);
  const cards = nodes(tree, n => n.type === "button" && text(n).includes("View full report")).slice(0, 7);
  const expected = [["Verified paying customers",7,"customers"],["Eligible app registrations",31,"acquisition"],["Accounts with app access",12,"customers"],["Consolidated contacts",77,"leads"],["Newsletter audience",60,"newsletter"],["Contacts without app accounts",51,"leads"],["Consultation clients",4,"consultations"]];
  expected.forEach(([label, value], i) => {
    assert.match(text(cards[i]), new RegExp(`${label} ${value} `)); cards[i].props.onClick();
  });
  assert.deepEqual(destinations, expected.map(row => row[2]));
  assert.match(text(tree), /Audiences overlap and must not be added together/);
  assert.match(text(d.render({ ...props, section: "acquisition" })), /Reported registration sources/);
  assert.match(text(d.render({ ...props, section: "customers" })), /Accounts with app access 12/);
  business.accounts.with_access = 0;
  assert.match(text(d.render({ ...props, section: "customers" })), /Accounts with app access 0/);
  business.accounts.with_access = 12;
});

const customer = {
  user_id: "synthetic-customer", name: "Synthetic test customer", discovery_source: "email",
  original_discovery_source: "friend_referral", correction_reason: "Synthetic correction", corrected_at: "2026-12-09T08:00:00Z",
  primary_acquisition: "newsletter", registered_at: "2026-01-01T08:00:00Z", first_purchase: "2026-02-01T08:00:00Z", currently_paying: true,
  assisted_channels: ["newsletter"], interactions: [{ channel: "newsletter", activity: "Recorded click", occurred_at: "2025-12-01T08:00:00Z", evidence: "recorded_email_click" }],
  commercial_history: [{ event_type: "purchase", occurred_at: "2026-02-01T08:00:00Z", provider: "stripe", payment_status: "paid", refunded: false, money: { amount: "12.34", currency: "EUR", status: "verified" } }],
};

test("original/effective sources, search, profile, timeline and correction submission stay distinct", async () => {
  const record = structuredClone(customer), posts = [];
  const d = driver(hooks => load("CustomerJourneys.tsx", { react: hooks, "react/jsx-runtime": jsx }, async (url, options) => {
    assert.equal(url, "/api/admin/marketing/journeys");
    if (options.method === "POST") {
      const body = JSON.parse(options.body); posts.push(body);
      record.discovery_source = body.source; record.correction_reason = body.reason;
    }
    return { ok: true, json: async () => ({ customers: [record] }) };
  }));
  const props = { getToken: token };
  d.render(props); await d.settle(); let tree = d.render(props);
  const rows = nodes(tree, n => n.type === "tr");
  assert.match(text(rows.find(n => text(n).startsWith("Personal referral"))), /Personal referral 1 0/);
  assert.match(text(rows.find(n => text(n).startsWith("Email"))), /Email 0 1/);
  nodes(tree, n => n.type === "input")[0].props.onChange({ target: { value: "Personal referral" } });
  tree = d.render(props);
  nodes(tree, n => n.type === "button" && text(n).includes(record.name))[0].props.onClick();
  tree = d.render(props);
  assert.match(text(tree), /Original customer-reported acquisition Personal referral/);
  assert.match(text(tree), /Effective acquisition source Email/);
  assert.match(text(tree), /Recorded commercial evidence/);
  assert.match(text(tree), /EUR 12.34/);
  assert.match(text(tree), /Original customer response: Personal referral/);
  button(tree, "Edit discovery source").props.onClick(); tree = d.render(props);
  assert.equal(button(tree, "Save correction").props.disabled, true);
  nodes(tree, n => n.type === "select")[0].props.onChange({ target: { value: "consultation" } });
  nodes(tree, n => n.type === "textarea")[0].props.onChange({ target: { value: "  Reviewed synthetic evidence  " } });
  tree = d.render(props); await button(tree, "Save correction").props.onClick();
  d.render(props); await d.settle(); tree = d.render(props);
  assert.deepEqual(posts, [{ userId: record.user_id, source: "consultation", reason: "Reviewed synthetic evidence" }]);
  assert.match(text(tree), /Original customer-reported acquisition Personal referral/);
  assert.match(text(tree), /Effective acquisition source Consultation/);
  button(tree, "← All customers").props.onClick(); tree = d.render(props);
  assert.match(text(tree), /Individual customers/);
  assert.equal(nodes(tree, n => n.type === "input")[0].props.value, "Personal referral");
});

test("unknown original response is not replaced with the corrected response", async () => {
  const d = driver(hooks => load("CustomerJourneys.tsx", { react: hooks, "react/jsx-runtime": jsx }, async () => ({ ok: true, json: async () => ({ customers: [{ ...customer, original_discovery_source: undefined }] }) })));
  const props = { getToken: token }; d.render(props); await d.settle(); let tree = d.render(props);
  nodes(tree, n => n.type === "button" && text(n).includes(customer.name))[0].props.onClick();
  assert.match(text(d.render(props)), /Original customer-reported acquisition Unavailable/);
});

test("navigation restores both summaries and journeys; Revenue separates unavailable payments from attribution", async () => {
  const commercial = { last_successful_sync: "2026-12-10T08:00:00Z", customer_metrics: [], campaign_metrics: [], monetary_metrics: [{ campaign_id: null, currency: "EUR", attribution_status: "unattributed", transactions: 1, verified_purchase_value: "12.34" }], archived_campaign_metrics: [{ reporting_month: "2026-01-01", campaign_id: "synthetic", currency: "AED", purchase_count: 2, purchase_value_at_archival: "100.00" }], unknown_monetary_values: 3, unknown_refund_status: 2 };
  const client = { auth: { getSession: async () => ({ data: { session: { access_token: "synthetic-admin" } } }) } };
  const report = { commercial, status: { enabled: false, acquisition_start_at: null }, campaigns: [], sources: [], recorded_touchpoints: 0, observed_sessions: 0, aggregate_campaign_requests: 0, aggregate_campaigns: [], archived_recorded_touchpoints: 0, archived_campaigns: [], archived_sources: [] };
  const Business = props => React.createElement("p", null, `Business summary: ${props.section}`);
  const Journeys = () => React.createElement("p", null, "Existing customer journeys");
  const d = driver(hooks => load("page.tsx", {
    react: hooks, "react/jsx-runtime": jsx, "./BusinessOverview": Business, "./CustomerJourneys": Journeys, "./TrafficAnalytics": () => null, "./ActivityReport": () => null,
    "../_components/useAdminAccess": { useAdminAccess: options => { assert.equal(options.preserveNewsletterEditor, true); return { status: "authorized", client }; } },
    "../_components/ManagementState": () => null, "../_components/Management.module.css": css,
  }, async url => ({
    ok: !url.includes("/report") || /section=(acquisition|commercial)/.test(url),
    json: async () => url.includes("/report")
      ? { schema_version: 1, retrieved_at: "2026-12-10T08:00:00Z", data: url.includes("section=commercial") ? commercial : report }
      : { campaigns: [], next_offset: null },
  })));
  d.render(); await d.settle(); let tree = d.render();
  for (const [label, section] of [["Paying customers", "customers"], ["Customer acquisition", "acquisition"]]) {
    button(tree, label).props.onClick(); tree = d.render();
    assert.equal(nodes(tree, n => n.type === Business)[0].props.section, section);
    assert.equal(nodes(tree, n => n.type === Journeys).length, 1);
  }
  button(tree, "Revenue").props.onClick(); d.render(); await d.settle(); tree = d.render();
  assert.equal(nodes(tree, n => n.props.section === "payments").length, 1);
  assert.match(text(tree), /Commercial attribution reporting/);
  assert.match(text(tree), /EUR\s+12\.34/); assert.match(text(tree), /AED\s+100\.00/);
  assert.match(text(tree), /not verified historical payment totals, net revenue or revenue attributable/);
  assert.doesNotMatch(text(tree), /System health/);
  assert.equal(nodes(tree, n => n.type === Journeys).length, 0);
  assert.doesNotThrow(() => renderToStaticMarkup(tree));
  button(tree, "Campaign management").props.onClick(); tree = d.render();
  assert.match(text(tree), /Operational tracking and system health/);
  assert.doesNotMatch(text(tree), /Commercial attribution reporting/);
});
