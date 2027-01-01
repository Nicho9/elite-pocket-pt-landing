import test from "node:test";
import assert from "node:assert/strict";
import data from "./data.cjs";
const { expenses: { business, occurrence, schedule, suppliers }, f, fixtures } = data;
const report = (s) => business(s, "2026-12-01", "2026-12-28", "AED");
const costs = (s, view = "Billings") => f.calculate(s, [], "2026-12-01", "2026-12-28", "AED", view).totals;
test("Standard register includes Kling without fabricating a charge", () => {
  assert.ok(suppliers.includes("Kling AI"));
  const s = { ...fixtures().source, entries: [], ads: [] };
  assert.deepEqual([report(s).monthly, report(s).annual, report(s).actual], [null, null, null]);
});
test("Anchored renewals recover after February, including leap years", () => {
  assert.equal(occurrence("2026-01-31", false, 1), "2026-02-28");
  assert.equal(occurrence("2026-01-31", false, 2), "2026-03-31");
  assert.equal(occurrence("2024-02-29", true, 4), "2028-02-29");
});
test("One estimate forecasts monthly costs without fake actual payments", () => {
  const { source: s } = fixtures();
  s.entries[0].body.status = "Estimate";
  const b = report(s);
  assert.equal(b.monthly, 8050);
  assert.equal(b.annual, 96600);
  assert.equal(b.plans[0].next, "2027-01-01");
  assert.equal(b.plans[0].cycles.length, 12);
  assert.equal(b.actual, 4525);
  assert.equal(costs(s, "Cash").settlement, null);
});
test("Changed annual price, currency, discount and billing day preserve paid charges", () => {
  const { source: s } = fixtures();
  const b = s.entries[0].body;
  b.changes = [{
    effective: "2026-12-20",
    renewal: "2027-01-31",
    amount: "119",
    currency: "USD",
    interval: "Annual",
    discount: "1",
    evidence: "Contract",
  }];
  const x = report(s);
  assert.equal(x.plans[0].next, "2027-01-31");
  assert.equal(x.monthly, 3642);
  assert.equal(x.annual, 43703);
  assert.equal(x.plans[0].native, 992);
  assert.equal(x.actual, 8050 + 4525);
  assert.equal(schedule(b, "2026-12-18", "2027-02-01").term.amount, "80.50");
});
test("Effective cancellation preserves service, charges and previous revisions", () => {
  const { source: s } = fixtures(), r = s.entries[0];
  s.entries.push({
    ...r,
    revision: 2,
    body: { ...r.body, start: "2026-12-01", end: "2026-12-31", cancelled: "2026-12-20" },
  });
  const x = report(s);
  assert.equal(x.monthly, null);
  assert.equal(x.plans[0].state, "Cancelled");
  assert.equal(x.plans[0].cycles.length, 0);
  assert.equal(costs(s, "Earned").cost, 7271 + 4525);
  assert.equal(costs(s, "Cash").settlement, -8050);
  assert.equal(s.entries[0].body.cancelled, undefined);
});
test("Invoice supersedes expected cycle and discrepancy survives payment correction", () => {
  const { source: s } = fixtures(), r = s.entries[0];
  Object.assign(r.body, { date: "2026-11-01", paid: "2026-11-01", renewal: "2026-12-01" });
  const b = {
    ...r.body,
    amount: "89",
    interval: "Once",
    subscription: r.id,
    cycle: "2026-12-01",
    date: "2026-12-01",
    status: "Pending",
    paid: "",
    renewal: "",
    reference: "INV2",
  };
  s.entries.push({ id: "second", revision: 1, body: b });
  const plan = report(s).plans[0];
  assert.equal(plan.due, 0);
  assert.equal(plan.cycles[0].different, true);
  assert.equal(plan.cycles[0].invoice, "second");
  assert.equal(costs(s, "Cash").settlement, null);
  s.entries.push({ id: "second", revision: 2, body: { ...b, status: "Paid", paid: "2026-12-02" } });
  assert.equal(costs(s).cost, 8900 + 4525);
  assert.equal(costs(s, "Cash").settlement, -8900);
  assert.equal(report(s).variable, null);
});
test("Meta incurred, invoiced and settled amounts reconcile without adding grains", () => {
  const { source: s } = fixtures();
  s.ads.push({ ...s.ads[0] });
  Object.assign(s.entries[0].body, {
    supplier: "Meta",
    category: "Advertising",
    start: "2026-12-01",
    end: "2026-12-15",
  });
  assert.equal(costs(s).cost, 4525);
  assert.equal(costs(s, "Earned").cost, 4525);
  assert.equal(costs(s, "Cash").settlement, -8050);
  assert.equal(report(s).statements[0].delta, 3525);
  assert.deepEqual(report(s).windows.map((w) => w.value), [null, null, 4525, 4525, 4525, 4525, null]);
  Object.assign(s.entries[0].body, { supplier: "Other platform", otherAds: true });
  assert.equal(costs(s).cost, 8050 + 4525);
});
test("One-off credits use receipt FX only for the actual settlement", () => {
  const { source: s } = fixtures();
  Object.assign(s.entries[0].body, {
    supplier: "Codex",
    currency: "USD",
    amount: "20",
    interval: "Once",
    usage: true,
    settledAED: "76.39",
  });
  assert.equal(report(s).variable, 7345);
  assert.equal(costs(s, "Cash").settlement, -7639);
  assert.equal(report(s).monthly, null);
});
test("History outside the current month remains discoverable without claiming zero spend", () => {
  const { source: s } = fixtures();
  s.ads[0].date = "2026-03-10";
  const x = business(s, "2026-03-08", "2026-03-14", "AED");
  assert.deepEqual(x.windows.map((w) => w.value), [null, null, null, 4525, 4525, 4525, null]);
  assert.equal(costs(s).cost, 8050);
  assert.equal(costs(s).ad, null);
});

