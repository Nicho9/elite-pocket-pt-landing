import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../helpers/marketing-director-harness.mjs";
const paid = load("lib/marketing/paidAdvertising.ts", {});
const { buildReport } = load("lib/marketing/paidReport.ts", { "./paidAdvertising": paid });
const row = (id, metrics = {}, patch = {}) => ({
  id,
  day: "2026-12-18",
  name: "Example",
  status: "ACTIVE",
  currency: "AED",
  definition: "unified",
  availability: {},
  metrics: {
    impressions: "100",
    clicks: "10",
    reach: "80",
    frequency: "1.25",
    spend: "10.20",
    attribution_setting: "7d_click",
    ...metrics,
  },
  ...patch,
});
const source = (rows, patch = {}) => ({
  platform: "meta",
  from: "2026-12-17",
  to: "2026-12-18",
  grain: "campaign",
  currency: "AED",
  active: 1,
  timezone: "Asia/Dubai",
  rows,
  inventory: [],
  ...patch,
});
const outcome = (n, price, indicator = "actions:lead", window = "7d_click") => ({
  results: [{ indicator, values: [{ attribution_windows: [window], value: n }] }],
  cost_per_result: [{ indicator, values: [{ attribution_windows: [window], value: price }] }],
});
test("All Platforms combines compatible rows without conflating identities or reach", () => {
  const [g] = buildReport([
    source([row("1", outcome("1", "10.2"))]),
    source([row("1", { ...outcome("3", "6.6"), spend: "19.80", impressions: "300" })], { platform: "google" }),
  ]).groups;
  assert.equal(g.values.spend, 30);
  assert.equal(g.values.ctr, 5);
  assert.equal(g.values.cpm, 75);
  assert.equal(g.values.cpc, 1.5);
  assert.equal(g.active, 2);
  assert.equal(g.entities.length, 2);
  assert.equal(g.values.reach, null);
  assert.equal(g.values.frequency, null);
  assert.equal(g.entities[1].audience[0].reach, 80);
  assert.equal(g.days[0].values.spend, null);
  const o = Object.values(g.values.outcomes);
  assert.equal(o.length, 1);
  assert.equal(o[0].value, 4);
  assert.equal(o[0].cost, 7.5);
});
test("Original currencies, incompatible reporting calendars and subordinate spend never merge", () => {
  const usd = source([row("1", { spend: "8.40" }, { currency: "USD" })], { currency: "USD", platform: "apple" });
  const groups = buildReport([
    source([row("1")]),
    usd,
    source([row("1")], { timezone: "UTC", platform: "google" }),
    source([row("1")], { grain: "ad" }),
  ]).groups;
  assert.equal(groups.length, 4);
  assert.equal(groups[0].values.spend, 10.2);
  assert.equal(groups[1].values.spend, 8.4);
  assert.throws(() => buildReport([source(usd.rows)]));
});
test("Attribution settings, windows, types and measurement families remain distinct", () => {
  const g = buildReport([source([
    row("1", outcome("1", "1")),
    row("2", outcome("2", "5", "actions:mobile_app_install")),
    row("3", outcome("3", "7", "actions:lead", "1d_view")),
    row("4", { ...outcome("4", "8"), attribution_setting: "1d_click" }),
    row("5", {
      actions: [{ action_type: "lead", value: "7" }, { action_type: "landing_page_view", value: "4" }],
      conversions: [{ action_type: "lead", value: "9" }],
    }),
  ])]).groups[0];
  assert.equal(Object.keys(g.values.outcomes).length, 6);
  assert.equal(g.values.visits, null);
  assert.equal(g.entities.find((e) => e.id === "5").values.visits, 4);
});
test("Zero, missing, unsupported and gaps remain different and costs require matching evidence", () => {
  const first = row("1", { spend: "0", clicks: "0", inline_link_clicks: "0", ...outcome("1", "1") }, {
    availability: { cpc: "unsupported" },
  });
  const second = row("2", { ...outcome("5", "2"), cost_per_result: [], spend: undefined });
  const g = buildReport([source([first, second])]).groups[0];
  assert.equal(g.values.spend, null);
  assert.equal(g.values.links, null);
  assert.equal(g.values.unsupported[0], "cpc");
  assert.equal(g.entities[0].values.spend, 0);
  assert.equal(g.entities[0].values.links, 0);
  assert.equal(Object.values(g.values.outcomes)[0].cost, null);
  assert.equal(buildReport([source([])]).groups[0].values.clicks, null);
});
test("Inclusive custom dates, sensible defaults, exact hierarchy and valid filters", () => {
  const parse = (s) => paid.selection(new URLSearchParams(s));
  assert.equal(parse("").platform, "all");
  assert.equal(parse("").period, "30");
  for (
    const q of [
      "period=bad",
      "period=custom&from=2026-02-30&to=2026-04-01",
      "from=2026-04-01",
      "ad=123",
      "adset=abc",
      "platform=foo",
      "campaign=111",
      "period=custom&from=2024-01-01&to=2026-01-01",
    ]
  ) {
    assert.equal(parse(q), null);
  }
  const q = "platform=meta&period=custom&from=2026-03-01&to=2026-03-31&campaign=101&adset=201&ad=301";
  assert.equal(paid.queryFor(parse(q)), q);
});
