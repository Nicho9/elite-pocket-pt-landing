import { day, shift } from "./dates";
import type { Order } from "./membership";

export const kinds = [
  "Expense",
  "Offline income",
  "Refund",
  "Chargeback",
  "Fee",
  "Commission",
  "Tax withheld",
  "Payout",
  "FX rate",
] as const;
export const categories = [
  "Supabase",
  "Vercel",
  "Resend",
  "OpenAI API",
  "ChatGPT / OpenAI subscriptions",
  "Zernio",
  "Apple Developer",
  "Google Play developer",
  "Domain registration",
  "Hosting",
  "Other software",
  "Advertising",
  "App store commissions",
  "Payment processing",
  "Professional services",
  "Equipment",
  "Other expenses",
];
export const products = [
  "Monthly app",
  "Annual app",
  "VIP Coaching",
  "Six-week transformation",
  "Consultations",
  "Other income",
];
export type Entry = {
  kind: typeof kinds[number];
  amount: string;
  supplier: string;
  category: string;
  currency: string;
  reference: string;
  date: string;
  start: string;
  end: string;
  renewal: string;
  interval: "Once" | "Monthly" | "Annual";
  status: "Paid" | "Pending" | "Estimate" | "Void";
  notes: string;
  paid: string;
  target: string;
  channel: string;
  parent?: string;
  netted?: boolean;
};
export type Revision = { id: string; revision: number; body: Entry; recorded: string };
type Sale = {
  key: string;
  channel: string;
  product: string;
  plan: string;
  kind: string;
  refund: boolean;
  currency: string;
  basis: string;
  amount: string;
  purchased: string;
  start: string;
  end: string;
  current: boolean;
  renew: boolean | null;
};
type Ad = {
  key: string;
  amount: string;
  currency: string;
  zone: string;
  date: string;
  retrieved: string;
  campaign: string;
};
export type Source = { asOf: string; entries: Revision[]; sales: Sale[]; ads: Ad[] };
export type Line = {
  key: string;
  category: string;
  channel: string;
  date: string;
  original: string;
  currency: string;
  amount: number | null;
  note: string;
  side: "income" | "cost" | "settlement" | "mrr" | "ad" | "pending" | "exception";
  fx?: string;
  start?: string;
  end?: string;
};
type Side = Line["side"];
export type Totals = {
  income: number | null;
  cost: number | null;
  surplus: number | null;
  settlement: number | null;
  mrr: number | null;
  ad: number | null;
};
export type Finance = {
  asOf: string;
  lines: Line[];
  entries: Revision[];
  totals: Totals;
  prior: Totals;
  missing: string[];
  target: string;
  view: string;
  from: string;
  to: string;
  previous: string;
  until: string;
};