test("Credit funding affects payment and purchase reports only, never earned consumption twice", () => {
  const { source: s } = fixtures();
  Object.assign(s.entries[0].body, { interval: "Once", usage: true, prepaid: true });
  assert.equal(costs(s, "Billings").cost, 12575);
  assert.equal(costs(s, "Cash").settlement, -8050);
  assert.equal(costs(s, "Earned").cost, 4525);
});

function contracts() {
  const s = fixtures().source;
  s.sales = [];
  s.ads = [];
  const base = s.entries[0].body;
  s.entries = Array.from({ length: 4 }, (_, i) => ({
    id: "deal" + i,
    revision: 1,
    body: {
      ...base,
      kind: "SWP agreement",
      date: "2026-12-28",
      amount: "75.00",
      status: "Estimate",
      currency: "USD",
      supplier: f.swp,
      category: f.swp,
      interval: "Once",
      reference: "swp:" + i,
      paid: "",
      renewal: "",
    },
  }));
  return s;
}
test("SWP converts the full contractual sum before rounding and generates no cash or sales", () => {
  const s = contracts(), r = f.calculate(s, [], "2026-12-01", "2026-12-28", "AED", "Earned");
  assert.equal(r.recurring.count, 4);
  assert.equal(r.recurring.clients[0].value, 27544);
  assert.equal(r.totals.mrr, 110175);
  assert.equal(r.recurring.annual, 1322100);
  assert.equal(r.totals.income, null);
  assert.equal(r.confirmed, null);
  assert.equal(r.uncertain, 0);
  assert.equal(costs(s, "Cash").settlement, null);
  assert.equal(costs(s).income, null);
  assert.equal(f.calculate(s, [], "2026-12-01", "2026-12-28", "USD", "Earned").totals.mrr, 30000);
});
test("Only distinct subscriptions add to SWP and historical payment remains after termination", () => {
  const s = contracts(), other = fixtures().source;
  const before = costs(other).mrr;
  s.sales = other.sales;
  assert.equal(costs(s).mrr, before + 110175);
  s.entries[0].body.cancelled = "2026-12-28";
  s.entries.push({
    id: "payment",
    revision: 1,
    body: {
      ...s.entries[0].body,
      cancelled: "",
      kind: "Offline income",
      agreement: "deal0",
      status: "Paid",
      paid: "2026-12-28",
      channel: "Manual",
      reference: "actual",
    },
  });
  assert.equal(costs(s).mrr, before + 82631);
  assert.equal(costs(s, "Cash").settlement, 27544);
  assert.equal(costs(s, "Earned").income, costs(other, "Earned").income);
  Object.assign(s.entries.at(-1).body, { start: "2026-12-01", end: "2026-12-28" });
  assert.equal(costs(s, "Earned").income, costs(other, "Earned").income + 27544);
});
test("SWP rate changes are prospective, earlier invoices do not become forecasts", () => {
  const s = contracts();
  s.entries[0].body.changes = [{
    effective: "2027-01-01",
    amount: "85",
    currency: "USD",
    interval: "Monthly",
  }];
  assert.equal(costs(s).mrr, 110175);
  assert.equal(f.partnership(s.entries, "2027-01-01", "USD").monthly, 31000);
});
test("Kling inactive gap and reactivation preserve past payments without gap cycles", () => {
  const s = fixtures().source, b = s.entries[0].body;
  Object.assign(b, { supplier: "Kling AI", intermittent: true, cancelled: "2026-12-15" });
  assert.equal(report(s).committed, null);
  assert.equal(costs(s, "Cash").settlement, -8050);
  Object.assign(b, {
    cancelled: "",
    pauses: [{ stop: "2026-12-15", resume: "2027-02-03" }],
    changes: [{
      effective: "2027-02-03",
      amount: "100",
      plan: "New",
      currency: "USD",
      interval: "Monthly",
      share: 50,
    }],
  });
  assert.equal(report(s).monthly, null);
  s.asOf = "2027-02-04T00:01:00Z";
  const x = report(s);
  assert.equal(x.plans[0].cycles[0].date, "2027-02-03");
  assert.equal(x.committed, 18363);
  assert.equal(x.plans[0].term.plan, "New");
});
test("Projected, contracted, failed and paid expenses are independent", () => {
  const s = fixtures().source;
  s.ads = [];
  const b = s.entries[0].body;
  b.status = "Estimate";
  b.paid = "";
  s.entries.push({
    id: "fail",
    revision: 1,
    body: { ...b, kind: "Collection failure", amount: "10.84", currency: "USD" },
  });
  assert.equal(report(s).monthly, 8050);
  assert.equal(report(s).committed, null);
  assert.equal(costs(s, "Cash").settlement, null);
  assert.equal(costs(s).cost, null);
  b.contracted = true;
  assert.equal(report(s).committed, 8050);
});
test("A shared supplier invoice and refund reduce costs only by the allocated share", () => {
  const s = fixtures().source;
  s.ads = [];
  const b = s.entries[0].body;
  b.share = 50;
  s.entries.push({ id: "credit", revision: 1, body: { ...b, kind: "Supplier credit", amount: "20" } });
  assert.equal(report(s).committed, 4025);
  assert.equal(costs(s, "Cash").settlement, -3025);
  assert.equal(costs(s).cost, 3025);
});

