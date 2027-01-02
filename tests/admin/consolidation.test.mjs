import test from "node:test";
import assert from "node:assert/strict";
import fixtures from "./data.cjs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
const { m, f, dates, fixtures: baseSample } = fixtures;
function sample() {
  const input = baseSample();
  const { people, terms } = input.data;
  Object.assign(people[1], { tier: "vip", designated: false });
  Object.assign(people[14], { tier: "vip", designated: true });
  Object.assign(terms[14], { plan: "monthly", sku: "vip-monthly", provider: "stripe" });
  const [order] = input.orders;
  Object.assign(people[19], { order: order.id, start: order.start, end: order.end });
  return input;
}
const members = ({ data, orders }, q = {}) => m.membership(data, orders, new URLSearchParams(q));
const finance = ({ source, orders }, view = "Billings", currency = "AED") =>
  f.calculate(source, orders, "2026-12-01", "2026-12-28", currency, view);
for (const [i, count] of [46, 22, 15, 11, 5, 1, 2, 2].entries()) {
  test(m.cards[i] + " reconciles through every page", () => {
    const input = sample(), summary = members(input), records = [];
    assert.equal(summary.rows.length, 0);
    assert.equal(summary.counts[i], count);
    for (let page = 1; page <= Math.ceil(count / 20); page++) {
      const report = members(input, { card: i, page });
      records.push(...report.rows);
      assert.equal(report.total, count);
    }
    assert.equal(new Set(records.map((x) => x.id)).size, count);
  });
}
test("Paid Users reconciles monthly and annual accounts including prepaid Band passes", () => {
  const input = sample(), before = members(input).counts;
  const pass = {
    order: "ABCD1234", amount: 269, paidAt: "2026-12-01T00:00:00Z",
    start: "2026-12-01T00:00:01Z", end: "2027-12-01T00:00:01Z",
  };
  // Monthly overlap, annual overlap, prepaid-only, no app access, excluded account.
  input.data.people[46].access = true;
  input.data.bandAnnual = { member1: pass, member2: pass, member20: pass, member28: pass, member46: pass };
  input.data.people.push({ ...input.data.people[20] });
  const expected = [...before];
  expected[2]++;
  expected[4] += 2;
  assert.deepEqual(members(input).counts, expected);
  const [paid, monthly, annual] = [2, 3, 4].map((card) => {
    const report = members(input, { card });
    const ids = new Set(report.rows.map((r) => r.id));
    assert.deepEqual(report.counts, expected);
    assert.equal(report.total, expected[card]);
    assert.equal(ids.size, report.total);
    assert.ok(report.rows.every((r) => r.tags.includes("Paid")));
    assert.ok(report.rows.find((r) => r.id === "member1").tags.includes("Both intervals"));
    return ids;
  });
  assert.deepEqual(paid, new Set([...monthly, ...annual]));
  assert.ok(annual.has("member2") && !monthly.has("member20"));
  const stripe = members(input, { card: 4, tag: "Stripe", q: "member20" });
  assert.equal(stripe.matched, 1);
  assert.deepEqual(members(input, { card: 2, tag: "Stripe", q: "member20" }).rows, stripe.rows);
  const [row] = stripe.rows;
  assert.ok(row.tags.includes("Stripe prepaid annual") && row.tags.includes("Annual"));
  for (const tag of ["No current payment", "Pending cancellation", "Renewal unknown"]) {
    assert.ok(!row.tags.includes(tag));
  }
  assert.equal(row.terms[0].order, pass.order);
  assert.equal(row.terms[0].end, pass.end);
  assert.equal(row.terms[0].provider, "stripe");
  assert.equal(row.terms[0].billing, "Prepaid");
  assert.equal(members(input, { card: 3, q: "member20" }).matched, 0);
});
test("Count VIP subscriptions and deduplicate overlapping app plans", () => {
  const input = sample();
  assert.equal(members(input, { card: 2, tag: "Both intervals" }).matched, 1);
  input.data.terms[0].refund = true;
  assert.equal(members(input).counts[2], 15);
  input.data.terms[17].active = false;
  assert.equal(members(input).counts[2], 14);
});
test("Fraud, free periods and missing proof do not count", () => {
  const input = sample();
  for (const t of input.data.terms) t.verified = false;
  assert.equal(members(input).counts[2], 0);
});
test("Search, excluded and adoption scopes remain independent", () => {
  const d = sample();
  assert.equal(members(d, { card: 0, q: "riley" }).matched, 1);
  assert.equal(members(d, { card: 0, scope: "excluded" }).total, 2);
  assert.equal(members(d, { card: 0, adoption: "Workouts" }).matched, 23);
});
test("No participant total with missing identity or one unavailable project", () => {
  const d = sample();
  d.orders[0].uid = null;
  d.data.people[19].order = null;
  assert.equal(members(d).counts[5], null);
  d.orders = null;
  assert.equal(members(d).counts[5], null);
  assert.equal(members(d).counts[2], 15);
});
test("Duplicate guest orders, refunds and exclusive window", () => {
  const d = sample();
  d.orders.push({ ...d.orders[0], id: "dup" });
  assert.equal(members(d).counts[5], 1);
  d.orders[0].state = "refunded";
  d.data.asOf = d.orders[1].end;
  assert.equal(members(d).counts[5], 0);
});
test("Expired without confirmation, later billing failure, refunds and returns excluded", () => {
  const d = sample();
  d.data.history.splice(1, 1);
  assert.equal(members(d).counts[6], 1);
  d.data.history.push({ ...d.data.history[1], type: "billing_failure", at: "2026-12-10T12:00:00Z" });
  assert.equal(members(d).counts[6], 0);
  const x = sample();
  x.data.payments[15].refund = true;
  x.data.history.push({ ...x.data.history[2], type: "purchase", at: "2026-12-22T00:00:00Z" });
  assert.equal(members(x).counts[6], 0);
});
test("Dubai month and week boundaries", () => {
  assert.equal(dates.day("2026-11-30T20:00:00Z"), "2026-12-01");
  assert.equal(dates.bounds("Weekly", "2026-12-27").from, "2026-12-21");
  assert.equal(members(sample(), { card: 6, from: "2026-12-15", to: "2026-12-20" }).total, 0);
});
test("Decimal rounding and annual recognition conserve minor units", () => {
  assert.equal(f.fixed("1.005", 2), 101n);
  assert.equal(f.fixed("7.50", 0), 8n);
  assert.equal(f.fixed("2.1245", 3), 2125n);
  let amount = 0n;
  for (let i = 0; i < 365; i++) amount += f.portion(100001n, 0, 365, i, i + 1);
  assert.equal(amount, 100001n);
});
test("Production key and single advertising grain deduplicate", () => {
  const d = sample();
  d.source.sales.push(d.source.sales[0]);
  d.source.ads.push(d.source.ads[0]);
  const x = finance(d);
  assert.equal(x.totals.ad, 4525);
  assert.equal(x.lines.filter((l) => l.side === "income").length, 19);
  assert.equal(x.totals.cost, 8050 + 4525);
});
test("Documented daily rate takes precedence over the indicative USD rate", () => {
  const d = sample();
  const first = finance(d);
  assert.equal(first.lines.find((l) => l.category.startsWith("Six")).amount, 36541);
  assert.equal(first.coverage.income.indicative, 1);
  d.source.entries.push({
    id: "fx",
    revision: 1,
    body: { ...d.source.entries[0].body, kind: "FX rate", amount: "3.67", currency: "USD" },
  });
  const x = finance(d);
  const sum = (key) =>
    Object.values(Object.groupBy(x.lines.filter((l) => l.side === "income"), (l) => l[key])).flat().reduce(
      (n, l) => n + l.amount,
      0,
    );
  assert.equal(x.totals.income, sum("channel"));
  assert.equal(x.totals.income, sum("category"));
  assert.equal(x.lines.find((l) => l.category.startsWith("Six")).amount, 36517);
});
test("Recurring estimates and superseded corrections never add to actuals", () => {
  const d = sample(), r = d.source.entries[0];
  d.source.entries.push({ ...r, revision: 2, body: { ...r.body, status: "Estimate" } });
  assert.equal(finance(d).totals.cost, 4525);
  d.source.entries.push({ ...r, revision: 3, body: { ...r.body, amount: "85.99" } });
  assert.equal(finance(d).totals.cost, 8599 + 4525);
});
test("Settlements do not become sales and monthly income excludes one-offs and annual purchases", () => {
  const d = sample();
  d.orders = [];
  const before = finance(d);
  d.source.entries.push({
    id: "bank",
    revision: 1,
    body: { ...d.source.entries[0].body, kind: "Payout", amount: "200" },
  });
  assert.equal(finance(d).totals.income, before.totals.income);
  assert.equal(finance(d, "Cash").totals.settlement, 11950);
  assert.equal(finance(sample()).totals.mrr, before.totals.mrr);
  assert.equal(before.lines.find((x) => x.key === "term2" && x.side === "income").amount, 60000);
  assert.equal(before.lines.some((x) => x.key === "term2" && x.side === "mrr"), false);
});
test("Refund, chargeback and commission directions", () => {
  const d = sample();
  d.orders = [];
  const before = finance(d).totals.income;
  for (const kind of ["Refund", "Chargeback", "Commission"]) {
    d.source.entries.push({
      id: kind,
      revision: 1,
      body: { ...d.source.entries[0].body, kind, amount: "10" },
    });
  }
  assert.equal(finance(d).totals.income, before - 2000);
  assert.equal(finance(d).totals.cost, 9050 + 4525);
});

