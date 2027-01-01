import { referenceQuote, type References } from "./exchange";
import { day, shift } from "./dates";
import type { Order } from "./membership";

export const swp = "Sunny Webster Performance";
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
  "Supplier credit",
  "SWP agreement",
  "Collection failure",
] as const;
export const categories = [
  "Supabase",
  "Vercel",
  "Resend",
  "OpenAI API",
  "ChatGPT / OpenAI subscriptions",
  "Zernio",
  "Kling AI",
  "Codex credits",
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
  swp,
  "Elite Band",
  "Elite Band + 12 months",
];
export type Term = {
  plan?: string;
  share?: number;
  effective: string;
  renewal?: string;
  amount: string;
  currency: string;
  interval: "Monthly" | "Annual";
  discount?: string;
  evidence: string;
};
export type Entry = {
  client?: string;
  agreement?: string;
  intermittent?: boolean;
  contracted?: boolean;
  share?: number;
  pauses?: { stop: string; resume: string }[];
  plan?: string;
  evidence?: string;
  changes?: Term[];
  cancelled?: string;
  subscription?: string;
  cycle?: string;
  usage?: boolean;
  historicalTerm?: boolean;
  prepaid?: boolean;
  otherAds?: boolean;
  settledAED?: string;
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
type BandPayment = { id:string; charge:string; paid:string; cents:number; sku:string; state:string;
  costs:import("../eliteBandPricing").Costs };
export type Source = { bands?:BandPayment[]|null; asOf: string; entries: Revision[]; sales: Sale[]; ads: Ad[] };
export type Line = {
  key: string;
  category: string;
  channel: string;
  date: string;
  original: string;
  currency: string;
  amount: number | null;
  note: string;
  side: "income" | "cost" | "settlement" | "mrr" | "ending" | "ad" | "pending" | "exception";
  fx?: string;
  nativeMinor?: number;
  renewal?: "Renewal enabled" | "Renewal unknown" | "Non-renewing";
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
export type Coverage = {
  count: number;
  omitted: number;
  indicative: number;
  originals: Record<string, number>;
};
export type Finance = {
  coverage: Record<Side, Coverage>;
  currentValue: number | null;
  confirmed: number | null;
  uncertain: number;
  expenseRecords: number;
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
  business?: import("./expenses").Business;
  recurring: ReturnType<typeof partnership>;
  swpDue: number | null;
  swpPeriod?: {paid: number|null; pending:number|null; earned:number|null};
  directory?: { id: string; full_name: string | null }[];
  commitments?: number | null;
  projected?: number | null;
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
export function nativeMoney(minor: number, currency: string) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency, currencyDisplay: "code" })
    .format(minor / (10 ** digits(currency)));
}
export function coverage(items: Line[]): Coverage {
  const originals: Record<string, number> = {};
  for (const item of items) {
    if (item.nativeMinor != null) originals[item.currency] = (originals[item.currency] ?? 0) + item.nativeMinor;
  }
  return {
    count: items.length,
    omitted: items.filter((l) => l.amount == null).length,
    indicative: items.filter((l) => l.fx?.startsWith("Indicative")).length,
    originals,
  };
}
export function subtotal(items: Line[]) {
  const known = items.filter((l) => l.amount != null);
  const sum = known.reduce((n, item) => n + item.amount!, 0);
  return known.length && Number.isSafeInteger(sum) ? sum : null;
}

export function conversion(active: Revision[], references: References, currency: string, target: string, rateDate: string) {
  if (currency === target) return { numerator: BigInt(1), denominator: BigInt(1), source: currency };
  const rates = active.filter(({ body: b }) =>
          b.kind === "FX rate" && b.status === "Paid" && b.target === target &&
          b.currency === currency && b.date === rateDate
        );
  const rate = rates[0]?.body;
  const quote = rate ? {
          numerator: fixed(rate.amount, 10), denominator: BigInt(10) ** BigInt(10),
          source: "Register · " + rateDate + " · " + rate.amount + " · " + rate.reference,
        } : referenceQuote(references, currency, target, rateDate);
  return rates.length > 1 ? null : quote;
}

