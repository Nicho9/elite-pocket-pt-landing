"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useVipCoachingAccess } from "@/lib/vipCoaching/access";
import { coachingRequest } from "@/lib/vipCoaching/client";
import { type Counts, questions } from "@/lib/vipCoaching/intake";
import ManagementState from "../../_components/ManagementState";
import VipCapacity from "@/app/_components/VipCapacity";
import styles from "@/app/vip-coaching/vip.module.css";

type Item = {
  id: string;
  name: string;
  email: string;
  state: string;
  created_at: string;
  deadline?: string;

  answers?: Record<string, string>;
};
type Contact = Pick<Item, "name" | "email" | "created_at">;
type Queue = { revision: number; reconciledUntil?: string; registrations: Contact[]; counts: Counts; items: Item[]; waiting: Pick<Item, "email" | "name" | "created_at">[] };
const date = (s: string) => new Date(s).toLocaleString();
export default function Applications() {
  const access = useVipCoachingAccess();
  const [queue, setQueue] = useState<Queue>(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [occupied, setOccupied] = useState("");
  const client = access.client;
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!client || access.status !== "authorized") return;
    const data = await coachingRequest<Queue>(client, "/applications", { signal });
    if (!signal?.aborted) setQueue(data);
  }, [client, access.status]);
  useEffect(() => {
    const ctl = new AbortController();
    const refresh = () =>
      load(ctl.signal).catch(() => {
        if (!ctl.signal.aborted) setMessage("Please refresh the application list.");
      });
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      ctl.abort();
      clearInterval(timer);
    };
  }, [load]);
  if (access.status !== "authorized" || !client) {
    return <ManagementState error={access.error} onRetry={access.retry} />;
  }
  const action = (label: string, op: string, id?: string) => (
    <button
      type="button"
      key={op}
      disabled={busy || (op === "roster" && !/^(?:[0-9]|10)$/.test(occupied))}
      onClick={async () => {
        const confirmation = op === "roster"
          ? "I verified " + occupied + " existing paid clients. This excludes all applicants, administrators and unpaid holds."
          : op === "approve"
          ? "I checked this applicant’s existing membership and onboarding needs. Reserve a place for 48 hours? No payment or invitation will be issued."
          : label + "?";
        if (!window.confirm(confirmation)) return;
        setBusy(true);
        setMessage("");
        try {
          const r = await coachingRequest<{ state?: string }>(client, "/applications", {
            method: "POST",
            body: JSON.stringify({
              id, action: op,
              ...(op === "approve" ? {reviewed: true} : {}),
              ...(op === "roster" ? {verified: true, occupied: Number(occupied), revision: queue?.revision} : {}),
            }),
          });
          setMessage(
            r.state === "approved" ? "Place reserved for 48 hours. Payments are disabled." :
            r.state === "review" ? "Marked for review." : "Updated.",
          );
          if (op === "roster") setOccupied("");
          await load();
        } catch (e) {
          setMessage(e instanceof Error ? e.message : "Could not update the application.");
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </button>
  );
  return (
    <main className={styles.panel}>
      <Link href="/admin/vip-clients">← VIP Clients</Link>
      <h1>Applications and places</h1>
      {queue && (
        <>
          <fieldset disabled={busy}>
            <legend>Verified roster</legend>
            <p>Count only existing paid coaching clients. Reserved places are counted separately.</p>
            {queue.reconciledUntil && <p>Roster verification expires {date(queue.reconciledUntil)}</p>}
            <label>Paid places
              <input required type="number" min="0" max="10" step="1" value={occupied}
                onChange={e => setOccupied(e.currentTarget.value)} />
            </label>
            {action("Confirm paid places", "roster")}
          </fieldset>
          {queue.counts.reconciled
            ? (
              <>
                <VipCapacity {...queue.counts} />
                {queue.counts.enabled
                  ? action("Pause applications", "pause")
                  : action("Open applications", "open")}
              </>
            )
            : <p>Pending roster reconciliation</p>}
          <p role="status">{message}</p>
          <p>
            Approval reserves a place for 48 hours. Billing, invitations and access changes remain disabled.
          </p>
          {queue.registrations?.length > 0 && (
            <details>
              <summary>Six-week registrations ({queue.registrations.length})</summary>
              <p>Registration is free. No payments or access grants have been made.</p>
              {queue.registrations.map(w => <p key={w.email}>{w.name} · {w.email} · {date(w.created_at)}</p>)}
            </details>
          )}
          {queue.waiting.length > 0 && (
            <details>
              <summary>Waiting list ({queue.waiting.length})</summary>
              {queue.waiting.map((w) => <p key={w.email}>{w.name} · {w.email} · {date(w.created_at)}</p>)}
            </details>
          )}
          {queue.items.map((item) => (
            <details key={item.id}>
              <summary>
                {item.name} · {item.state.replaceAll("_", " ")}{" "}
                {Number(item.answers?.age) > 100 && " · onboarding review"}
              </summary>
              <p>{item.email} · {date(item.created_at)}</p>
              {item.deadline && <p>Reservation deadline — {date(item.deadline)}</p>}
              {item.state === "approved" && action("Revoke reservation", "revoke", item.id)}
              {item.answers && (
                <dl>
                  <dt>Age</dt>
                  <dd>{item.answers.age}</dd>
                  {questions.map(([key, q]) => (
                    <div key={key}>
                      <dt>{q}</dt>
                      <dd>{item.answers?.[key]}</dd>
                    </div>
                  ))}
                  <dt>$199 monthly commitment and review consent</dt>
                  <dd>Confirmed</dd>
                </dl>
              )}
              {["submitted", "review"].includes(item.state) && (
                <>
                  {item.state === "submitted" && action("Mark for review", "review", item.id)}
                  {item.state === "review" && Number(item.answers?.age) <= 100 && queue.counts.reconciled && queue.counts.enabled &&
                    queue.counts.occupied + queue.counts.reserved < 10 && action("Approve and reserve place", "approve", item.id)}
                  {action("Decline", "decline", item.id)}
                </>
              )}
            </details>
          ))}
        </>
      )}
      {!queue && <p>{message || "Loading applications…"}</p>}
    </main>
  );
}
