import { authorize, HttpError, json } from "@/lib/vipCoaching/server";
import { intake } from "@/lib/admin/server";
import { type Order, paid, type Snapshot } from "@/lib/admin/membership";

export async function GET(request: Request) {
  try {
    const { db } = await authorize(request);
    const [snapshot, orders] = await Promise.all([
      db.rpc("admin_membership_snapshot_v1", { detail: true, coaching: true }),
      intake("vip", true).catch(() => null) as Promise<Order[] | null>,
    ]);
    if (snapshot.error || !snapshot.data) throw Error();
    const { asOf, people, terms } = snapshot.data as Snapshot;
    const rows = people.flatMap((p) => {
      const purchases = orders?.filter((o) => o.uid === p.id) ?? [];
      const lines = terms.filter((t) => t.id === p.id && t.product === "vip");
      if (!p.designated && p.tier !== "vip" && !lines.length && !purchases.length) return [];
      const current = purchases.some((o) =>
        o.verified && o.state === "paid" && Date.parse(o.end) > Date.parse(asOf) && !o.removed
      ) || lines.some((t) =>
        paid(t, asOf)
      );
      return [{
        id: p.id,
        name: p.profile?.full_name || p.profile?.email,
        access: p.access,
        tier: p.tier,
        designated: p.designated,
        current,
        pending: purchases.some((o) => o.state === "paid" && !o.fulfilled),
        cancel: purchases.some((o) => o.cancel) || lines.some((t) => paid(t, asOf) && t.renew === false),
        orders: purchases.map((o) => ({
          state: o.state,
          end: o.end,
          fulfilled: o.fulfilled,
          removed: o.removed,
        })),
        periods: lines.map((t) => ({ end: t.end, renew: t.renew, status: t.status })),
      }];
    });
    return json({
      rows,
      available: !!orders,
      unmatched: orders?.filter((o) => !people.some((p) => p.id === o.uid)).length,
    });
  } catch (e) {
    return json({ error: "Coaching reconciliation unavailable" }, e instanceof HttpError ? e.status : 503);
  }
}
