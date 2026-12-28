import { z } from "zod";
import { adminDb, answer, intake } from "@/lib/admin/server";
import { calculate, digits, kinds, products, type Source } from "@/lib/admin/finance";
import { day, shift, validDay } from "@/lib/admin/dates";

const date = z.string().refine(validDay);
const optional = z.union([z.literal(""), date]);
const label = z.string().trim().min(1).max(160);
const currencies = new Set(Intl.supportedValuesOf("currency"));
const form = z.object({
  id: z.uuid(),
  revision: z.number().int().nonnegative(),
  body: z.object({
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
    const parsed = form.safeParse(raw.length <= 10000 ? JSON.parse(raw) : null);
    if (!parsed.success) return answer({}, 400);
    const { id, revision, body } = parsed.data;
    const { error } = await db.rpc("admin_finance_record_v1", {
      actor_id: actor,
      entry_id: id,
      expected: revision,
      entry: body,
    });
    if (error) return answer({}, error.code === "23505" ? 409 : 503);
    return answer({ saved: true });
  } catch (e) {
    return answer({}, e instanceof SyntaxError ? 400 : 503);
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
    const [main, orders] = await Promise.all([
      db.rpc("admin_finance_snapshot_v1").abortSignal(AbortSignal.timeout(18000)),
      intake("finance", false).catch(() => null),
    ]);
    if (main.error || !main.data) throw Error();
    const source: Source = main.data;
    const previous = shift(from, -1 - (Date.parse(to) - Date.parse(from)) / 86400000),
      until = shift(from, -1);
    const report = calculate(source, orders, from, to, target, view);
    const prior = calculate(source, orders, previous, until, target, view).totals;
    return answer({
      ...report,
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
