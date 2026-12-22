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
  delivery?: string;
  deadline?: string;
  paid_until?: string;

  answers?: Record<string, string>;
};
type Queue = { counts: Counts; items: Item[]; waiting: Pick<Item, "email" | "name" | "created_at">[] };
const date = (s: string) => new Date(s).toLocaleString();
export default function Applications() {
  const access = useVipCoachingAccess();
  const [queue, setQueue] = useState<Queue>(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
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
      disabled={busy}
      onClick={async () => {
        if (!window.confirm(label + "?")) return;
        setBusy(true);
        setMessage("");
        try {
          const r = await coachingRequest<{ state?: string }>(client, "/applications", {
            method: "POST",
            body: JSON.stringify({ id, action: op }),
          });
          setMessage(
            r.state === "review" ? "Marked for review. No payment invitation sent." : "Updated.",
          );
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
            Applications are for review only. Payment invitations and new reservations are disabled.
          </p>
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
              {item.delivery && <p>Most recent email — {item.delivery}</p>}
              {item.deadline && <p>Reservation deadline — {date(item.deadline)}</p>}
              {item.paid_until && <p>Paid through — {date(item.paid_until)}</p>}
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
