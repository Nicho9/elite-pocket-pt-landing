import { bounds, day, shift } from "./dates";
import {
  calculate,
  conversion,
  digits,
  type Entry,
  fixed,
  latest,
  metaInvoice,
  type Source,
  subtotal,
  type Term,
} from "./finance";
import type { References } from "./exchange";

export const suppliers = [
  "Supabase",
  "Vercel",
  "Resend",
  "Zernio",
  "ChatGPT",
  "OpenAI",
  "Codex",
  "Kling AI",
  "Meta",
  "Apple",
  "Google",
  "Stripe",
  "Domain registrar",
];

// Anchor every occurrence to the original billing day (Jan 31 → Feb 28 → Mar 31).
export function occurrence(first: string, annual: boolean, index: number) {
  const [y, m, d] = first.split("-").map(Number);
  const month = m - 1 + index * (annual ? 12 : 1);
  const last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, month, Math.min(d, last))).toISOString().slice(0, 10);
}

export function schedule(body: Entry, today: string, through: string) {
  if (body.interval === "Once" || body.status === "Void" || !body.renewal) return null;
  const base: Term = {
    effective: body.date,
    plan: body.plan,
    share: body.share,
    amount: body.amount,
    currency: body.currency,
    interval: body.interval,
    evidence: body.evidence || body.reference,
  };
  const terms = [base, ...body.changes || []];
  const term = terms.filter((t) => t.effective <= today).at(-1) ?? base;
  const cycles: { date: string; term: Term }[] = [];
  const cutoff = body.cancelled || "9999-12-31";
  for (const [i, t] of terms.entries()) {
    const first = i ? t.renewal || t.effective : body.renewal;
    const until = terms[i + 1]?.effective || cutoff;
    for (let n = 0;; n++) {
      const date = occurrence(first, t.interval === "Annual", n);
      if (date >= cutoff || date >= until || date > through) break;
      if (!body.pauses?.some((p) => p.stop <= date && date < p.resume)) cycles.push({ date, term: t });
    }
  }
  const state = today >= cutoff || body.pauses?.some((p) => p.stop <= today && today < p.resume)
    ? "Cancelled"
    : body.date > today
    ? "Scheduled"
    : "Active";
  return { state, term, cycles };
}

function rounded(n: bigint, d: bigint) {
  const x = Number((n + d / BigInt(2)) / d);
  return Number.isSafeInteger(x) ? x : null;
}
function combine(xs: (number | null)[]) {
  const amounts = xs.filter((x) => x != null);
  const sum = amounts.reduce((a, b) => a + b, 0);
  return amounts.length && Number.isSafeInteger(sum) ? sum : null;
}