test("Dubai month openings freeze SWP count and rates even after backdated edits", () => {
  const s = contracts();
  const recorded = "2026-12-28T09:00:00Z";
  s.entries = s.entries.map(r => ({ ...r, recorded }));
  const [first, second, third] = s.entries;
  first.body.changes = [{ effective: "2027-02-01", amount: "85.00" }];
  second.body.cancelled = "2027-02-01";
  const before = "2026-12-31T19:59:59Z";
  assert.deepEqual(f.swpMonths(s.entries, before), []);
  assert.equal(f.swpMonths(s.entries, "2026-12-31T20:00:00Z")[0].expected, 30000);
  s.entries.push(
    { ...third, recorded: "2027-01-01T00:05:00Z", revision: 2, body: { ...third.body, amount: "80" } },
    { ...third, id: "late", recorded: "2027-01-16T00:00:00Z", body: { ...third.body, date: "2027-01-01", amount: "60" } },
  );
  s.asOf = "2027-01-31T20:00:00Z";
  const months = f.swpMonths(s.entries, s.asOf);
  assert.deepEqual(months.map(m => [m.start, m.fees.length, m.expected, m.received]), [
    ["2027-01-01", 4, 30000, 0], ["2027-02-01", 4, 30000, 0],
  ]);
  assert.deepEqual(months[1].fees.map(r => r.body.amount).sort(), ["60", "75.00", "80", "85.00"]);
  assert.equal(months[1].fees[0].body.end, "2027-02-28");
  const bill = (from, to) => f.calculate(s, [], from, to, "USD", "Billings").totals.income;
  assert.equal(bill("2026-12-01", "2026-12-31"), null);
  assert.equal(bill("2027-01-01", "2027-01-31"), 30000);
  assert.equal(bill("2027-01-02", "2027-01-31"), null);
  assert.equal(bill("2027-01-01", "2027-02-01"), 60000);
});

test("an existing SWP fee replaces the expected fee, and bank settlement stays in the receipt month", () => {
  const s = contracts();
  s.asOf = "2027-02-12T00:00:00Z";
  s.entries.forEach(r => { r.recorded = "2026-12-28T12:00:00Z"; });
  const fee = f.swpMonths(s.entries, s.asOf)[0].fees[0];
  const pending = { ...fee, id: "existing", revision: 1, body: { ...fee.body, reference: "Fee" } };
  s.entries.push(pending);
  const jan = view => f.calculate(s, [], "2027-01-01", "2027-01-31", "AED", view);
  assert.equal(jan("Billings").coverage.income.count, 4);
  assert.equal(jan("Billings").swpDue, 110175);
  assert.equal(jan("Earned").totals.income, 110175);
  assert.equal(jan("Cash").totals.settlement, null);
  s.entries.push({ ...pending, revision: 2, body: { ...pending.body, status: "Paid", paid: "2027-02-03" } });
  assert.equal(jan("Billings").totals.income, 110175);
  assert.equal(jan("Cash").totals.settlement, null);
  const months = f.swpMonths(s.entries, s.asOf);
  assert.deepEqual(months.map(m => [m.expected, m.received]), [[22500, 7500], [30000, 0]]);
  assert.equal(f.calculate(s, [], "2027-02-01", "2027-02-12", "USD", "Cash").totals.settlement, 7500);
});