export function metaInvoice(b: Entry) {
  return b.kind === "Expense" && !b.otherAds && (b.category.trim().toLowerCase() === "advertising" ||
    /^(meta ads|facebook ads)$/i.test(b.supplier));
}

// Current recurring value and each opening balance use the same agreement terms.
export function partnership(entries: Revision[], today: string, target: string, rates: References = {}) {
  const quote = conversion(entries, rates, "USD", target, today);
  const convert = (cents: bigint) => {
    if (!quote || quote.numerator <= BigInt(0)) return null;
    const value = Number(div(cents * quote.numerator, quote.denominator));
    return Number.isSafeInteger(value) ? value : null;
  };
  let total = BigInt(0);
  const clients = entries.filter(r => r.body.kind === "SWP agreement" && r.body.status !== "Void")
    .map(({ id, body: b }) => {
      const amount = b.changes?.filter(t => t.effective <= today).at(-1)?.amount ?? b.amount;
      const active = b.date <= today && (!b.cancelled || today < b.cancelled);
      const cents = fixed(amount, 2);
      if (active) total += cents;
      return { id, active, amount, value: convert(cents) };
    });
  const count = clients.filter(x => x.active).length;
  return { clients, count, original: (total / BigInt(100)).toString() + "." +
    (total % BigInt(100)).toString().padStart(2,"0"),
    monthly: count ? convert(total) : null, annual: count ? convert(total * BigInt(12)) : null, fx: quote?.source };
}

export const firstSwpMonth = "2027-01-01";

export function swpMonth(b: Entry) {
  return (b.start || b.date).slice(0, 7) + "-01";
}

// The register is append-only. Reconstruct each Dubai month opening from the
// revisions known at that instant, even when the report is first opened later.
// A posted fee for the same agreement and service month replaces the projection.
export function swpMonths(entries: Revision[], asOf: string) {
  const months: { start: string; fees: Revision[]; expected: number; received: number }[] = [];
  const history = entries.filter(r => r.body.kind === "SWP agreement");
  if (!history.length) return months;
  const posted = new Map<string, Revision>();
  for (const r of latest(entries)) {
    const b = r.body;
    if (b.kind === "Offline income" && b.category === swp && b.agreement) {
      posted.set(b.agreement + "/" + swpMonth(b), r);
    }
  }
  const today = day(asOf);
  for (let start = firstSwpMonth; start <= today; start = nextRenewal(start, "Monthly")) {
    const cutoff = midnight(start);
    const opening = latest(history.filter(r => Date.parse(r.recorded) <= cutoff));
    const terms = partnership(opening, start, "USD");
    const end = shift(nextRenewal(start, "Monthly"), -1);
    const fees: Revision[] = [];
    let expected = 0, received = 0;
    for (const { id, active, amount } of terms.clients) {
      if (!active) continue;
      const reference = "swp:" + id + "/" + start;
      const fee: Revision = posted.get(id + "/" + start) ?? {
        id: reference, revision: 0, recorded: new Date(cutoff).toISOString(),
        body: {
          kind: "Offline income", agreement: id, supplier: swp, category: swp, channel: "Manual",
          reference, amount, currency: "USD", target: "AED", status: "Pending",
          date: start, start, end, interval: "Once", paid: "", renewal: "", notes: "",
          evidence: "Active agreement at the start of " + start.slice(0, 7),
        },
      };
      if (fee.body.status === "Void") continue;
      fees.push(fee);
      const cents = Number(fixed(fee.body.amount, 2));
      if (fee.body.status === "Paid") received += cents;
      else expected += cents;
    }
    if (fees.length) months.push({ start, fees, expected, received });
  }
  return months;
}