test("Monthly and annual due dates clamp at month end", () => {
  assert.equal(f.nextRenewal("2028-02-29", "Annual"), "2029-02-28");
  assert.equal(f.nextRenewal("2026-01-31", "Monthly"), "2026-02-28");
});
test("Netted fees affect earnings once without a second cash outflow", () => {
  const d = sample();
  d.source.entries[0].body.netted = true;
  assert.equal(finance(d, "Cash").totals.settlement, null);
  assert.equal(finance(d, "Earned").totals.cost, 8050 + 4525);
});

test("Flagged sales retain the original charge and a dated reversal reduces it exactly once", () => {
  const d = sample();
  d.orders = [];
  d.source.sales = [{ ...d.source.sales[0], refund: true, end: "2026-12-21T00:00:00Z" }];
  const adjust = { ...d.source.entries[0].body, kind: "Refund", amount: "17.50", netted: true };
  d.source.entries.push({ id: "refund", revision: 1, body: adjust });
  for (const view of ["Billings", "Earned"]) {
    const x = finance(d, view);
    assert.equal(x.totals.income, 5250);
    assert.equal(x.totals.mrr, null);
    assert.equal(x.totals.surplus, null);
    assert.ok(x.missing.some((s) => s.includes("Refund flagged")));
  }
  d.source.entries.push({ id: "refund", revision: 2, body: { ...adjust, amount: "70" } });
  assert.equal(finance(d, "Earned").totals.income, 0);
  assert.equal(finance(d, "Cash").totals.settlement, -8050);
});
test("Statement taxes, netted fees and campaign evidence reconcile separately from payouts", () => {
  const d = sample();
  d.orders = [];
  d.source.sales = [d.source.sales[0]];
  for (const [kind, amount] of [["Fee", "3"], ["Tax withheld", "5"], ["Payout", "62"], ["Expense", "45.25"]]) {
    d.source.entries.push({ id: kind, revision: 1, body: {
      ...d.source.entries[0].body, category: kind === "Expense" ? "Advertising" : kind,
      amount, kind, netted: ["Tax withheld", "Fee"].includes(kind),
    } });
  }
  const t = finance(d).totals;
  assert.deepEqual([t.income, t.cost, t.ad], [6500, 12875, 4525]);
  assert.equal(finance(d, "Cash").totals.settlement, 6200 - 8050 - 4525);
});
test("Known non-renewal is excluded and uncertainty on active VIP is disclosed", () => {
  const d = sample();
  const s = d.source.sales[0];
  d.source.sales = [{ ...s, renew: false }, { ...s, product: "vip", key: "vip", renew: null }];
  const x = finance(d);
  assert.equal(x.totals.mrr, 7000);
  assert.equal(x.lines.find((l) => l.side === "mrr").category, "VIP Coaching");
  assert.ok(x.missing.some((s) => s.includes("unconfirmed renewal")));
});

