"use client";
import { type FormEvent, useState } from "react";
import { type Entry, type Finance, firstSwpMonth, latest, money, type Revision, swp, swpMonths } from "@/lib/admin/finance";
import { day, shift } from "@/lib/admin/dates";
import { requestReport } from "../_components/useReport";
import { type Draft, Register } from "./Register";
import s from "../_components/Dashboard.module.css";

export function Partnership({ data, refresh }: { data: Finance; refresh: () => void }) {
  const [busy, wait] = useState(false), [error, fail] = useState(""), [draft, edit] = useState<Draft>();
  const today = day(data.asOf), rows = latest(data.entries), summary = data.recurring;
  const agreements = rows.filter((r) => r.body.kind === "SWP agreement");
  const directory = data.directory || [];
  const fmt = (v: number | null) => money(v, data.target);
  const [filter, find] = useState("");
  const months = swpMonths(data.entries, data.asOf).reverse();
  async function confirmTransfer(e: FormEvent<HTMLFormElement>, month: string) {
    e.preventDefault();
    if (busy) return;
    const paid = new FormData(e.currentTarget).get("paid");
    wait(true);
    fail("");
    try {
      await requestReport("/api/admin/finance", undefined, { confirmSwp: month, paid });
      refresh();
    } catch (err) {
      fail((err as Error).message + " Refresh before retrying. Confirmed fees will not be counted twice.");
    } finally {
      wait(false);
    }
  }
  function invoice(d: Draft) {
    edit(d);
    requestAnimationFrame(() => document.getElementById("record-kind")?.focus());
  }
  async function save(e: FormEvent<HTMLFormElement>, prior?: Revision) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const val = (k: string) => String(fields.get(k) || "").trim();
    const client = val("client") || prior?.body.client;
    const user = directory.find((x) => x.id === client);
    if (!client || !user) return fail("Choose a verified app identity.");
    const b = prior?.body;
    const body: Entry = {
      supplier: swp,
      category: swp,
      client,
      reference: "swp:" + client,
      plan: user.full_name || client,
      kind: "SWP agreement",
      currency: "USD",
      status: "Estimate",
      amount: val("amount"),
      date: val("date"),
      start: "",
      end: "",
      paid: "",
      renewal: "",
      interval: "Once",
      target: "AED",
      notes: "",
      evidence: val("evidence"),
      channel: "Partnership",
      changes: b?.changes,
      cancelled: val("cancelled"),
    };
    if (val("rate")) {
      if (!val("effective") || !val("source")) return fail("Enter a rate effective date and evidence.");
      body.changes = [...b?.changes || [], {
        effective: val("effective"),
        amount: val("rate"),
        currency: "USD",
        interval: "Monthly",
        evidence: val("source"),
      }];
    }
    try {
      wait(true);
      fail("");
      await requestReport("/api/admin/finance", undefined, {
        body,
        id: prior?.id || crypto.randomUUID(),
        revision: prior?.revision || 0,
      });
      refresh();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      wait(false);
    }
  }
  function form(r?: Revision) {
    const b = r?.body;
    return (
      <form onSubmit={(e) => save(e, r)}>
        <div className={s.form}>
          {!b && (
            <label>
              Find existing user<input type="search" value={filter} onChange={(e) => find(e.target.value)} />
            </label>
          )}
          {!b?.client && (
            <label>
              App user<select name="client" required defaultValue="">
                <option value="">Select a verified user</option>
                {directory.filter((u) =>
                  !agreements.some((a) => a.body.client === u.id) &&
                  [u.full_name, u.id].join(" ").toLowerCase().includes(filter.toLowerCase())
                ).map((u) => (
                  <option value={u.id} key={u.id}>{u.full_name || "Unnamed"} · {u.id.slice(0, 8)}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Start or first confirmed date<input
              name="date"
              type="date"
              defaultValue={b?.date || today}
              required
            />
          </label>
          <label>
            Original USD per month<input
              name="amount"
              inputMode="decimal"
              defaultValue={b?.amount}
              required
            />
          </label>
          <label>
            Agreement evidence<input name="evidence" maxLength={160} defaultValue={b?.evidence} required />
          </label>
          {b && (
            <>
              <label>
                New monthly rate · USD<input name="rate" inputMode="decimal" />
              </label>
              <label>
                Rate effective<input
                  name="effective"
                  type="date"
                  min={shift(b.changes?.at(-1)?.effective || b.date, 1)}
                />
              </label>
              <label>
                New terms evidence<input name="source" maxLength={160} />
              </label>
              <label>
                Remove from recurring value from<input
                  name="cancelled"
                  type="date"
                  defaultValue={b.cancelled}
                />
              </label>
            </>
          )}
        </div>
        <p>
          Use the original fields for corrections only. End dates stop forecasts without changing app access
          or receipts.
        </p>
        <button className={s.primary} disabled={busy || !data.directory}>
          {b ? "Save agreement" : "Add SWP client"}
        </button>
      </form>
    );
  }
  return (
    <section className={s.panel}>
      <h2>{swp}</h2>
      <dl className={s.facts}>
        <div>
          <dt>Active clients</dt>
          <dd>{summary.count}</dd>
        </div>
        <div>
          <dt>Monthly value</dt>
          <dd>{fmt(summary.monthly)}</dd>
        </div>
        <div>
          <dt>Annualised</dt>
          <dd>{fmt(summary.annual)}</dd>
        </div>
        <div>
          <dt>Bank receipts · selected dates</dt>
          <dd>{data.swpPeriod?.paid == null ? "Unconfirmed" : fmt(data.swpPeriod.paid)}</dd>
        </div>
        <div>
          <dt>Expected · unpaid in selected dates</dt>
          <dd>{data.swpPeriod?.pending == null ? "None outstanding" : fmt(data.swpPeriod.pending)}</dd>
        </div>
        <div>
          <dt>Earned · selected dates</dt>
          <dd>{fmt(data.swpPeriod?.earned ?? null)}</dd>
        </div>
      </dl>
      <small>
        Current terms · {summary.fx || "FX unavailable"}{" "}
        · the full USD amount is converted once. Each month uses the active agreements and rates at
        midnight Dubai time on the first. Billings include expected fees. Cash includes confirmed receipts only.
      </small>
      {!data.directory && <p className={s.warn}>App directory unavailable. Linking disabled.</p>}
      {error && <p role="alert" className={s.error}>{error}</p>}
      {months.length > 0 && <h3 className="mt-5 font-bold">Monthly bank transfers · all months since January 2027</h3>}
      {months.map(({ start, fees, received, expected }) => (
        <div className={s.box} key={start}>
          <strong>{new Date(start).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</strong>
          <p>{fees.length} {fees.length === 1 ? "client" : "clients"} · {money(expected + received, "USD")}</p>
          {received > 0 && <p>Confirmed received · {money(received, "USD")}</p>}
          {expected > 0 && (
            <form className={s.form} onSubmit={e => confirmTransfer(e, start)}>
              <p>Expected · {money(expected, "USD")} awaiting bank confirmation</p>
              <label>Bank receipt date
                <input type="date" name="paid" defaultValue={today} max={today} required />
              </label>
              <button className={s.primary} disabled={busy}>
                Confirm {money(expected, "USD")} received
              </button>
            </form>
          )}
        </div>
      ))}
      {draft && (
        <>
          <button className={s.action} onClick={() => edit(undefined)}>Close payment</button>
          <Register key={JSON.stringify(draft.body)} draft={draft} entries={data.entries} refresh={refresh} />
        </>
      )}
      {summary.clients.sort((a, b) => Number(b.active) - Number(a.active)).map((c) => {
        const r = agreements.find((x) => x.id === c.id)!;
        const b = r.body;
        const invoices = [
          ...months.flatMap(m => m.fees.filter(x => !x.revision && x.body.agreement === c.id)),
          ...rows.filter(x => x.body.agreement === c.id && x.body.status !== "Void"),
        ];
        return (
          <details className={s.record} key={r.id}>
            <summary>
              <span>
                <b>{b.plan}</b>
                <small>
                  {c.active ? "Active" : b.date > today ? "Scheduled" : "Former"} ·{" "}
                  {b.client ? "Linked" : "Link pending"}
                </small>
              </span>
              <span>USD {c.amount} / mo</span>
              <strong>{fmt(c.value)} / mo</strong>
            </summary>
            {b.client && (
              <a href={"/admin/user/" + b.client} target="_blank" rel="noopener noreferrer">
                View linked user · {b.client.slice(0, 8)}
              </a>
            )}
            <p>Confirmed {b.date} · {b.evidence} {b.cancelled && " · stops " + b.cancelled}</p>
            {b.changes?.map((t) => <p key={t.effective}>{t.effective} · USD {t.amount} · {t.evidence}</p>)}
            <details>
              <summary>Edit rate, dates or end agreement</summary>
              {form(r)}
            </details>
            <h3>Payments and invoice history</h3>
            {!invoices.length && <p>Payment unconfirmed · no receipts or outstanding invoices recorded.</p>}
            {invoices.map((x) => (
              <p key={x.id}>
                {x.body.date} · {x.body.status === "Paid" ? "Received " + x.body.paid : "Expected"} · {x.body.currency} {x.body.amount}{" "}
                {x.revision > 0 && <button className={s.action} onClick={() => invoice({ record: x, body: x.body })}>
                  {x.body.status === "Pending" ? "Record receipt or correct fee" : "Correct payment"}
                </button>}
              </p>
            ))}
            {data.from < firstSwpMonth && <button
              className={s.action}
              onClick={() =>
                invoice({
                  body: {
                    agreement: r.id,
                    kind: "Offline income",
                    supplier: swp,
                    category: swp,
                    currency: "USD",
                    status: "Pending",
                    paid: "",
                    channel: "Manual",
                  },
                })}
            >
              Record SWP invoice or payment before January 2027
            </button>}
          </details>
        );
      })}
      <details className={s.box}>
        <summary>Add an existing user to SWP</summary>
        {form()}
      </details>
    </section>
  );
}
