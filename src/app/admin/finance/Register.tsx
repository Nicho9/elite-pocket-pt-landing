"use client";
import { type FormEvent, useState } from "react";
import {
  categories,
  type Entry,
  kinds,
  latest,
  nextRenewal,
  products,
  type Revision,
} from "@/lib/admin/finance";
import { day, displayTime } from "@/lib/admin/dates";
import { requestReport } from "../_components/useReport";
import s from "../_components/Dashboard.module.css";

export function Register({ entries, refresh }: { entries: Revision[]; refresh: () => void }) {
  const [selected, select] = useState<Revision>();
  const [renewing, renew] = useState<Revision>();
  const [notice, notify] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [kind, choose] = useState<Entry["kind"]>("Expense");
  const [search, filter] = useState("");
  const records = latest(entries);
  function open(r?: Revision, next?: Revision) {
    renew(next);
    choose(r?.body.kind || next?.body.kind || "Expense");
    select(r);
    notify("");
    fail("");
    setTimeout(() => document.getElementById("record-kind")?.focus(), 0);
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const parent = renewing?.id || selected?.body.parent;
    const netted = body.netted === "on";
    if (kind === "FX rate") {
      body.paid = body.date;
      body.category = "Exchange rate";
    }
    if (kind === "Offline income") body.channel = "Manual";
    if (body.status !== "Paid") body.paid = "";
    if (body.interval === "Once") body.renewal = "";
    if (kind !== "FX rate") body.target = "AED";
    try {
      setBusy(true);
      fail("");
      await requestReport("/api/admin/finance", undefined, {
        id: selected?.id || crypto.randomUUID(),
        revision: selected?.revision || 0,
        body: { ...body, netted, parent },
      });
      form.reset();
      select(undefined);
      renew(undefined);
      choose("Expense");
      notify("Recorded. Previous revisions retained.");
      refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const prior = renewing?.body;
  const b = prior
    ? {
      ...prior,
      date: prior.renewal,
      status: "Estimate",
      paid: "",
      reference: "",
      start: "",
      end: "",
      renewal: nextRenewal(prior.renewal, prior.interval),
    }
    : selected?.body;
  const options = kind === "Offline income"
    ? products
    : [...new Set([...categories, ...records.map((x) => x.body.category)])];
  return (
    <section className={s.panel}>
      <h2>Financial register</h2>
      <small>
        Record each invoice once. Correct an estimate in place when the invoice arrives. Scheduled renewals
        stay outside actual costs.
      </small>
      {notice && <p role="status">{notice}</p>}
      <form onSubmit={save} key={selected?.id || renewing?.id || "new"}>
        {renewing && (
          <p className={s.warn}>
            Recording the next renewal. Confirm the invoice, service dates and payment before marking it paid.
          </p>
        )}
        <div className={s.form}>
          <label>
            Entry type<select
              name="kind"
              id="record-kind"
              value={kind}
              onChange={(e) => choose(e.target.value as Entry["kind"])}
            >
              {kinds.map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <label>
            Supplier or source<input
              name="supplier"
              list="suppliers"
              defaultValue={b?.supplier}
              required
              maxLength={160}
            />
          </label>
          <datalist id="suppliers">
            {[...new Set(records.map((x) => x.body.supplier))].map((x) => <option key={x}>{x}</option>)}
          </datalist>
          {kind !== "FX rate" && (
            <label>
              Category{kind === "Offline income"
                ? (
                  <select name="category" defaultValue={b?.category}>
                    {options.map((c) => <option key={c}>{c}</option>)}
                  </select>
                )
                : (
                  <input
                    name="category"
                    list="categories"
                    defaultValue={b?.category}
                    placeholder="Choose or add"
                    required
                  />
                )}
            </label>
          )}
          <datalist id="categories">{options.map((c) => <option key={c}>{c}</option>)}</datalist>
          <label>
            {kind === "FX rate" ? "Target per original unit" : "Amount"}
            <input name="amount" inputMode="decimal" required defaultValue={b?.amount} />
          </label>
          <label>
            Original currency<input
              name="currency"
              defaultValue={b?.currency || "AED"}
              pattern="[A-Z]{3}"
              maxLength={3}
              required
            />
          </label>
          {kind === "FX rate" && (
            <label>
              Convert to<select name="target" defaultValue={b?.target}>
                <option>AED</option>
                <option>USD</option>
              </select>
            </label>
          )}
          <label>
            Invoice or evidence date<input name="date" type="date" defaultValue={b?.date || day()} required />
          </label>
          <label>
            Reference or receipt<input
              name="reference"
              required
              defaultValue={b?.reference}
              placeholder="Unique for this supplier"
            />
          </label>
          <label>
            Status<select name="status" defaultValue={b?.status || "Paid"}>
              <option value="Paid">{kind === "FX rate" ? "Verified" : "Actual · paid"}</option>
              {kind !== "FX rate" && (
                <>
                  <option value="Pending">Actual · pending</option>
                  <option>Estimate</option>
                </>
              )}
              {selected && <option value="Void">Void by correction</option>}
            </select>
          </label>
          <label>
            Payment date<input type="date" name="paid" defaultValue={b?.paid ?? day()} max={day()} />
          </label>
          <label>
            Billing interval<select name="interval" defaultValue={b?.interval}>
              <option>Once</option>
              <option>Monthly</option>
              <option>Annual</option>
            </select>
          </label>
          <label>
            Next renewal<input type="date" name="renewal" defaultValue={b?.renewal} />
          </label>
          <label>
            Service begins<input type="date" name="start" defaultValue={b?.start} />
          </label>
          <label>
            Last service day<input type="date" name="end" defaultValue={b?.end} />
          </label>
          <label>
            Channel<input name="channel" defaultValue={b?.channel} placeholder="Bank, store or processor" />
          </label>
          <label>
            Notes or FX evidence<textarea
              name="notes"
              maxLength={1500}
              required={kind === "FX rate"}
              defaultValue={b?.notes}
            />
          </label>
        </div>
        {!["Offline income", "Payout", "FX rate"].includes(kind) && (
          <label className={s.row}>
            <input name="netted" type="checkbox" defaultChecked={b?.netted} />{" "}
            Already deducted from a net payout · exclude from bank movements
          </label>
        )}
        {error && <p className={s.error} role="alert">{error}</p>}
        <div className={s.row}>
          <button disabled={busy} className={s.primary}>
            {busy ? "Saving…" : selected ? "Save correction" : "Add entry"}
          </button>
          {(selected || renewing) && (
            <button className={s.action} type="button" onClick={() => open()}>Cancel correction</button>
          )}
        </div>
      </form>
      <div className={s.tools}>
        <input
          type="search"
          placeholder="Find evidence"
          aria-label="Search financial records"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
      </div>
      {!records.length && <p>No manual evidence recorded.</p>}
      {records.filter((x) => Object.values(x.body).join(" ").toLowerCase().includes(search.toLowerCase()))
        .map((r) => (
          <details key={r.id} className={s.record}>
            <summary>
              <span>
                {r.body.supplier} · {r.body.category}
                <small>{r.body.reference} · {r.body.date} · {r.body.status}</small>
              </span>
              {r.body.interval !== "Once" && <span>Scheduled · {r.body.interval} · {r.body.renewal}</span>}
              <strong>{r.body.currency} {r.body.amount}</strong>
            </summary>
            <button className={s.action} disabled={busy} onClick={() => open(r)}>Correct record</button>
            {r.body.interval !== "Once" && r.body.status === "Paid" &&
              !records.some((x) => x.body.parent === r.id && x.body.status !== "Void") &&
              (
                <button
                  type="button"
                  className={s.action}
                  disabled={busy}
                  onClick={() => open(undefined, r)}
                >
                  Record renewal · {r.body.renewal}
                </button>
              )}
            {entries.filter((x) => x.id === r.id).map((x) => (
              <div key={x.revision}>
                <h3>Revision {x.revision} · {displayTime(x.recorded)}</h3>
                <dl className={s.facts}>
                  {Object.entries(x.body).filter(([, v]) => v).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </details>
        ))}
    </section>
  );
}
