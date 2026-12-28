"use client";
import { useState } from "react";
import Link from "next/link";
import { useReport } from "../_components/useReport";
import { displayTime } from "@/lib/admin/dates";
import s from "../_components/Dashboard.module.css";
type Row = {
  id: string;
  name: string;
  tier: string;
  current: boolean;
  access: boolean;
  designated: boolean;
  pending: boolean;
  cancel: boolean;
  periods: { end: string; status: string; renew: boolean | null }[];
  orders: { state: string; end: string; fulfilled: string; removed: string }[];
};
export default function Reconciliation() {
  const [enabled, set] = useState(false),
    [query, search] = useState(""),
    [exceptions, filter] = useState(false);
  const { data, error, retry } = useReport<{ rows: Row[]; available: boolean; unmatched?: number }>(
    enabled ? "/api/admin/vip-clients/reconciliation" : null,
  );
  return (
    <details className={s.panel + " mb-5 text-sm"} onToggle={(e) => set(e.currentTarget.open)}>
      <summary>Payment, designation & access reconciliation</summary>
      <div className={s.tools}>
        <input
          aria-label="Search reconciliation"
          placeholder="Find a client"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <button aria-pressed={exceptions} onClick={() => filter(!exceptions)}>Exceptions only</button>
        <button onClick={retry}>Refresh</button>
        <Link href="/admin/vip-clients/applications#payments">Payment invitations & fulfilment →</Link>
      </div>
      {error ? <p role="alert">{error}</p> : !data ? <p>Loading…</p> : (
        <>
          {!data.available && (
            <p className={s.warn}>Website orders unavailable. Payment evidence is partial.</p>
          )}
          {!!data.unmatched && (
            <p className={s.warn}>{data.unmatched} orders without an app match. Check fulfilment.</p>
          )}
          {data.rows.filter((r) => String(r.name).toLowerCase().includes(query.toLowerCase()) &&
            (!exceptions || r.pending || r.cancel || r.designated !== r.current || !r.access)
          ).map((r) => (
            <details key={r.id} className={s.record}>
              <summary>
                <span>{r.name || "Unnamed account"}</span>
                <span>
                  {r.current
                    ? "Verified paid"
                    : r.tier === "complimentary"
                    ? "Complimentary tier"
                    : "Legacy or payment unverified"}
                </span>
                <span>
                  {r.designated ? "Designated" : "No designation"} · {r.access ? "App access" : "No access"}
                </span>
              </summary>
              <p>
                Tier {r.tier || "unknown"} {r.pending && " · Onboarding pending"}{" "}
                {r.cancel && " · Cancellation pending"}
              </p>
              {r.orders.map((o, i) => (
                <p key={i}>
                  Order {o.state} · ends {displayTime(o.end)} ·{" "}
                  {o.removed ? "removed" : o.fulfilled ? "fulfilled" : "fulfilment unconfirmed"}
                </p>
              ))}
              {r.periods.map((t, i) => (
                <p key={i}>
                  Subscription {t.status} · through {displayTime(t.end)} · renewal{" "}
                  {t.renew == null ? "unknown" : t.renew ? "enabled" : "off"}
                </p>
              ))}
              {r.designated && <Link href={"/admin/vip-clients/" + r.id}>Open programme →</Link>}
            </details>
          ))}
        </>
      )}
    </details>
  );
}
