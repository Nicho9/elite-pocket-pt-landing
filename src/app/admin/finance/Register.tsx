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
import { suppliers } from "@/lib/admin/expenses";
import { day, displayTime } from "@/lib/admin/dates";
import { requestReport } from "../_components/useReport";
import s from "../_components/Dashboard.module.css";

export type Draft = { body: Partial<Entry>; record?: Revision };
export function Register({ entries, refresh, draft }: {
  entries: Revision[];
  refresh: () => void;
  draft?: Draft;
}) {
  const [selected, select] = useState<Revision | undefined>(draft?.record);
  const [renewing, renew] = useState<Revision>();
  const [notice, notify] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [kind, choose] = useState<Entry["kind"]>(draft?.body.kind || "Expense");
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
    if (kind === "Expense" && body.category.trim().toLowerCase() === "advertising") {
      body.category = "Advertising";
    }
    const original = selected?.body || draft?.body;
    const extra = kind === "Expense"
      ? {
        changes: original?.changes,
        pauses: original?.pauses,
        contracted: body.contracted === "on",
        intermittent: body.intermittent === "on",
        cancelled: original?.cancelled ? body.cancelled : undefined,
        subscription: original?.subscription,
        cycle: original?.cycle,
        historicalTerm: body.historicalTerm === "on",
        prepaid: body.prepaid === "on",
        usage: body.usage === "on",
        otherAds: body.otherAds === "on",
        settledAED: body.status === "Paid" && body.settledAED || undefined,
      }
      : {};
    try {
      setBusy(true);
      fail("");
      const receipt = await requestReport<{ id: string; revision: number }>("/api/admin/finance", undefined, {
        id: selected?.id || crypto.randomUUID(),
        revision: selected?.revision || 0,
        body: {
          ...body,
          ...extra,
          agreement: original?.agreement,
          share: body.share ? Number(body.share) : undefined,
          netted,
          parent,
        },
      });
      form.reset();
      select(undefined);
      renew(undefined);
      choose("Expense");
      notify("Recorded. Previous revisions retained. " + receipt.id);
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
    : selected?.body || draft?.body;
  const options = kind === "Offline income"
    ? products
    : [...new Set([...categories, ...records.map((x) => x.body.category)])];
  return (
    <section className={s.panel}>
      <h2 id="expense-form">
        {draft ? draft.record ? "Correct entry" : "Review new entry" : "Financial register"}
      </h2>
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
              {kinds.filter((k) =>
                !["SWP agreement", "Collection failure"].includes(k) &&
                (!b?.agreement || k === "Offline income")
              ).map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <label>
            Supplier or source<input
              name="supplier"
              list="suppliers"
              defaultValue={b?.supplier}
              readOnly={!!b?.subscription || !!b?.agreement}
              required
              maxLength={160}
            />
          </label>
          <datalist id="suppliers">
            {[...new Set([...suppliers, ...records.map((x) => x.body.supplier)])].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </datalist>
          {kind !== "FX rate" && (
            <label>
              Category{kind === "Offline income"
                ? (
                  <select name="category" defaultValue={b?.category}>
                    {options.filter((c) =>
                      b?.agreement ? c === b.category : c !== "Sunny Webster Performance"
                    ).map((c) => <option key={c}>{c}</option>)}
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
          <datalist id="categories">
            {options.filter((c) => b?.agreement ? c === b.category : c !== "Sunny Webster Performance").map((
              c,
            ) => <option key={c}>{c}</option>)}
          </datalist>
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
          {b?.cancelled && (
            <label>
              Cancellation effective
              <input name="cancelled" type="date" min={b.date} defaultValue={b.cancelled} />
              <small>Clear only to correct an erroneous financial cancellation.</small>
            </label>
          )}
          <label>
            Service begins<input type="date" name="start" defaultValue={b?.start} />
          </label>
          <label>
            Last service day<input type="date" name="end" defaultValue={b?.end} />
          </label>
          {kind === "Expense" && (
            <>
              <label>
                Service or plan<input name="plan" defaultValue={b?.plan} maxLength={160} />
              </label>
              <label>
                Evidence source<input
                  name="evidence"
                  defaultValue={b?.evidence}
                  maxLength={160}
                  placeholder="Invoice, contract or statement"
                />
              </label>
              <label>
                Settled AED · foreign receipt only<input
                  name="settledAED"
                  defaultValue={b?.settledAED}
                  inputMode="decimal"
                  placeholder="Optional, cash view only"
                />
              </label>
            </>
          )}
          {b?.agreement && (
            <label>
              Receipt or invoice evidence<input
                name="evidence"
                required
                maxLength={160}
                defaultValue={b.evidence}
              />
            </label>
          )}
          {["Expense", "Fee", "Commission", "Supplier credit"].includes(kind) &&
            (
              <label>
                EPPT allocation %<input
                  type="number"
                  min="1"
                  max="100"
                  name="share"
                  defaultValue={b?.share}
                  placeholder="Full unless shared"
                />
              </label>
            )}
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
        {kind === "Expense" && (
          <>
            <label className={s.row}>
              <input type="checkbox" name="intermittent" defaultChecked={b?.intermittent} />{" "}
              Intermittent subscription
            </label>
            <label className={s.row}>
              <input type="checkbox" name="contracted" defaultChecked={b?.contracted} />{" "}
              Confirmed contract price · include estimate in commitments
            </label>
            <label className={s.row}>
              <input type="checkbox" name="usage" defaultChecked={b?.usage} />
              Additional usage or credits · one-off
            </label>
            <label className={s.row}>
              <input type="checkbox" name="prepaid" defaultChecked={b?.prepaid} />
              Prepaid credit · exclude from earned costs until used
            </label>
            <label className={s.row}>
              <input type="checkbox" name="historicalTerm" defaultChecked={b?.historicalTerm} />
              Prior subscription invoice · no new forecast
            </label>
            <label className={s.row}>
              <input type="checkbox" name="otherAds" defaultChecked={b?.otherAds} />
              Other advertising platform · separate evidence required
            </label>
            <small>
              Use Advertising for Meta invoices. Match the campaign service dates. Record payment on the same
              entry.
            </small>
            {b?.cycle && (
              <p>Replaces the expected charge for {b.cycle}. Leave the billing interval as Once.</p>
            )}
          </>
        )}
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
          {!draft && (selected || renewing) && (
            <button
              className={s.action}
              type="button"
              onClick={() => open()}
            >
              Cancel correction
            </button>
          )}
        </div>
      </form>
      {!draft && (
        <>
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
                  {r.body.interval !== "Once" && (
                    <span>{r.body.interval} · first renewal {r.body.renewal}</span>
                  )}
                  <strong>{r.body.currency} {r.body.amount}</strong>
                </summary>
                {!["SWP agreement", "Collection failure"].includes(r.body.kind) && (
                  <button
                    className={s.action}
                    disabled={busy}
                    onClick={() => open(r)}
                  >
                    Correct record
                  </button>
                )}
                {r.body.kind !== "Expense" && r.body.interval !== "Once" && r.body.status === "Paid" &&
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
                          <dd>{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </details>
            ))}
        </>
      )}
    </section>
  );
}