export function digits(currency: string) {
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
}
// Parse decimal text at the original currency exponent. Half-away rounding on nonnegative magnitudes.
export function fixed(value: string, places: number) {
  if (!/^\d{1,14}(\.\d{1,24})?$/.test(value)) throw Error("Invalid value");
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole + fraction.padEnd(places, "0").slice(0, places)) +
    BigInt(Number(fraction[places] || 0) >= 5 ? 1 : 0);
}
const div = (a: bigint, b: bigint) => (a + b / BigInt(2)) / b;
export function portion(amount: bigint, start: number, end: number, lo: number, hi: number) {
  if (![start, end, lo, hi].every(Number.isFinite) || end <= start) throw Error("Invalid period");
  const cumulative = (d: number) =>
    div(amount * BigInt(Math.max(0, Math.min(end, d) - start)), BigInt(end - start));
  return cumulative(hi) - cumulative(lo);
}
export const midnight = (date: string) => Date.parse(date + "T00:00:00+04:00");
// Clamp monthly and annual renewal dates to the end of shorter months.
export function nextRenewal(date: string, interval: Entry["interval"]) {
  const [y, m, d] = date.split("-").map(Number);
  const month = m - 1 + (interval === "Annual" ? 12 : 1);
  const max = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, month, Math.min(d, max))).toISOString().slice(0, 10);
}
export function latest(entries: Revision[]) {
  const revisions = new Map<string, Revision>();
  for (const v of entries) if ((revisions.get(v.id)?.revision || 0) < v.revision) revisions.set(v.id, v);
  return [...revisions.values()];
}
export function money(minor: number | null, currency: string) {
  return minor == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-GB", { style: "currency", currency, currencyDisplay: "code" }).format(
      minor / 100,
    );
}
export function calculate(
  source: Source,
  orders: Order[] | null,
  from: string,
  to: string,
  target: string,
  view: string,
) {
  const lines: Line[] = [], warnings = new Set<string>(), seen = new Set<string>();
  let unresolvedRefund = false;
  const active = latest(source.entries).filter((v) => v.body.status !== "Void");
  const lo = midnight(from), hi = midnight(shift(to, 1)), today = day(source.asOf);
  const inside = (date: string) => date >= from && date <= to;
  const unique = (key: string) => {
    if (seen.has(key)) {
      warnings.add("Duplicate evidence suppressed");
      return false;
    }
    seen.add(key);
    return true;
  };
  function post(line: Omit<Line, "amount">, negative = false, annual = false) {
    if (line.side === "exception") {
      lines.push({ ...line, amount: null });
      return;
    }
    let amount: number | null = null, fx = "";
    try {
      const places = digits(line.currency);
      const rates = active.filter(({ body: b }) =>
        b.kind === "FX rate" && b.status === "Paid" && b.target === target && b.currency === line.currency &&
        b.date === line.date
      );
      let n = fixed(line.original, places);
      if (line.currency !== target) {
        if (rates.length !== 1) throw Error();
        const rate = rates[0].body;
        n = div(n * fixed(rate.amount, 10) * BigInt(100), BigInt(10) ** BigInt(places + 10));
        fx = rate.amount + " · " + rate.reference;
      }
      if (annual) n = div(n, BigInt(12));
      if (view === "Earned" && line.start && line.end && ["cost", "income"].includes(line.side)) {
        n = portion(n, Date.parse(line.start), Date.parse(line.end), lo, hi);
      }
      if (!Number.isSafeInteger(Number(n))) throw Error();
      amount = Number(n) * (negative ? -1 : 1);
    } catch {
      warnings.add("Missing or ambiguous exchange rate, amount or service period. Affected total withheld.");
    }
    lines.push({ ...line, amount, fx });
  }
  function sale(x: Sale) {
    if (!unique(x.key)) return;
    const category = x.product === "vip"
      ? products[2]
      : x.product === "challenge"
      ? products[3]
      : x.product === "app" && ["monthly", "annual"].includes(x.plan)
      ? products[x.plan === "annual" ? 1 : 0]
      : "Unclassified";
    const date = x.purchased ? day(x.purchased) : "";
    if (date && date > today) {
      warnings.add("Future-dated charge quarantined");
      return;
    }
    const mrr = x.current && x.product !== "challenge" && to === today &&
      Date.parse(x.start) <= Date.parse(source.asOf) && Date.parse(x.end) > Date.parse(source.asOf);
    const item = {
      key: x.key,
      category,
      date,
      channel: x.channel,
      currency: x.currency,
      original: x.amount,
      start: x.start,
      end: x.end,
      note: [
        x.basis,
        x.kind,
        x.refund ? "Refund flag · reconcile reversal date" : "",
        x.current ? (x.renew === false ? "Non-renewing" : x.renew ? "Renewing" : "Renewal unknown") : "",
      ].filter(Boolean).join(" · "),
    };
    const overlaps = Date.parse(x.start) < hi && Date.parse(x.end) > lo;
    if (
      !date || category === "Unclassified" || !x.amount || Number(x.amount) <= 0 || x.refund == null ||
      (!["discounted", "full_price"].includes(x.kind) && !(x.product === "challenge" && x.kind === "one-off")) || !x.currency
    ) {
      if (x.kind !== "free_voucher" && x.kind !== "introductory_trial") {
        warnings.add("Unresolved sale evidence excluded");
        post({ ...item, side: "exception" });
      }
      return;
    }
    if (x.refund) {
      if (view !== "Cash" && (inside(date) || (view === "Earned" && overlaps))) {
        unresolvedRefund = true;
        warnings.add("Refund flagged. Gross service and billing lines remain visible. Record the verified reversal once as a dated adjustment. Surplus withheld.");
      }
    }
    if (mrr && !x.refund && x.renew !== false && ["monthly", "annual"].includes(x.plan)) {
      if (x.renew == null) warnings.add("MRR includes active terms with unconfirmed renewal. It is not a guaranteed forecast.");
      post({ ...item, side: "mrr" }, false, x.plan === "annual");
    }
    if (view === "Billings" && inside(date)) post({ ...item, side: "income" });
    if (view === "Earned") {
      if (overlaps) post({ ...item, side: "income" });
      else if (inside(date) && !(Date.parse(x.end) > Date.parse(x.start))) {
        warnings.add("Missing service window");
        post({ ...item, side: "exception" });
      }
    }
  }
  for (const x of source.sales) sale(x);
  if (!orders) warnings.add("Commercial intake unavailable");
  for (const o of orders ?? []) {
    if (!o.verified || !o.paid || !["paid", "refunded", "ended"].includes(o.state)) continue;
    if (!inside(day(o.paid)) && !(view === "Earned" && Date.parse(o.start) < hi && Date.parse(o.end) > lo)) {
      continue;
    }
    if (o.offer === "vip" || !o.receipt) {
      warnings.add(
        "Intake orders without immutable charge IDs are evidence only. Check VIP invoices against the ledger.",
      );
      post({
        key: "Order " + o.id,
        side: "exception",
        category: o.offer,
        original: (o.cents / 100).toFixed(2),
        currency: "USD",
        channel: "stripe",
        date: day(o.paid),
        note: o.state + " · excluded from sales",
      });
      continue;
    }
    sale({
      key: "intake:Production:stripe:" + o.receipt,
      channel: "stripe",
      product: "challenge",
      kind: "one-off",
      plan: "once",
      refund: o.state === "refunded",
      currency: "USD",
      basis: "Verified order",
      amount: (o.cents / 100).toFixed(2),
      purchased: o.paid,
      start: o.start,
      end: o.end,
      current: false,
      renew: null,
    });
  }
  for (const { body: b, id } of active) {
    if (b.kind === "FX rate") continue;
    const income = ["Offline income", "Refund", "Chargeback", "Tax withheld"].includes(b.kind);
    const settlement = b.kind === "Payout";
    const evidence = {
      key: id,
      category: b.category,
      channel: b.channel || b.supplier,
      date: b.date,
      currency: b.currency,
      original: b.amount,
      note: b.kind + " · " + b.supplier + " · " + b.reference + " · " + b.status,
    };
    if (b.status === "Estimate" || settlement && b.status === "Pending") {
      if (inside(b.date)) post({ ...evidence, side: "pending" });
      continue;
    }
    if (view === "Cash") {
      if (b.status === "Paid" && !b.netted && inside(b.paid)) {
        post({ ...evidence, date: b.paid, side: "settlement" }, !settlement && b.kind !== "Offline income");
      }
      continue;
    }
    if (settlement) continue;
    const start = b.start ? new Date(midnight(b.start)).toISOString() : undefined,
      end = b.end ? new Date(midnight(shift(b.end, 1))).toISOString() : undefined;
    if (view === "Earned" && start && end ? Date.parse(start) < hi && Date.parse(end) > lo : inside(b.date)) {
      post(
        { ...evidence, start, end, side: income ? "income" : "cost" },
        income && b.kind !== "Offline income",
      );
    }
  }
  for (const a of source.ads) {
    if (!inside(a.date) || !unique(a.key)) continue;
    if (a.zone !== "Asia/Dubai" || a.amount == null) {
      warnings.add("Non-comparable advertising date or unavailable spend");
      continue;
    }
    post({
      key: a.key,
      side: "ad",
      channel: "Meta",
      category: "Advertising",
      date: a.date,
      currency: a.currency,
      original: a.amount,
      note: a.campaign + " · campaign grain · imported " + a.retrieved,
    });
  }
  function sum(side: Side) {
    const items = lines.filter((x) => x.side === side);
    if (!items.length || items.some((x) => x.amount === null)) return null;
    const n = items.reduce((v, x) => v + x.amount!, 0);
    return Number.isSafeInteger(n) ? n : null;
  }
  const income = sum("income"), cost = sum("cost");
  if (!lines.some((l) => l.side === "ad")) warnings.add("No comparable Meta campaign spend in range.");
  const totals = {
    income,
    cost,
    surplus: unresolvedRefund || income == null || cost == null ? null : income - cost,
    settlement: sum("settlement"),
    mrr: sum("mrr"),
    ad: sum("ad"),
  };
  return { lines, totals, missing: [...warnings] };
}
