"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useVipCoachingAccess } from "@/lib/vipCoaching/access";
import { coachingRequest } from "@/lib/vipCoaching/client";
import { type Counts, reviewAnswers } from "@/lib/vipCoaching/intake";
import ManagementState from "../../_components/ManagementState";
import VipCapacity from "@/app/_components/VipCapacity";
import styles from "@/app/vip-coaching/vip.module.css";
import dashboard from "./dashboard.module.css";

const mailLabels = {
  pending:"Invitation pending", accepted:"Invitation accepted for delivery", delivered:"Invitation delivered",
  failed:"Invitation failed", unknown:"Invitation outcome unknown",
};
type MailState = keyof typeof mailLabels;
type Item = {
  invitation?: {state:MailState;revision:number;retry:boolean};
  id: string;
  name: string;
  email: string;
  state: string;
  created_at: string;
  deadline?: string;

  answers?: Record<string, unknown>;
};
type Contact = Pick<Item, "name" | "email" | "created_at">;
type Order = import("@/lib/commercial/stripe").Order & {fulfilled_by?:string;removed_by?:string};
type Queue = { mailUnavailable?:boolean; asOf:string; orders:Order[]; revision: number; reconciledUntil?: string; registrations: Contact[]; counts: Counts; items: Item[]; waiting: Pick<Item, "email" | "name" | "created_at">[] };
const date = (s: string) => new Date(s).toLocaleString("en-GB",{timeZone:"Asia/Dubai",dateStyle:"medium",timeStyle:"short"})+" Dubai";
export default function Applications() {
  const access = useVipCoachingAccess();
  const [queue, setQueue] = useState<Queue>(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [occupied, setOccupied] = useState("");
  const [tab, setTab] = useState(()=>typeof window!=="undefined"&&window.location.hash==="#payments"?"payments":"applications");
  const [filter, setFilter] = useState("all");

  const acting = useRef(false);
  const [processing,setProcessing]=useState("");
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
  const purchase = (action:"invite"|"fulfil"|"remove"|"refresh", id:string, label:string, revision?:number) => (
    <button type="button" disabled={busy} onClick={async()=>{
      const record=action==="fulfil" || action==="remove";
      if (record && !window.confirm(action==="fulfil"
        ? "Have you granted all required access for this verified account and confirmed the dates? This records your action only."
        : "Have you removed only the access for this order and checked any other memberships? This records your action only.")) return;
      setBusy(true);
      setMessage("");
      try {
        const result=await coachingRequest<{url?:string}>(client,"/purchases",{
          method:"POST",body:JSON.stringify({action,id,...(record?{revision,confirmed:true}:{})}),
        });
        if (action==="invite" && result.url) {
          await navigator.clipboard.writeText(result.url);
          setMessage("Private invitation copied. Share only with the approved applicant. No email was sent.");
        } else setMessage(record?"Manual action recorded.":"Payment status refreshed.");
        await load();
      } catch (e) {setMessage(e instanceof Error?e.message:"Please refresh the order.");}
      finally {setBusy(false);}
    }}>{label}</button>
  );
  const action = (label: string, op: string, id?: string, item?:Item) => (
    <button
      type="button"
      key={op}
      disabled={busy || (op === "roster" && !/^(?:[0-9]|10)$/.test(occupied))}
      onClick={async () => {
        if (acting.current) return;
        const confirmation = op === "roster"
          ? "I verified " + occupied + " existing paid clients. This excludes all applicants, administrators and unpaid holds."
          : op === "approve"
          ? "I have reviewed this applicant’s existing membership and onboarding requirements. Approving this application will reserve a coaching place for 48 hours and automatically email their private VIP payment invitation. Continue?"
          : op==="retryInvitation" ? "Retry this invitation using its original link and deadline? Check the sending status first."
          : label + "?";
        if (op!=="checkInvitation" && !window.confirm(confirmation)) return;
        acting.current=true;
        setProcessing(op);
        setBusy(true);
        setMessage("");
        try {
          const r = await coachingRequest<{ state?: string; invitation?:MailState }>(client, "/applications", {
            method: "POST",
            body: JSON.stringify({
              id, action: op,
              ...(item ? {deadline:item.deadline,revision:item.invitation?.revision} : {}),
              ...(op === "approve" ? {reviewed: true} : {}),
              ...(op === "roster" ? {verified: true, occupied: Number(occupied), revision: queue?.revision} : {}),
            }),
          });
          setMessage(
            r.state === "approved" ? r.invitation==="accepted"
              ? "Application approved. Coaching place reserved for 48 hours. VIP payment invitation accepted for delivery."
              : "Application approved and place reserved. We couldn’t confirm that the invitation email was sent. Check the delivery status before resending or sharing the private link." :
            r.invitation ? mailLabels[r.invitation]+"." :
            r.state === "review" ? "Marked for review." : "Updated.",
          );
          if (op === "roster") setOccupied("");
          await load().catch(()=>setMessage(previous=>previous+" Refresh the list for the latest status."));
        } catch (e) {
          setMessage(op==="approve"
            ? "Approval was not confirmed. Check the reservation and email status before trying again."
            : e instanceof Error ? e.message : "Could not update the application.");
          await load().catch(()=>{});
        } finally {
          acting.current=false;
          setProcessing("");
          setBusy(false);
        }
      }}
    >
      {processing===op && op==="approve" ? "Approving and emailing…" : label}
    </button>
  );
  return (
    <main className={styles.panel}>
      <Link href="/admin/vip-clients">← VIP Clients</Link>
      <h1>VIP Applications</h1>
      {queue && (
        <>

          <div className={dashboard.capacity}>
            {[
              ["Occupied", queue.counts.occupied],
              ["Reserved", queue.counts.reserved],
              ["Available", 10 - queue.counts.occupied - queue.counts.reserved]
            ].map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <VipCapacity {...queue.counts} />
          <p role="status">{message}</p>
          <nav className={dashboard.tabs}>
            {[
              ["applications", "VIP Applications"],
              ["payments", "Payments & access"],

              ["settings", "Capacity settings"]
            ].map(([key, label]) => (
              <button key={key} type="button"
                aria-pressed={tab === key}
                onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </nav>
          {tab === "applications" && (
            <section className={dashboard.section}>
              <h2>VIP Applications</h2>
              <div className={dashboard.filters}>
                {[
                  ["all", "All"],
                  ["submitted", "New"],
                  ["review", "Under review"],
                  ["approved", "Accepted"],
                  ["declined", "Declined"]
                ].map(([key, label]) => (
                  <button key={key} type="button"
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}>
                    {label} ({queue.items.filter(i =>
                      key === "all" || i.state === key).length})
                  </button>
                ))}
              </div>
          {queue.items.filter(item =>
              filter === "all" || item.state === filter
            ).map((item) => (
            <details key={item.id} className={dashboard.applicant}>
              <summary>
                {item.name} · {item.state.replaceAll("_", " ")}{" "}
                {Number(item.answers?.age) > 100 && " · onboarding review"}
              </summary>
              <p><a href={"mailto:" + item.email}>{item.email}</a></p>
                <p>Applied {date(item.created_at)}</p>
              {item.deadline && <p>Reservation deadline — {date(item.deadline)}</p>}
              {item.state==="approved" && queue.mailUnavailable && <p>Invitation status unavailable. Check before sharing.</p>}
              {item.state==="approved" && item.invitation && <>
                <p><strong>{mailLabels[item.invitation.state]}</strong></p>
                {item.invitation.retry && action("Retry invitation email","retryInvitation",item.id,item)}
                {item.invitation.state==="accepted" && action("Check delivery status","checkInvitation",item.id,item)}
              </>}
              {item.state === "approved" && purchase("invite",item.id,"Copy private payment invitation")}
              {item.state === "approved" && action("Revoke reservation", "revoke", item.id)}
              {item.answers && (
                <dl>
                  <dt>Age</dt>
                  <dd>{String(item.answers.age)}</dd>
                  {reviewAnswers(item.answers).map(({key, question, value}) => (
                    <div key={key}>
                      <dt>{question}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                  <dt>$199 monthly commitment and review consent</dt>
                  <dd>Confirmed</dd>
                    <dt>Newsletter consent</dt>
                    <dd>{item.answers.newsletterConsent === true
                      ? "Opted in"
                      : item.answers.newsletterConsent === false
                        ? "Declined" : "Not recorded"}</dd>
                </dl>
              )}
              {["submitted", "review"].includes(item.state) && (
                <>
                  {item.state === "submitted" && action("Mark for review", "review", item.id)}
                  {item.state === "review" && Number(item.answers?.age) <= 100 && queue.counts.reconciled && queue.counts.enabled &&
                    queue.counts.occupied + queue.counts.reserved < 10 && action("Approve and email invitation", "approve", item.id)}
                  {action("Decline", "decline", item.id)}
                </>
              )}
            </details>
          ))}          {queue.waiting.length > 0 && (
            <details>
              <summary>Waiting list ({queue.waiting.length})</summary>
              {queue.waiting.map((w) => <p key={w.email}>{w.name} · {w.email} · {date(w.created_at)}</p>)}
            </details>
          )}

            </section>
          )}
          {tab === "payments" && (
            <section className={dashboard.section}>
          <h2 id="payments-title">Payments and coaching onboarding</h2>
          <p>Guest purchases activate automatically after verified payment. Check Stripe to retry a pending activation or email. Older manual records still require individual review.</p>
          {!queue.orders?.some(o => o.offer === "vip") && <p>No website orders yet.</p>}
          {queue.orders?.filter(o => o.offer === "vip").map(o=>{
            const ended=!!o.end_at && Date.parse(o.end_at)<=Date.parse(queue.asOf);
            const eligible=o.state==="paid" && !!o.start_at && Date.parse(o.start_at)<=Date.parse(queue.asOf) && !ended;
            const removal=ended || ["refunded","ended"].includes(o.state);
            const automatic=o.vip_live!=null;
            const status=automatic ? (removal?"Access period ended":o.state!=="paid"?o.state:
              o.vip_sent_at?"VIP active · onboarding sent":o.vip_activated_at?"VIP active · email pending":"Activation pending") :
              o.removed_at?"Removal recorded":o.fulfilled_at?(removal?"Removal due":"Grant recorded"):
              eligible?"Grant due":o.state==="paid" && !ended?"Scheduled":"No grant recorded";
            return <details key={o.id}>
              <summary>{o.name} · {o.offer==="vip"?"VIP":"Six-Week Transformation"} · {o.state} · {status}</summary>
              <p>{o.email} · Account {o.uid||"pending verified payment"}</p>
              <p>Order {o.id} · Stripe customer {o.customer}<br/>{o.subscription || o.payment || o.session || "Awaiting Checkout"}</p>
              <p>{o.offer==="vip"?"$199 USD monthly before discounts · see Stripe invoice":"$99.50 USD once"} · {o.paid_at?"First paid "+date(o.paid_at):"Awaiting verified payment"}
                {o.cancel_at_end && " · Cancellation scheduled"}</p>
              <p>Access from {o.start_at?date(o.start_at):"verified payment"} until {o.end_at?date(o.end_at):"the end of the paid period"}</p>
              {o.fulfilled_at && <p>Grant recorded {date(o.fulfilled_at)} by {o.fulfilled_by}</p>}
              {o.removed_at && <p>Removal recorded {date(o.removed_at)} by {o.removed_by}</p>}
              {["review","failed"].includes(o.state) && <strong>Review the payment and any existing access before taking action.</strong>}
              {purchase("refresh",o.id,"Check Stripe")}
              {!automatic && eligible && !o.fulfilled_at && purchase("fulfil",o.id,"Record access granted",o.revision)}
              {removal && o.fulfilled_at && !o.removed_at && purchase("remove",o.id,"Record access removed",o.revision)}
            </details>;
          })}

            </section>
          )}

          {tab === "settings" && (
            <section className={dashboard.section}>
          <fieldset disabled={busy}>
            <legend>Verified roster</legend>
            <p>Enter the total paid roster, including verified website purchases. Exclude administrators and unpaid reservations.</p>
            {queue.counts.reconciled && <p>Client roster verified.</p>}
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
            Approval reserves a place for 48 hours. An open Stripe checkout holds its place until reconciled.
          </p>

            </section>
          )}

        </>
      )}
      {!queue && <p>{message || "Loading applications…"}</p>}
    </main>
  );
}
