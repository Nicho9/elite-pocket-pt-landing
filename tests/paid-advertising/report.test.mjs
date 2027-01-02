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

// Dubai delivery day, 1 January. Meta supplied indicators with empty values.
const campaigns = [
  ["A | App Access", "Paid website subscriptions", "conversions:subscribe_website", "24.51", 3533, 81, 66, 7],
  ["B | VIP Coaching", "Applications submitted", "conversions:submit_application_website", "11.79", 1526, 48, 41, 4],
  ["C | Six-Week Transformation", "Purchases", "actions:offsite_conversion.fb_pixel_purchase", "18.81", 1945, 36, 18, 10],
  ["D | 48-Hour Nutrition and Training Analysis", "Registrations", "actions:offsite_conversion.fb_pixel_lead", "15.98", 423, 10, 5, 2],
  ["E | Post-Workout Nutrition Webinar", "Webinar registrations", "actions:offsite_conversion.fb_pixel_complete_registration", "11.54", 286, 12, 5, 1],
];
const stat = (action_type, value) => ({ action_type, value: String(value) });
const like = "onsite_conversion.post_net_like";
const snapshot = campaigns.map(([name, , indicator, spend, impressions, clicks, links, likes], i) =>
  row(String(i + 1), {
    spend, impressions: String(impressions), clicks: String(clicks), inline_link_clicks: String(links),
    actions: [stat(like, likes), stat("post_reaction", 8), stat("link_click", 999), stat("video_view", 20)],
    results: [{ indicator, values: [] }],
    cost_per_result: [{ indicator, values: [] }],
  }, { name: "EPPT | 202701 | " + name, day: "2027-01-01" })
);
const report = (rows, patch = {}) => buildReport([source(rows, {
  from: "2027-01-01", to: "2027-01-01", completed: "2027-01-02T03:04:22Z", ...patch,
})]).groups[0];
const measured = (i, n, patch = {}) => ({
  ...snapshot[i],
  metrics: { ...snapshot[i].metrics, ...outcome(String(n), "999", campaigns[i][2]), ...patch },
});

test("1 January in Dubai reproduces all five campaigns and distinguishes net likes from missing goals", () => {
  const { entities, values: v, sources, days } = report(snapshot);
  assert.equal(sources[0].timezone, "Asia/Dubai");
  assert.equal(days.length, 1);
  assert.deepEqual([v.spend, v.impressions, v.clicks, v.links, v.likes], [82.63, 7713, 187, 135, 24]);
  assert.equal(paid.money(v.costPerLink, "AED"), "AED 0.61");
  for (const e of entities) {
    const [, goal, , spend, , , links, likes] = campaigns[Number(e.id) - 1];
    assert.deepEqual([e.values.links, e.values.likes, e.values.goal, e.values.result], [links, likes, goal, null]);
    assert.equal(e.values.costPerLink, Number(spend) / links);
    assert.equal(e.engagement.find((a) => a.name === "Video View").value, 20);
    assert.equal(Object.keys(e.values.outcomes).length, 0);
  }
});

test("only the exact goal counts, regardless of result order, with no mixed summary, day or platform totals", () => {
  const group = report(campaigns.map(([, , indicator], i) => measured(i, i + 1, {
    results: [
      ...outcome("700", "1", "actions:" + like).results,
      ...outcome("500", "1", campaigns[(i + 1) % 5][2]).results,
      ...outcome(String(i + 1), "999", indicator).results,
    ],
  })));
  for (const e of group.entities) {
    const result = e.values.result;
    assert.equal(result.name, campaigns[e.id - 1][1]);
    assert.equal(result.value, Number(e.id));
    assert.equal(result.cost, e.values.spend / result.value);
  }
  for (const v of [group.values, group.days[0].values, group.sources[0].values]) {
    assert.equal(v.result, null);
    assert.equal(Object.keys(v.outcomes).length, 0);
  }
});

test("zero is measured, never replaced or divided into spend, and missing link counts stay unavailable", () => {
  const zero = measured(2, 0, {
    inline_link_clicks: "0",
    actions: [stat("offsite_conversion.fb_pixel_purchase", 42), stat(like, 0)],
  });
  const v = report([zero]).entities[0].values;
  assert.deepEqual([v.likes, v.links, v.costPerLink, v.result.value, v.result.cost], [0, 0, null, 0, null]);
  const missing = report([measured(2, 3, {
    spend: undefined, inline_link_clicks: undefined, actions: [stat("link_click", 18)],
  })]).values;
  assert.deepEqual([missing.likes, missing.links, missing.costPerLink, missing.result.cost], [null, null, null, null]);
});

test("no engagement in any outcome family, even without a known campaign or a website event", () => {
  for (const name of ["Unknown", "A — App Access"]) {
    const actions = [like, "onsite_conversion.post_save", "post_reaction", "link_click", "landing_page_view"].map(k => stat(k, 100));
    const v = report([row("1", {
      actions, conversions: actions, results: actions.flatMap(a => outcome("3", "2", "actions:" + a.action_type).results),
    }, { name, day: "2027-01-01" })]).values;
    assert.equal(Object.keys(v.outcomes).length, 0);
    assert.equal(v.result, null);
    assert.equal(v.likes, 100);
    assert.equal(v.visits, 100);
  }
});

test("ad sets and creatives inherit the parent, including exact underlying actions and conversions", () => {
  for (const grain of ["adset", "ad"]) {
    for (const [i, [, goal, indicator]] of campaigns.entries()) {
      const [family, kind] = indicator.split(":");
      const input = measured(i, 2, { results: [], [family]: [stat(kind, 2), stat(like, 100)] });
      const [e] = report([{ ...input, name: "A01" }], { grain, path: [snapshot[i].name] }).entities;
      assert.equal(e.name, "A01");
      assert.equal(e.values.goal, goal);
      assert.equal(e.values.result.value, 2);
      assert.equal(e.values.result.cost, e.values.spend / 2);
    }
  }
  const renamed = report([{ ...measured(0, 1), name: "A01" }], {
    grain: "ad", path: ["Renamed campaign"], campaignId: "120251113655710619",
  });
  assert.equal(renamed.entities[0].values.goal, "Paid website subscriptions");
});

test("cost uses pooled spend including zero days and is withheld for partial or incompatible counts", () => {
  const earlier = { ...measured(0, 0, { spend: "5.49" }), day: "2026-12-31" };
  const period = { from: "2026-12-30" };
  const complete = report([earlier, measured(0, 3, { cost_per_result: [] })], period);
  assert.equal(complete.values.result.value, 3);
  assert.equal(complete.values.result.cost, 10);
  assert.equal(complete.days[0].values.samples, 0);
  assert.equal(complete.days[1].values.result.value, 0);
  const sparse = report([earlier, snapshot[0]], period).values;
  assert.equal(sparse.result.observations, 1);
  assert.equal(sparse.result.cost, null);
  const changed = report([earlier, measured(0, 3, { attribution_setting: "1d_click" })], period).values;
  assert.equal(changed.result, null);
  const windows = ["1d_view", "7d_click"].map(w => ({ value: "8", attribution_windows: [w] }));
  const results = [{ indicator: campaigns[0][2], values: windows }];
  assert.equal(report([measured(0, 3, { results })]).values.result, null);
  windows.push({ value: "2", attribution_windows: ["default"] });
  assert.equal(report([measured(0, 3, { results })]).values.result.value, 2);
});