test("Lead Magnets keeps registrations and paid orders distinct from active people", () => {
  const input = sample(), [paid] = input.orders;
  input.orders.push(
    { ...paid, id: "second" },
    { ...paid, id: "unpaid", state: "open", verified: false, guest: true, uid: null },
    { ...paid, id: "refunded", state: "refunded" },
    { ...paid, id: "unverified", verified: false, state: "review" },
    { ...paid, id: "void", removed: paid.paid },
  );
  const dashboard = members(input);
  const list = members(input, { card: 5, scope: "orders" });
  assert.equal(list.total, 6);
  assert.deepEqual(dashboard.sixWeek, { registrations: list.total, paidOrders: 2 });
  assert.equal(dashboard.counts[5], 1);
  assert.deepEqual(dashboard.rows, []);
  input.orders[0].registered = null;
  assert.equal(members(input).sixWeek.registrations, null);
  input.orders = [];
  assert.deepEqual(members(input).sixWeek, { registrations: 0, paidOrders: 0 });
  input.orders = null;
  assert.equal(members(input).sixWeek, null);
  assert.equal(members(input).counts[5], null);
});

test("An unconverted sale preserves the verified subtotal, original currencies and independent costs", () => {
  const d = sample();
  d.orders = [];
  const s = d.source.sales[0];
  d.source.sales = [s, { ...s, key: "jpy", currency: "JPY", amount: "9701" }];
  const x = finance(d);
  assert.equal(x.totals.income, 7000);
  assert.equal(x.totals.mrr, 7000);
  assert.equal(x.coverage.income.omitted, 1);
  assert.deepEqual(x.coverage.income.originals, { AED: 7000, JPY: 9701 });
  assert.equal(x.totals.cost, 8050 + 4525);
  assert.equal(x.totals.surplus, null);
  d.source.sales.shift();
  assert.equal(finance(d).totals.income, null);
  assert.deepEqual(finance(d).coverage.income.originals, { JPY: 9701 });
});
test("Reference FX uses the last common observation, never forward, stale or malformed data", () => {
  const { readReferences, referenceQuote } = fixtures.exchange;
  const row = (c, date, rate) => ["EXR.D." + c + ".EUR.SP00.A","D",c,"EUR","SP00","A",date,rate,"A","F"].join(",");
  const refs = readReferences([row("USD","2026-11-30","1.20"),row("GBP","2026-11-30","0.80"),
    row("USD","2026-12-02","1.75"),row("GBP","2026-12-01","-1")].join("\n"));
  assert.equal(referenceQuote(refs, "GBP", "USD", "2026-11-28"), null);
  assert.equal(referenceQuote(refs, "GBP", "USD", "2026-12-08"), null);
  const { source } = sample();
  source.sales = [{ ...source.sales[2], currency: "GBP", amount: "199.99" }];
  const calc = (target) => f.calculate(source, [], "2026-12-01","2026-12-28",target,"Billings",refs);
  assert.equal(calc("USD").totals.income, 29999);
  assert.equal(calc("AED").totals.income, 110169); // 199.99 × (1.20 / 0.80) × 3.6725 = 1101.6949125
  assert.equal(calc("USD").totals.mrr, null);
  assert.equal(calc("USD").coverage.income.originals.GBP, 19999);
  assert.equal(calc("USD").coverage.mrr.count, 0);
  assert.match(calc("USD").lines.find((l) => l.side === "income").fx, /ECB 2026-11-30/);
});
test("Full annual FX billings are separate from active monthly renewal evidence", () => {
  const d = sample(), s = d.source.sales[2];
  d.source.sales = [{ ...s, currency: "USD", amount: "199.99", renew: null },
    { ...d.source.sales[0], renew: true }, { ...d.source.sales[1], renew: false },
    { ...d.source.sales[15], current: true }];
  const x = finance(d);
  assert.equal(x.lines.find((l) => l.key === s.key && l.side === "income").amount,73446);
  assert.equal(x.totals.mrr, 7000);
  assert.equal(x.confirmed, 7000);
  assert.equal(x.uncertain, 0);
  assert.equal(x.currentValue, 14000);
  assert.equal(x.coverage.ending.count, 1);
  assert.equal(x.coverage.mrr.count, 1);
  assert.equal(finance(d, "Earned", "USD").confirmed, 1906);
});
test("Undated verified service earns without fabricating a billing date or expenses", () => {
  const d = sample();
  d.orders = [];
  d.source.entries = [];
  d.source.sales = [{ ...d.source.sales[0], purchased: null, end: "2026-12-27T00:00:00Z" }];
  assert.equal(finance(d).totals.income, null);
  const x = finance(d, "Earned");
  assert.equal(x.totals.income, 7000);
  assert.equal(x.totals.cost, 4525);
  assert.equal(x.expenseRecords, 0);
  assert.equal(x.totals.ad, 4525);
  assert.equal(x.totals.surplus, 7000 - 4525);
  assert.equal(x.totals.mrr, null);
  assert.equal(x.coverage.exception.count, 1);
});
test("Conflicting documented rates isolate only that pair and date", () => {
  const d = sample();
  const base = finance({ ...d, orders: [] });
  for (const amount of ["3.65", "3.67"]) {
    d.source.entries.push({ id: amount, revision: 1, body: { ...d.source.entries[0].body,
      kind: "FX rate", amount, currency: "USD" } });
  }
  const x = finance(d);
  assert.equal(x.coverage.income.omitted, 1);
  assert.equal(x.coverage.income.originals.USD, 9950);
  assert.equal(x.totals.income, base.totals.income);
});
test("A confirmed SWP fee bills its service month once and a later settlement changes only cash", () => {
  const { source } = sample();
  const template = source.entries[0].body;
  source.sales = [source.sales[0],source.sales[2]];
  const agreement = { ...template, reference:"swp:example", supplier:f.swp, category:f.swp, kind:"SWP agreement",
    currency:"USD", amount:"75", status:"Estimate", interval:"Once", renewal:"", paid:"" };
  const fee = { ...agreement, kind:"Offline income", reference:"Dec fee", status:"Pending", agreement:"swp-id",
    start:"2026-12-01",end:"2026-12-31",date:"2026-12-28",channel:"Manual" };
  source.entries = [{id:"swp-id",revision:1,body:agreement}];
  const report = (view,from="2026-12-01",to="2026-12-28") => f.calculate(source,[],from,to,"AED",view);
  const base = report("Billings");
  assert.equal(base.totals.income,67000);
  assert.equal(base.totals.mrr,34544);
  assert.equal(base.swpDue,null);
  source.entries.push({id:"fee",revision:1,body:fee});
  const due = report("Billings");
  assert.equal(due.totals.income,94544);
  assert.equal(due.totals.mrr,34544);
  assert.equal(due.swpDue,27544);
  assert.equal(report("Earned").lines.find(l=>l.key==="fee").amount,24878);
  assert.equal(report("Cash").totals.settlement,null);
  source.asOf="2027-01-06T02:00:00Z";
  source.entries.unshift({id:"fee",revision:2,body:{...fee,status:"Paid",paid:"2027-01-05",date:"2027-01-05"}});
  const historical=report("Billings","2026-12-01","2026-12-31");
  assert.equal(historical.totals.income,due.totals.income);
  assert.equal(historical.swpDue,null);
  assert.equal(report("Billings","2027-01-01","2027-01-06").totals.income,null);
  assert.equal(report("Cash","2027-01-01","2027-01-06").totals.settlement,27544);
});
test("Monthly income requires current monthly service and excludes yearly memberships, consultations and transformations", () => {
  const {source}=sample();
  const [app,,annual]=source.sales;
  source.sales=[app,annual,{...app,key:"vip",product:"vip"}];
  const body={...source.entries[0].body,kind:"Offline income",channel:"Manual",start:"2026-12-01",end:"2026-12-31"};
  source.entries=["Other income","Consultations","Six-week transformation","Annual app"].map(category=>({
    id:category, revision:1, body:{...body,category,reference:category}
  }));
  const report=()=>finance({source,orders:[]});
  assert.equal(report().totals.mrr,22050);
  assert.equal(report().totals.income,106200);
  source.entries[0].body.end="2026-12-21";
  assert.equal(report().totals.mrr,14000);
  source.sales[1].plan="annual";
  source.sales[2].plan="annual";
  assert.equal(report().totals.mrr,7000);
});
test("AED supplier commitments use confirmed allocations without settling a failed collection", () => {
  const {source}=sample();
  const base=source.entries[0].body;
  const sub={...base,share:100,supplier:"Example AI",amount:"440.00"};
  const cost={...base,share:100,supplier:"Social",amount:"10.84",currency:"USD",contracted:true,status:"Estimate",paid:""};
  source.entries=[sub,cost,{...cost,kind:"Collection failure",share:undefined,reference:"failed",interval:"Once",renewal:""}]
    .map((body,i)=>({id:String(i),body,revision:1}));
  source.ads=[];
  source.sales=[];
  const report=fixtures.expenses.business(source,"2026-12-01","2026-12-28","AED");
  assert.equal(report.committed,47981);
  assert.equal(report.annual,575772);
  assert.equal(report.periodCost,44000);
  assert.equal(report.paid,44000);
});
test("Four USD service fees convert once and equal their evidence through settlement revisions", () => {
  const { source } = sample();
  source.sales = [];
  source.entries = Array.from({length:4},(_,i)=>({id:"fee"+i,revision:1,body:{
    ...source.entries[0].body,kind:"Offline income",supplier:f.swp,category:f.swp,agreement:"deal"+i,
    amount:"75",currency:"USD",status:"Pending",paid:"",interval:"Once",renewal:"",
    start:"2026-12-01",end:"2026-12-31",date:"2026-12-28",channel:"Manual",reference:"Fee-"+i
  }}));
  const x=finance({source,orders:[]});
  assert.equal(x.totals.income,110175);
  assert.equal(x.swpDue,x.totals.income);
  assert.equal(x.totals.mrr,null);
  assert.equal(x.coverage.income.originals.USD,30000);
  assert.equal(finance({source,orders:[]},"Cash").totals.settlement,null);
  assert.equal(finance({source,orders:[]},"Earned").totals.income,99513);
  const last=source.entries.at(-1);
  source.entries.unshift({...last,revision:2,body:{...last.body,status:"Paid",paid:"2026-12-28"}});
  const next=finance({source,orders:[]});
  assert.equal(next.totals.income,x.totals.income);
  assert.equal(next.swpDue,82631);
  assert.equal(next.coverage.income.count,4);
});

