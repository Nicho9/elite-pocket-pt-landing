import { createHash } from "node:crypto";
import { business, schedule } from "@/lib/admin/expenses";
import { ecbURL, readReferences, type References } from "@/lib/admin/exchange";
import { z } from "zod";
import { adminDb, answer, intake } from "@/lib/admin/server";
import {
  calculate,
  digits,
  kinds,
  latest,
  metaInvoice,
  products,
  type Source,
  subtotal,
  swp,
} from "@/lib/admin/finance";
import { day, shift, validDay } from "@/lib/admin/dates";

const date = z.string().refine(validDay);
const optional = z.union([z.literal(""), date]);
const label = z.string().trim().min(1).max(160);
const currencies = new Set(Intl.supportedValuesOf("currency"));
const price = z.string().regex(/^\d{1,10}(\.\d{1,3})?$/).refine((x) => Number(x) > 0);
const share = z.number().int().min(1).max(100).optional();
const change = z.object({
  plan: z.string().trim().max(160).optional(),
  share,
  effective: date,
  renewal: optional.optional(),
  evidence: label,
  amount: price,
  currency: z.string().refine((x) => currencies.has(x)),
  interval: z.enum(["Monthly", "Annual"]),
  discount: z.string().trim().max(100).optional(),
}).strict().refine((t) =>
  (!t.renewal || t.renewal >= t.effective) && currencies.has(t.currency) &&
  (t.amount.split(".")[1]?.length || 0) <= digits(t.currency)
);
const form = z.object({
  id: z.uuid(),
  revision: z.number().int().nonnegative(),
  body: z.object({
    client: z.uuid().optional(),
    agreement: z.uuid().optional(),
    intermittent: z.boolean().optional(),
    contracted: z.boolean().optional(),
    share,
    pauses: z.array(z.object({ stop: date, resume: date }).strict().refine((x) => x.stop < x.resume)).max(120)
      .optional(),
    plan: z.string().trim().max(160).optional(),
    evidence: z.string().trim().max(160).optional(),
    cancelled: optional.optional(),
    changes: z.array(change).max(120).optional(),
    subscription: z.uuid().optional(),
    cycle: date.optional(),
    usage: z.boolean().optional(),
    historicalTerm: z.boolean().optional(),
    prepaid: z.boolean().optional(),
    otherAds: z.boolean().optional(),
    settledAED: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/).refine((x) => Number(x) > 0).optional(),
    kind: z.enum(kinds),
    amount: z.string().regex(/^\d{1,10}(\.\d{1,10})?$/),
    supplier: label,
    category: label,
    currency: z.string().refine((x) => currencies.has(x)),
    reference: label,
    date,
    start: optional,
    end: optional,
    renewal: optional,
    interval: z.enum(["Once", "Monthly", "Annual"]),
    status: z.enum(["Paid", "Pending", "Estimate", "Void"]),
    parent: z.uuid().optional(),
    netted: z.boolean().optional(),
    notes: z.string().max(1500),
    paid: optional,
    target: z.enum(["AED", "USD"]),
    channel: z.string().trim().max(80),
  }).strict(),
}).strict().refine(({ body: b, revision }) => {
  if (
    Number(b.amount) <= 0 || b.status === "Void" && !revision || b.status === "Paid" && !b.paid ||
    b.paid && b.paid > day()
  ) return false;
  if (
    !!b.start !== !!b.end || b.end < b.start || b.interval !== "Once" && (!b.renewal || b.renewal <= b.date)
  ) return false;
  if (b.kind === "SWP agreement") {
    return b.category === swp && b.supplier === swp && b.status === "Estimate" &&
      b.currency === "USD" && b.interval === "Once" && !b.renewal && !b.start && !b.end && !b.paid &&
      !b.subscription && !b.agreement && !b.netted && !b.share && !!b.plan && !!b.evidence &&
      (!b.client || b.reference === "swp:" + b.client) &&
      (b.amount.split(".")[1]?.length || 0) <= 2 &&
      (!b.cancelled || b.cancelled >= b.date) &&
      !b.changes?.some((t, i, all) =>
        t.interval !== "Monthly" || t.currency !== "USD" ||
        t.effective <= (all[i - 1]?.effective || b.date)
      );
  }
  if (b.client || b.agreement && (b.category !== swp || b.kind !== "Offline income")) return false;
  if (
    b.kind === "Offline income" && b.category === swp &&
    (!b.agreement || b.supplier !== swp || b.interval !== "Once" || !b.evidence || b.status === "Estimate")
  ) return false;
  if (b.kind === "Collection failure" && (b.status !== "Estimate" || b.paid || b.interval !== "Once")) {
    return false;
  }
  if (b.share && !["Expense", "Supplier credit", "Commission", "Fee"].includes(b.kind)) return false;
  if (b.pauses?.some((p, i, all) => p.stop < (all[i - 1]?.resume || b.date))) return false;
  if (b.settledAED && (b.status !== "Paid" || b.currency === "AED" || b.kind !== "Expense" || !b.evidence)) {
    return false;
  }
  if (
    b.otherAds &&
    (b.category !== "Advertising" || !b.evidence || /^(meta|facebook)( ads| platforms)?$/i.test(b.supplier))
  ) return false;
  if (
    (b.usage || b.prepaid || b.historicalTerm) &&
    (b.kind !== "Expense" || b.interval !== "Once" || b.subscription)
  ) return false;
  if (b.cancelled || b.changes?.length) {
    if (b.kind !== "Expense" || b.interval === "Once" || b.cancelled && b.cancelled < b.date) return false;
    if (b.changes?.some((t, i, all) => t.effective <= (all[i - 1]?.effective || b.date))) return false;
  }
  if (b.prepaid && b.historicalTerm) return false;
  if (
    !!b.subscription !== !!b.cycle || b.subscription &&
      (b.parent || b.kind !== "Expense" || b.interval !== "Once" || b.status === "Estimate")
  ) return false;
  if (b.netted && ["Offline income", "Payout", "FX rate"].includes(b.kind)) return false;
  if (b.kind === "FX rate") {
    return b.currency !== b.target && !!b.notes.trim() && ["Paid", "Void"].includes(b.status);
  }
  if (b.kind === "Offline income" && (!products.includes(b.category) || b.channel !== "Manual")) return false;
  if (!currencies.has(b.currency)) return false;
  return (b.amount.split(".")[1]?.length || 0) <= digits(b.currency);
});
export async function POST(request: Request) {
  try {
    const { denied, db, actor } = await adminDb(request);
    if (denied) return denied;
    if (!request.headers.get("content-type")?.startsWith("application/json")) return answer({}, 400);
    const raw = await request.text();
    const parsed = form.safeParse(raw.length <= 50000 ? JSON.parse(raw) : null);
    if (!parsed.success) return answer({}, 400);
    const { revision, body } = parsed.data;
    let id = parsed.data.id;
    if (body.kind === "SWP agreement" && body.client) {
      const linked = await db.from("User").select("id").eq("id", body.client).maybeSingle();
      if (linked.error || !linked.data) return answer({}, 400);
    }
    if (body.agreement) {
      const ledger = await db.rpc("admin_finance_snapshot_v1");
      if (ledger.error || !ledger.data) return answer({}, 503);
      if (
        !latest((ledger.data as Source).entries).some((r) =>
          r.id === body.agreement && r.body.kind === "SWP agreement"
        )
      ) return answer({}, 400);
    }
    if (body.subscription && body.cycle) {
      // Same series + cycle always targets one row, including simultaneous submissions.
      // Existing SQL locks revisions and guards supplier + invoice uniqueness atomically.
      const hex = createHash("sha256").update("expense:" + body.subscription + "/" + body.cycle).digest(
        "hex",
      );
      const cycleId = [
        hex.slice(0, 8),
        hex.slice(8, 12),
        "8" + hex.slice(13, 16),
        "a" + hex.slice(17, 20),
        hex.slice(20, 32),
      ].join("-");
      if (revision && id !== cycleId) return answer({}, 400);
      id = cycleId;
      if (!revision) {
        const snapshot = await db.rpc("admin_finance_snapshot_v1");
        if (snapshot.error || !snapshot.data) return answer({}, 503);
        const current = latest((snapshot.data as Source).entries);
        const base = current.find((r) => r.id === body.subscription)?.body;
        if (
          !base || base.kind !== "Expense" || base.supplier !== body.supplier || metaInvoice(base) ||
          !schedule(base, day(), body.cycle)?.cycles.some((c) => c.date === body.cycle)
        ) return answer({}, 409);
      }
    }
    const { error } = await db.rpc("admin_finance_record_v1", {
      actor_id: actor,
      entry_id: id,
      expected: revision,
      entry: body,
    });
    if (error) return answer({}, error.code === "23505" ? 409 : 503);
    return answer({ saved: true, id, revision: revision + 1 });
  } catch (e) {
    return answer({}, e instanceof SyntaxError ? 400 : 503);
  }
}
async function publishedRates(source: Source): Promise<References> {
  if (
    ![...source.sales, ...source.ads, ...source.entries.flatMap(({ body }) => [body, ...body.changes || []])]
      .some(
        (x) => x.currency === "EUR" || x.currency === "GBP",
      )
  ) return {};
  try {
    const response = await fetch(ecbURL, {
      next: { revalidate: 86400 },
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    });
    return response.ok ? readReferences(await response.text()) : {};
  } catch {
    // The register and all original-currency evidence remain usable during an ECB outage.
    return {};
  }
}