export function calculate(
  source: Source,
  orders: Order[] | null,
  from: string,
  to: string,
  target: string,
  view: string,
  references: References = {},
) {
  const lines: Line[] = [], warnings = new Set<string>(), seen = new Set<string>();
  let unresolvedRefund = false;
  const active = latest(source.entries).filter((v) => v.body.status !== "Void");
  for (const month of swpMonths(source.entries, source.asOf)) {
    for (const fee of month.fees) if (!fee.revision) active.push(fee);
  }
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
  const swpBatches = new Map<string, bigint>();
  function post(line: Omit<Line, "amount">, negative = false, settledAED?: string, share = 100) {
    if (line.side === "exception") {
      lines.push({ ...line, amount: null });
      return;
    }
    let amount: number | null = null, nativeMinor: number | undefined, fx = "";
    const rateDate = line.renewal ? today : line.date;
    try {
      if (!/^[A-Z]{3}$/.test(line.currency)) throw Error();
      const places = digits(line.currency);
      const raw = fixed(line.original, places);
      function allocate(value: bigint) {
        if (share !== 100) value = div(value * BigInt(share), BigInt(100));
        if (view === "Earned" && line.start && line.end && ["cost", "income"].includes(line.side)) {
          value = portion(value, Date.parse(line.start), Date.parse(line.end), lo, hi);
        }
        if (!Number.isSafeInteger(Number(value))) throw Error();
        return Number(value) * (negative ? -1 : 1);
      }
      nativeMinor = allocate(raw);
      if (line.currency === target) amount = nativeMinor;
      else {
        const quote = line.side === "settlement" && target === "AED" && settledAED
          ? { numerator: fixed(settledAED, 2) * BigInt(10) ** BigInt(places),
            denominator: raw * BigInt(100), source: "Receipt · settled in AED" }
          : conversion(active, references, line.currency, target, rateDate);
        if (!quote || quote.numerator <= BigInt(0)) {
          warnings.add("Unconverted lines are included only in original-currency subtotals.");
        } else {
          const denominator = quote.denominator * BigInt(10) ** BigInt(places);
          const value = raw * quote.numerator * BigInt(100);
          const bankTransfer = line.side === "settlement" && line.category === swp &&
            line.start && line.start >= firstSwpMonth && !settledAED;
          if ((line.side === "income" || bankTransfer) && line.category === swp && !negative) {
            // Allocate the difference of rounded cumulative fees. The line items
            // then sum to the single conversion of the commercial service batch.
            const key = [line.currency, line.start, line.end, bankTransfer ? line.date : "", quote.numerator, quote.denominator].join("|");
            const prior = swpBatches.get(key) ?? BigInt(0);
            amount = allocate(div(prior + value, denominator)) - allocate(div(prior, denominator));
            swpBatches.set(key, prior + value);
            line.note += " · FX rounded across matching SWP service periods";
          } else {
            amount = allocate(div(value, denominator));
          }
          fx = quote.source;
        }
      }
    } catch {
      warnings.add("Check the amount, rate or service dates on omitted lines.");
    }
    lines.push({ ...line, amount, nativeMinor, fx });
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
    const date = Number.isFinite(Date.parse(x.purchased)) ? day(x.purchased) : "";
    if (date && date > today) {
      warnings.add("Future-dated charge quarantined");
      return;
    }
    const monthly = x.current && x.plan === "monthly" && ["app", "vip"].includes(x.product) && to === today &&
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
    const windowValid = Date.parse(x.end) > Date.parse(x.start);
    const overlaps = windowValid && Date.parse(x.start) < hi && Date.parse(x.end) > lo;
    if (
      category === "Unclassified" || !x.amount || !(Number(x.amount) > 0) || x.refund == null ||
      (!["discounted", "full_price"].includes(x.kind) && !(x.product === "challenge" && x.kind === "one-off")) || !x.currency
    ) {
      if (x.kind !== "free_voucher" && x.kind !== "introductory_trial") {
        warnings.add("Unresolved sale evidence excluded");
        post({ ...item, side: "exception" });
      }
      return;
    }
    if (!date) {
      warnings.add("Undated purchases are excluded from billings. Valid service windows are reported separately.");
      post({ ...item, note: "Missing purchase date · " + item.note, side: "exception" });
    }
    if (x.refund) {
      if (view !== "Cash" && (inside(date) || (view === "Earned" && overlaps))) {
        unresolvedRefund = true;
        warnings.add("Refund flagged. Gross service and billing lines remain visible. Record the verified reversal once as a dated adjustment. Surplus withheld.");
      }
    }
    if (monthly && !x.refund) {
      if (x.renew == null) warnings.add("Monthly income includes active terms with unconfirmed renewal.");
      post({ ...item, side: x.renew === false ? "ending" : "mrr",
        renewal: x.renew == null ? "Renewal unknown" : x.renew ? "Renewal enabled" : "Non-renewing" });
    }
    if (view === "Billings" && inside(date)) post({ ...item, side: "income" });
    if (view === "Earned") {
      if (overlaps) post({ ...item, date: date || day(x.start),
        note: date ? item.note : "Service start used for FX · " + item.note, side: "income" });
      else if (inside(date) && !windowValid) {
        warnings.add("Missing service window");
        post({ ...item, side: "exception" });
      }
    }
  }
  for (const x of source.sales) sale(x);
  if (source.bands===null) warnings.add("Elite Band order evidence unavailable");
  for (const b of source.bands??[]) {
    const date=day(b.paid);
    if (!inside(date) || !unique(b.charge)) continue;
    const line={date,currency:"USD",channel:"Stripe",note:"Elite Band · "+b.id.slice(0,8).toUpperCase()};
    if (view!=="Cash") {
      // Single purchase-month posting in both views. No subscription window or MRR.
      post({...line,key:b.charge,side:"income",category:b.sku==="member"?"Elite Band":"Elite Band + 12 months",
        original:(b.cents/100).toFixed(2)});
      if (b.state!=="paid") {
        unresolvedRefund=true;
        warnings.add("Band refund or dispute. Record any verified reversal once in the register.");
      }
    }
    for (const [key,cents] of Object.entries(b.costs)) {
      if (!cents || !unique(b.charge+"/"+key)) continue;
      const category=key==="fee"?"Payment processing":"Elite Band "+key;
      post({...line,category,key:b.charge+"/"+key,side:view==="Cash"?"settlement":"cost",
        original:(cents/100).toFixed(2)},view==="Cash");
    }
  }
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
  const recurring = partnership(active, today, target, references);
  if (to === today && recurring.count) {
    post({key:"swp:current",category:swp,channel:"Partnership",date:today,currency:"USD",
      original:recurring.original,side:"mrr",note:recurring.count + " active agreements · current value only"});
  }
  // Keep each fee's rounding allocation stable across receipt revisions.
  const fees = active.filter((r) => r.body.category === swp).sort((a, b) => a.id.localeCompare(b.id));
  for (const { body: b, id } of [...active.filter((r) => r.body.category !== swp), ...fees]) {
    if (b.kind === "SWP agreement" || b.kind === "Collection failure") continue;
    const credit = b.kind === "Supplier credit";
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
      note: b.kind + " · " + b.supplier + " · " + b.reference + " · " + b.status + (b.share ? " · " + b.share + "% EPPT" : ""),
    };
    // A paid manual monthly term needs present service coverage. A receipt linked
    // to SWP never adds to the separately valued commercial agreement.
    if (to === today && b.kind === "Offline income" && b.interval === "Monthly" &&
      b.status === "Paid" && b.paid && b.paid <= today && b.date <= today &&
      b.start && b.start <= today && b.end >= today && b.renewal > today &&
      !b.agreement && [products[0], products[2], products[5]].includes(b.category)) {
      post({ ...evidence, side: "mrr", renewal: "Renewal unknown" });
    }
    if (b.status === "Estimate" || settlement && b.status === "Pending") {
      if (inside(b.date)) post({ ...evidence, side: "pending" });
      continue;
    }
    if (view === "Cash") {
      if (b.status === "Paid" && !b.netted && inside(b.paid)) {
        post({ ...evidence, date: b.paid, side: "settlement",
          ...(b.category === swp && b.kind === "Offline income" ? { start: b.start, end: b.end } : {}),
        }, !settlement && !credit && b.kind !== "Offline income", b.settledAED, b.share);
      }
      continue;
    }
    if (settlement) continue;
    if (view === "Earned" && b.category === swp && (!b.start || !b.end)) {
      if (inside(b.date)) warnings.add("SWP receipt lacks service dates. Excluded from earned revenue.");
      continue;
    }
    if (b.prepaid && view === "Earned") {
      if (inside(b.date)) {
        warnings.add("Prepaid credits are held outside earned costs until usage is evidenced.");
        post({ ...evidence, side: "exception", note: evidence.note + " · prepaid credit" });
      }
      continue;
    }
    // A Meta statement settles campaign spend. Posting it as another expense
    // would duplicate it even when the card was charged in a later period.
    if (metaInvoice(b)) {
      if (inside(b.date)) post({ ...evidence, side: "exception", note: evidence.note + " · match to campaign days" });
      continue;
    }
    const start = b.start ? new Date(midnight(b.start)).toISOString() : undefined,
      end = b.end ? new Date(midnight(shift(b.end, 1))).toISOString() : undefined;
    // A single-month SWP fee belongs to its documented service month. A later
    // payment is a revision of the same fee and moves only its cash settlement.
    if (view === "Billings" && b.kind === "Offline income" && b.category === swp &&
      b.start && b.end && b.start.slice(0, 7) === b.end.slice(0, 7)) {
      if (b.date < b.start || b.date > b.end) evidence.date = b.start;
      evidence.note += " · service " + b.start + " – " + b.end + " · evidence dated " + b.date;
    }
    if (view === "Earned" && start && end ? Date.parse(start) < hi && Date.parse(end) > lo : inside(evidence.date)) {
      post(
        { ...evidence, start, end, side: income ? "income" : "cost" },
        credit || income && b.kind !== "Offline income", undefined, b.share,
      );
    }
  }
  for (const a of source.ads) {
    if (!inside(a.date) || a.date > today || !unique(a.key)) continue;
    if (a.zone !== "Asia/Dubai" || a.amount == null || !/^\d+(\.\d+)?$/.test(a.amount)) {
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
  const sides: Side[] = ["income", "cost", "settlement", "ad", "mrr", "ending", "pending", "exception"];
  const items = (side: Side) => lines.filter((l) => l.side === side ||
    (side === "cost" && view !== "Cash" && l.side === "ad"));
  const summaries = Object.fromEntries(sides.map((side) => [side, coverage(items(side))])) as Finance["coverage"];
  const sum = (side: Side) => subtotal(items(side));
  const income = sum("income"), cost = sum("cost");
  const unpaidSWP = new Set(active.filter(({ body }) =>
    body.kind === "Offline income" && body.category === swp && body.status === "Pending"
  ).map(({ id }) => id));
  const recurringLines = lines.filter((l) => l.renewal || l.side === "mrr");
  if (!summaries.ad.count) warnings.add("No comparable Meta campaign spend in range.");
  const totals = {
    income, cost,
    surplus: unresolvedRefund || income == null || cost == null || summaries.income.omitted || summaries.cost.omitted
      ? null : income - cost,
    settlement: sum("settlement"), mrr: sum("mrr"), ad: sum("ad"),
  };
  return {
    lines, totals, missing: [...warnings], coverage: summaries,
    swpDue: view === "Billings" ? subtotal(items("income").filter((l) => unpaidSWP.has(l.key))) : null,
    recurring,
    currentValue: subtotal(recurringLines),
    confirmed: subtotal(recurringLines.filter((l) => l.renewal === "Renewal enabled")),
    uncertain: recurringLines.filter((l) => l.renewal === "Renewal unknown").length,
    expenseRecords: (source.bands??[]).reduce((n,b)=>n+Object.keys(b.costs).length,0)+active.filter(({ body: b }) =>
      ["Expense", "Commission", "Fee", "Supplier credit"].includes(b.kind) && b.status !== "Estimate"
    ).length,
  };
}