// Execute the route with an in-memory, revision-checked register. No live credentials.
function transferFixture() {
  const source = {
    asOf: "2027-01-01T09:00:00Z", ads: [],
    sales: [{ key: "vip", channel: "stripe", product: "vip", kind: "discounted", plan: "monthly",
      currency: "USD", amount: "149.25", purchased: "2027-01-01T08:45:16Z", refund: false }],
    entries: Array.from({length: 4}, (_, i) => ({
      id: "11111111-1111-4111-8111-11111111111" + i, revision: 1, recorded: "2026-12-28T10:02:52Z",
      body: { kind: "SWP agreement", category: f.swp, supplier: f.swp, date: "2026-12-28",
        status: "Estimate", amount: "75.00", currency: "USD", interval: "Once" },
    })),
  };
  const saved = [], opts = { denied: false, interrupt: false };
  const db = {
    rpc(op, args) {
      if (op === "admin_finance_snapshot_v1") {
        const result = { data: structuredClone(source) };
        return { ...result, abortSignal: () => result };
      }
      if (op === "elite_band_v1") return { abortSignal: () => ({ data: [] }) };
      assert.equal(op, "admin_finance_record_v1");
      assert.equal(args.actor_id, "admin");
      if (opts.interrupt && saved.length === 2) return { error: { code: "timeout" } };
      const prior = f.latest(source.entries).find(r => r.id === args.entry_id);
      if ((prior?.revision || 0) !== args.expected) return { error: { code: "23505" } };
      const row = { id: args.entry_id, revision: args.expected + 1, body: args.entry, recorded: source.asOf };
      saved.push(row);
      source.entries.push(row);
      return { data: row.revision };
    },
    from() { return { select: () => ({ order() { return this; }, limit: () => ({ data: [] }) }) }; },
  };
  const imports = {
    "@/lib/admin/finance": f, "@/lib/admin/dates": { ...dates, day: v => dates.day(v ?? source.asOf) },
    "@/lib/admin/exchange": fixtures.exchange, "@/lib/admin/expenses": fixtures.expenses,
    "@/lib/admin/server": {
      adminDb: () => opts.denied ? { denied: new Response(null, { status: 403 }) } : { db, actor: "admin" },
      intake: () => Promise.resolve([]), answer: (data, status = 200) => Response.json(data, { status }),
    },
  };
  const file = new URL("../../src/app/api/admin/finance/route.ts", import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const api = {}, require = createRequire(import.meta.url);
  new Function("exports", "require", outputText)(api, id => imports[id] || require(id));
  const url = "https://example.test/api/admin/finance";
  const post = body => api.POST(new Request(url, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const get = async () => (await api.GET(new Request(url +
    "?swp=1&target=AED&view=Billings&from=2027-01-01&to=2027-01-01"))).json();
  return { post, get, source, saved, opts };
}

const transfer = { confirmSwp: "2027-01-01", paid: "2027-01-01" };
test("January includes verified VIP plus SWP once before and after concurrent bank confirmations", async () => {
  const h = transferFixture();
  const expected = await h.get();
  assert.equal(expected.totals.income, 164987);
  assert.equal(expected.swpPeriod.pending, 110175);
  assert.equal(expected.swpPeriod.paid, null);
  assert.equal(expected.totals.mrr, 110175);
  assert.equal(h.saved.length, 0);
  const replies = await Promise.all([h.post(transfer), h.post(transfer)]);
  assert.ok(replies.some(r => r.ok));
  assert.equal((await h.post(transfer)).status, 200);
  assert.equal(h.saved.length, 4);
  assert.equal(new Set(h.saved.map(r => r.body.agreement)).size, 4);
  const result = await h.get();
  assert.equal(result.swpPeriod.paid, 110175);
  assert.equal(result.swpDue, null);
  assert.equal(result.swpPeriod.pending, null);
  assert.equal(result.totals.income, 164987);
  assert.equal(result.totals.mrr, 110175);
  assert.equal(result.coverage.income.originals.USD, 44925);
});

test("bank confirmation rejects unauthorised, altered and future requests and cannot duplicate a fee", async () => {
  const h = transferFixture();
  h.opts.denied = true;
  assert.equal((await h.post(transfer)).status, 403);
  h.opts.denied = false;
  for (const change of [{amount:"800"}, {paid:"2027-02-03"}, {confirmSwp:"2027-02-01"},
    {confirmSwp:"2027-01-05"}, {confirmSwp:"2026-12-01"}]) {
    assert.equal((await h.post({...transfer, ...change})).status, 400);
  }
  assert.equal(h.saved.length, 0);
  h.opts.interrupt = true;
  assert.equal((await h.post(transfer)).status, 503);
  assert.equal((await h.get()).totals.income, 164987);
  assert.equal(h.saved.length, 2);
  h.opts.interrupt = false;
  assert.equal((await h.post(transfer)).status, 200);
  const other = { ...h.saved[0].body, reference: "second receipt" };
  assert.equal((await h.post({id:h.saved[0].id,revision:0,body:other})).status, 409);
  assert.equal(h.saved.length, 4);
});

test("Paid VIP roster includes legacy access, excludes free tiers and does not grant coaching", () => {
  const d = sample();
  d.data.people[16].designated = true; // An unpaid VIP tier with coaching.
  const roster = () => members(d, { card: m.vipCard });
  assert.deepEqual(roster().rows.map(r => [r.id, r.vip.designated]), [["member1", false], ["member14", true]]);
  assert.equal(roster().rows[1].vip.periods[0].plan, "monthly");
  assert.ok(roster().rows[1].tags.includes("Stripe"));
  assert.ok(!roster().rows[1].tags.includes("No current payment"));
  assert.equal(members(d, { card: 2 }).rows.some(r => r.vip), false);
  const before = structuredClone(d);
  const live = d.data.terms[14];
  d.data.terms.push({ ...live }, { ...live, product: "app", key: "second-plan", provider: "apple" });
  assert.deepEqual(roster().counts, members(before).counts);
  assert.equal(roster().matched, 2);
  assert.deepEqual(d.data.people, before.data.people);
  d.data.people[14].access = false;
  assert.equal(roster().total, 1);
  assert.equal(members(d, { card: 2, tag: "Payment without access" }).matched, 1);
  d.data.commercialUnavailable = true;
  assert.equal(roster().counts[m.vipCard], null);
  assert.ok(roster().unavailable);
});

test("Future VIP purchase, retries, cancellation, expiry and refund use verified periods and invoice IDs", () => {
  const d = sample();
  const { data, source } = d;
  const term = { ...data.terms[14], id: "new", key: "subscription", kind: "discounted",
    start: "2029-05-05T10:00:00Z", end: "2029-06-05T10:00:00Z", amount: "123.45", currency: "USD" };
  data.asOf = source.asOf = term.start;
  data.people.push({ ...data.people[14], id: "new" });
  data.terms = [];
  const totals = () => {
    const c = members(d).counts;
    return [c[2], c[3], c[4], c[m.vipCard]];
  };
  assert.deepEqual(totals(), [0, 0, 0, 0]);
  data.terms = [term];
  assert.deepEqual(totals(), [1, 1, 0, 1]);
  const charge = { ...term, key: "invoice-A", purchased: term.start, current: true, channel: "stripe" };
  source.entries = [];
  source.ads = [];
  source.sales = [charge, { ...charge }];
  const order = { ...d.orders[0], offer: "vip", paid: term.start, cents: 12345 };
  const bill = () => f.calculate(source, [order], "2029-05-01", "2029-05-05", "USD", "Billings");
  assert.equal(bill().totals.income, 12345);
  assert.equal(bill().totals.mrr, 12345);
  term.renew = charge.renew = false;
  assert.equal(bill().coverage.mrr.count, 0);
  assert.deepEqual(totals(), [1, 1, 0, 1]); // Already paid through the exclusive end.
  data.asOf = term.end;
  assert.deepEqual(totals(), [0, 0, 0, 0]);
  data.asOf = term.start;
  for (const invalid of [{ refund: true }, { status: "free" }, { active: false }, { paying: false },
    { verified: false }, { kind: "introductory_trial" }, { kind: "free_voucher" }, { start: term.end }]) {
    data.terms = [{ ...term, ...invalid }];
    assert.deepEqual(totals(), [0, 0, 0, 0]);
  }
  charge.renew = true;
  charge.refund = true;
  assert.equal(bill().coverage.mrr.count, 0);
  assert.ok(bill().missing.some(w => w.includes("Refund flagged")));
});

test("Future transformation is a single purchase before activation, never recurring income", () => {
  const d = sample();
  const { data, source } = d;
  source.sales = []; source.entries = []; source.ads = [];
  const order = { ...d.orders[0], id: "future", receipt: "payment-A", uid: null, guest: true,
    fulfilled: null, cents: 8888, paid: "2029-05-02T02:00:00Z", registered: "2029-05-02T01:58:00Z",
    start: "2029-05-04T20:00:00Z", end: "2029-06-15T20:00:00Z" };
  d.orders = [order, order];
  const person = data.people[19];
  data.asOf = source.asOf = order.paid;
  const report = () => members(d, { card: 5, scope: "orders" });
  const bill = () => f.calculate(source, d.orders, "2029-05-01", "2029-05-02", "USD", "Billings");
  assert.equal(report().counts[5], 0);
  assert.deepEqual(report().sixWeek, { registrations: 1, paidOrders: 1 });
  assert.equal(report().matched, 1);
  assert.equal(bill().totals.income, 8888);
  assert.equal(bill().coverage.mrr.count, 0);
  data.asOf = order.start;
  order.uid = person.id;
  assert.equal(report().counts[5], 0);
  assert.ok(report().rows[0].tags.includes("Pending fulfilment"));
  Object.assign(person, { order: order.id, start: order.start, end: order.end });
  assert.equal(report().counts[5], 1);
  assert.equal(report().rows[0].tags.includes("Pending fulfilment"), false);
  data.asOf = order.end;
  assert.equal(report().counts[5], 0);
  assert.equal(report().sixWeek.paidOrders, 1);
  data.asOf = order.start;
  person.revoked = data.asOf;
  assert.equal(report().counts[5], 0);
  person.revoked = null;
  for (const state of ["cancelled", "refunded"]) {
    order.state = state;
    assert.equal(report().counts[5], 0);
    assert.equal(report().sixWeek.paidOrders, 0);
  }
  assert.ok(bill().missing.some(w => w.includes("Refund flagged")));
  order.state = "open"; order.verified = false;
  assert.equal(bill().coverage.income.count, 0);
  assert.equal(report().counts[5], 0);
});

test("Cancelled VIP membership needs confirmed expiry, and a later paid return clears the loss", () => {
  const d = sample();
  const { data } = d;
  const term = { ...data.terms[14], renew: false, end: "2026-12-20T10:00:00Z" };
  data.terms = [term];
  data.payments = [{ ...term, at: term.start }];
  data.history = [{ ...term, at: "2026-12-16T10:00:00Z", type: "cancellation" }];
  assert.equal(members(d).counts[6], 0);
  data.history.push({ ...term, at: term.end, type: "expiration" });
  assert.equal(members(d).counts[6], 1);
  assert.equal(members(d).counts[m.vipCard], 0);
  data.terms.push({ ...term, key: "return", start: term.end, end: "2027-01-20T10:00:00Z" });
  assert.equal(members(d).counts[6], 0);
  assert.equal(members(d).counts[m.vipCard], 1);
});

test("Six-week guest activation uses only the matching app order and retains the exclusive expiry", () => {
  const d = sample();
  d.data.people[19].order = null;
  const {start, end} = d.orders[0];
  Object.assign(d.orders[0], {guest:true, uid:null, start:null, end:null, fulfilled:null});
  assert.equal(members(d).counts[5], 0);
  assert.equal(members(d, {card:5, scope:"orders",tag:"Activation expired"}).matched, 1);
  d.data.asOf = d.orders[0].paid;
  assert.equal(members(d, {card:5, scope:"orders",tag:"Awaiting activation"}).matched, 1);
  Object.assign(d.data.people[19], {access:true, order:d.orders[0].id, start, end});
  assert.equal(members(d).counts[5], 1);
  d.data.asOf = end;
  assert.equal(members(d).counts[5], 0);
});
