const ts = require("typescript"), fs = require("node:fs"), path = require("node:path");
function load(file) {
  const target = path.resolve(__dirname, "../../src/lib", file);
  const src = fs.readFileSync(target + ".ts", "utf8");
  const result = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", result.outputText)(
    exports,
    (name) => load(path.resolve(path.dirname(target), name)),
  );
  return exports;
}
const m = load("admin/membership"), f = load("admin/finance"), dates = load("admin/dates");
function fixtures() {
  const asOf = "2026-12-28T07:00:00Z";
  const people = Array.from({ length: 48 }, (_, i) => ({
    id: "member" + i,
    access: i < 22,
    eligible: i < 46,
    registered: "2026-12-" + String(28 - i % 25).padStart(2, "0") + "T03:00:00Z",
    profile: {
      full_name: [
        "Alex Morgan",
        "Sam Riley",
        "Taylor Wells",
        "Max Chen",
        "Kai Martin",
        "Nora García",
        "Robin Park",
        "Ali Davies",
      ][i] || "Demo member " + i,
      email: "sample" + i + "@example.test",
      onboarding_completed: i % 5 !== 0,
      has_workout_logs: i % 2 === 0,
      has_mobility_flow: i % 3 === 0,
      has_nutrition_logs: i % 4 === 0,
      has_core_stability_flow: i % 7 === 0,
      activation_status:
        ["activated", "missing_meal_plan", "onboarding_incomplete", "missing_workout_profile"][i % 4],
      lifecycle_status: i < 22 ? "active" : "inactive",
      engagement_status: ["active_today", "inactive_7_plus", "inactive_30_plus"][i % 3],
      created_date: "2026-12-22T03:25:00Z",
      workout_compliance_7d: 68,
      nutrition_compliance_7d: 90,
      latest_readiness_score: 82,
    },
    tier: i === 16 ? "vip" : i === 17 ? "complimentary" : "member",
    partner: i === 18 ? "partner" : null,
    lifting: i === 19,
    status: i < 22 ? "active" : "inactive",
  }));
  const terms = Array.from({ length: 18 }, (_, i) => ({
    id: "member" + (i === 17 ? 0 : i === 16 ? 29 : i === 15 ? 23 : i),
    key: "term" + i,
    product: i === 14 ? "vip" : "app",
    provider: ["apple", "google", "stripe"][i % 3],
    verified: true,
    kind: i === 1 ? "discounted" : "full_price",
    status: "paid",
    paying: true,
    active: true,
    refund: false,
    plan: i % 3 === 2 ? "annual" : "monthly",
    sku: i % 3 === 2 ? "annual-app" : "monthly-app",
    renew: i === 1 ? false : true,
    start: "2026-12-01T00:00:00Z",
    end: i === 15 || i === 16
      ? "2026-12-14T00:00:00Z"
      : i % 3 === 2
      ? "2027-12-01T00:00:00Z"
      : "2027-01-01T00:00:00Z",
    currency: "AED",
    amount: i % 3 === 2 ? "600" : "70",
  }));
  const history = terms.slice(15, 17).flatMap(
    (t) => [{ ...t, type: "expiration", at: t.end }, {
      ...t,
      type: "cancellation",
      at: "2026-12-08T00:00:00Z",
    }],
  );
  const payments = terms.map((
    { id, key, plan, provider, product, kind, currency, amount, refund, start },
  ) => ({ id, key, plan, provider, product, kind, currency, amount, refund, at: start }));
  const orders = [{
    id: "booking",
    offer: "challenge",
    uid: "member19",
    verified: true,
    state: "paid",
    start: "2026-12-01T00:00:00Z",
    end: "2027-01-12T00:00:00Z",
    paid: "2026-12-01T00:00:00Z",
    registered: "2026-11-20T00:00:00Z",
    cents: 9950,
    fulfilled: "2026-12-03T00:00:00Z",
    receipt: "charge",
  }];
  const sales = terms.map((t) => ({
    ...t,
    purchased: t.start,
    channel: t.provider,
    current: true,
    basis: "Synthetic charge",
  }));
  const ads = [{
    date: "2026-12-10",
    zone: "Asia/Dubai",
    key: "meta",
    amount: "45.25",
    currency: "AED",
    campaign: "Sample campaign",
    retrieved: asOf,
  }];
  const body = {
    supplier: "Demo hosting",
    category: "Hosting",
    reference: "INV-01",
    kind: "Expense",
    amount: "80.50",
    date: "2026-12-01",
    paid: "2026-12-01",
    currency: "AED",
    status: "Paid",
    interval: "Monthly",
    renewal: "2027-01-01",
    notes: "",
    target: "AED",
    start: "",
    end: "",
    channel: "Bank",
  };
  const entries = [{ id: "inv", revision: 1, recorded: asOf, body }];
  return { data: { people, terms, history, payments, asOf }, orders, source: { asOf, sales, ads, entries } };
}
module.exports = { m, f, dates, fixtures, expenses: load('admin/expenses'), exchange: load('admin/exchange') };