export async function GET(request: Request) {
  try {
    const { denied, db } = await adminDb(request);
    if (denied) return denied;
    const q = new URL(request.url).searchParams;
    const from = q.get("from") || "",
      to = q.get("to") || "",
      target = q.get("target") || "",
      view = q.get("view") || "";
    if (
      !validDay(from) || !validDay(to) || from > to || to > day() || from < "2000-01-01" ||
      !["AED", "USD"].includes(target) || !["Billings", "Earned", "Cash"].includes(view)
    ) return answer({}, 400);
    const [main, orders, bands] = await Promise.all([
      db.rpc("admin_finance_snapshot_v1").abortSignal(AbortSignal.timeout(18000)),
      intake("finance", false).catch(() => null),
      db.rpc("elite_band_v1",{op:"finance",p:{}}).abortSignal(AbortSignal.timeout(6000)),
    ]);
    if (main.error || !main.data) throw Error();
    const source: Source = { ...main.data, bands: bands.error ? null : bands.data };
    const previous = shift(from, -1 - (Date.parse(to) - Date.parse(from)) / 86400000),
      until = shift(from, -1);
    const rates = await publishedRates(source);
    const report = calculate(source, orders, from, to, target, view, rates);
    const prior = calculate(source, orders, previous, until, target, view, rates).totals;
    const details = q.has("business");
    const costs = business(details ? source : { ...source, ads: [] }, from, to, target, rates);
    let directory, swpPeriod;
    if (q.has("swp")) {
      const selected: Source = {
        ...source,
        ads: [],
        sales: [], bands: [],
        entries: source.entries.filter((r) => r.body.agreement || r.body.kind === "FX rate"),
      };
      function sum(part: string) {
        const pending = new Set(
          latest(selected.entries).filter((r) => r.body.status === "Pending").map((r) => r.id),
        );
        const lines = calculate(selected, [], from, to, target, part, rates).lines;
        return subtotal(
          lines.filter((l) =>
            l.category === swp &&
            (part === "Cash"
              ? l.side === "settlement"
              : l.side === "income" && (part !== "Billings" || pending.has(l.key)))
          ),
        );
      }
      swpPeriod = { paid: sum("Cash"), pending: sum("Billings"), earned: sum("Earned") };
      const users = await db.from("User").select("id,full_name").order("full_name").order("id").limit(1000);
      if (!users.error) directory = users.data;
    }
    return answer({
      ...report,
      directory,
      swpPeriod,
      recurring: { ...report.recurring, clients: q.has("swp") ? report.recurring.clients : [] },
      business: details ? costs : undefined,
      commitments: costs.committed,
      projected: costs.monthly,
      lines: q.has("detail") ? report.lines : [],
      entries: q.has("register") ? source.entries : [],
      prior,
      previous,
      until,
      asOf: source.asOf,
      from,
      to,
      target,
      view,
    });
  } catch {
    return answer({}, 503);
  }
}
