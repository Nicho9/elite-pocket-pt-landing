import { adminDb, answer, intake } from "@/lib/admin/server";
import { authorize } from "@/lib/vipCoaching/server";
import { cards, membership, vipCard } from "@/lib/admin/membership";
import { validDay } from "@/lib/admin/dates";

export async function GET(request: Request) {
  try {
    const { db, denied } = await adminDb(request);
    if (denied) return denied;
    const q = new URL(request.url).searchParams;
    const card = q.get("card"), from = q.get("from"), to = q.get("to");
    if (
      (card !== null && !cards.some((_, index) => String(index) === card)) ||
      ((from || to) && (!from || !to || !validDay(from) || !validDay(to) || from > to))
    ) return answer({}, 400);
    // Coaching designation is restricted to coaching admins. Paid membership totals are independent.
    const coaching = card === String(vipCard) && (q.get("scope") || "headline") === "headline" &&
      await authorize(request).then(() => true, () => false);
    const [result, orders] = await Promise.all([
      db.rpc("admin_membership_snapshot_v1", { detail: card !== null, coaching }).abortSignal(
        AbortSignal.timeout(18000),
      ),
      intake("members", card === "5").catch(() => null),
    ]);
    if (
      result.error || !result.data || !Array.isArray(result.data.terms) ||
      result.data.terms.some((t: { verified: boolean }) => t.verified !== true)
    ) {
      // A commercial report failure must not prevent an authorized profile lookup.
      const directory = await db.rpc("admin_directory_snapshot_v1", {
        detail: card !== null,
        coaching: false,
      })
        .abortSignal(AbortSignal.timeout(5000));
      if (directory.error || !directory.data) throw Error();
      return answer(
        membership(
          { ...directory.data, commercialUnavailable: true, terms: [], payments: [], history: [] },
          orders,
          q,
        ),
      );
    }
    return answer(membership(result.data, orders, q));
  } catch {
    return answer({ error: "Membership snapshot unavailable" }, 503);
  }
}