export function business(source: Source, from: string, to: string, target: string, rates: References = {}) {
  const today = day(source.asOf);
  const entries = latest(source.entries).filter((r) => r.body.status !== "Void");
  const children = new Set(entries.map((r) => r.body.parent));
  const invoices = new Map(
    entries.filter((x) => x.body.subscription).map((r) => [r.body.subscription + "/" + r.body.cycle, r]),
  );
  const until = occurrence(today, true, 1);
  const plans = entries.flatMap(({ id, body: b }) => {
    if (b.kind !== "Expense" || children.has(id) || metaInvoice(b)) return [];
    const serie = schedule(b, today, until);
    if (!serie) return [];
    const { term, state } = serie;
    const amount = fixed(term.amount, digits(term.currency));
    const divisor = BigInt(term.interval === "Annual" ? 12 : 1);
    const quote = conversion(entries, rates, term.currency, target, today);
    const converted = (months: number) =>
      quote && quote.numerator > BigInt(0)
        ? rounded(
          amount * BigInt((term.share ?? b.share ?? 100) * months) * quote.numerator,
          BigInt(10) ** BigInt(digits(term.currency)) * divisor * quote.denominator,
        )
        : null;
    const cycles = serie.cycles.map((c) => {
      const invoice = invoices.get(id + "/" + c.date);
      const different = !!invoice && (invoice.body.currency !== c.term.currency ||
        fixed(invoice.body.amount, digits(c.term.currency)) !==
          fixed(c.term.amount, digits(c.term.currency)));
      return { ...c, invoice: invoice?.id, different };
    });
    const next = cycles.find((c) => !c.invoice && c.date >= today)?.date;
    const due = cycles.filter((c) => !c.invoice && c.date < today).length;
    return [{
      id,
      committed: (b.status !== "Estimate" || !!b.contracted) && state === "Active" && !b.cancelled,
      state,
      term,
      next,
      due,
      cycles,
      monthly: converted(1),
      annual: converted(12),
      native: rounded(amount, divisor),
      fx: quote?.source,
    }];
  });
  const current = plans.filter((p) => p.state === "Active");
  const committed = current.filter((p) => p.committed);
  const month = bounds("Monthly", today);
  const costs = calculate({ ...source, sales: [] }, [], month.from, today, target, "Billings", rates).lines;
  const variable = new Set(
    entries.filter(({ body: b }) =>
      b.interval === "Once" && !b.subscription && !b.historicalTerm &&
      b.category !== "Advertising"
    ).map((r) => r.id),
  );
  const recorded = costs.filter((l) => l.side === "cost" || l.side === "ad");
  const slice = { ...source, sales: [] };
  const period = calculate(slice, [], from, to, target, "Billings", rates).lines;
  const paid = calculate(slice, [], from, to, target, "Cash", rates).lines;
  const byId = new Map(entries.map((r) => [r.id, r.body]));
  const groups: Record<string, typeof period> = {};
  for (const l of period.filter((l) => ["cost", "ad"].includes(l.side))) {
    const b = byId.get(l.key);
    const parent = b?.subscription ? byId.get(b.subscription) : b;
    const group = l.side === "ad" || b?.category === "Advertising"
      ? "Advertising"
      : b && ["Fee", "Commission"].includes(b.kind)
      ? "Payment & distribution"
      : parent?.intermittent
      ? "Intermittent"
      : parent?.interval === "Annual"
      ? "Annual"
      : parent?.interval === "Monthly" || b?.historicalTerm
      ? "Fixed subscriptions"
      : b?.usage || b?.prepaid
      ? "Variable usage"
      : "Other operating costs";
    (groups[group] ??= []).push(l);
  }
  const cash = subtotal(paid.filter((l) =>
    l.side === "settlement" &&
    ["Expense", "Fee", "Commission", "Supplier credit"].includes(byId.get(l.key)?.kind || "")
  ));
  const periods = ["Daily", "Weekly", "Monthly", "Annual"].map((p) => bounds(p, today).from);
  const adLines = calculate({ ...source, sales: [] }, [], "2000-01-01", today, target, "Billings", rates)
    .lines.filter((l) => l.side === "ad");
  const first = adLines.reduce((date, l) => l.date < date ? l.date : date, today);
  const previous = shift(from, -1 - (Date.parse(to) - Date.parse(from)) / 86400000);
  const windows = [...periods, first, from, previous].map((start, i) => {
    const end = i === 5 ? to : i === 6 ? shift(from, -1) : today;
    const lines = adLines.filter((l) => l.date >= start && l.date <= end);
    return {
      start,
      end,
      value: subtotal(lines),
      count: lines.length,
      omitted: lines.filter((l) => l.amount == null).length,
    };
  });
  const statements = entries.filter((r) => metaInvoice(r.body) && r.body.status !== "Estimate").map(
    ({ id, body: b }) => {
      const matching = adLines.filter((x) => b.start && x.date >= b.start && x.date <= b.end);
      const comparable = matching.length &&
        matching.every((l) => l.currency === b.currency && l.nativeMinor != null);
      const delta = comparable
        ? Number(fixed(b.amount, digits(b.currency))) -
          matching.reduce((sum, l) => sum + l.nativeMinor!, 0)
        : null;
      return { id, delta };
    },
  );
  return {
    today,
    groups: Object.entries(groups).map(([group, lines]) => ({
      group,
      total: subtotal(lines),
      count: lines.length,
    })),
    periodCost: subtotal(period.filter((l) => ["cost", "ad"].includes(l.side))),
    paid: cash == null ? null : -cash,
    committed: combine(committed.map((p) => p.monthly)),
    plans,
    windows,
    statements,
    monthly: combine(current.map((p) => p.monthly)),
    annual: combine(current.map((p) => p.annual)),
    omitted: current.filter((p) => p.monthly == null).length,
    actual: subtotal(recorded),
    actualMissing: recorded.filter((l) => l.amount == null).length,
    variable: subtotal(recorded.filter((l) => variable.has(l.key))),
  };
}
export type Business = ReturnType<typeof business>;
