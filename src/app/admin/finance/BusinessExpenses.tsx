"use client";
import { type FormEvent, useState } from "react";
import { displayTime, shift } from "@/lib/admin/dates";
import { type Business, suppliers } from "@/lib/admin/expenses";
import {
  type Entry,
  type Finance,
  latest,
  money,
  nativeMoney,
  type Revision,
  type Term,
} from "@/lib/admin/finance";
import { type Report, validDates } from "@/lib/marketing/paidAdvertising";
import { requestReport, useReport } from "../_components/useReport";
import { type Draft, Register } from "./Register";
import s from "../_components/Dashboard.module.css";

type Plan = Business["plans"][number];

function Campaigns({ from, to }: { from: string; to: string }) {
  const [campaign, setCampaign] = useState(""), [adset, setAdset] = useState("");
  const params = new URLSearchParams({ platform: "meta", period: "custom", from, to, campaign, adset });
  const { data, error, retry } = useReport<Report>(
    validDates(from, to) ? "/api/admin/marketing/advertising?" + params : null,
  );
  if (!validDates(from, to)) return <p>Select up to 366 days for the detailed Meta report.</p>;
  if (error) return <button className={s.action} onClick={retry}>Retry Meta breakdown</button>;
  if (!data) return <p role="status">Loading saved campaign report…</p>;
  return (
    <>
      <div className={s.row}>
        <b>{adset ? "Individual ads" : campaign ? "Ad sets" : "Campaigns"} · {from} – {to}</b>
        {campaign && (
          <button className={s.action} onClick={() => adset ? setAdset("") : setCampaign("")}>
            Back one level
          </button>
        )}
      </div>
      {!data.groups.length && <p>Coverage unavailable.</p>}
      {data.groups.map((g, i) => (
        <div key={i}>
          {g.sources.map((src, k) => (
            <p key={k}>
              Meta · {src.freshness} · {src.partial ? "partial" : "covered dates"} · last sync{" "}
              {displayTime(src.completed)} · {src.timezone} {src.path.join(" / ")}
            </p>
          ))}
          {g.values.spend == null && <p>No reported spend amount in range.</p>}
          {g.entities.map((e) => (
            <div key={e.id} className={s.box}>
              <div className={s.row}>
                <b>{e.name}</b>
                <strong>
                  {e.values.spend == null
                    ? "No spend reported"
                    : g.currency + " " + e.values.spend.toFixed(2)}
                </strong>
                {!adset && (
                  <button
                    className={s.action}
                    onClick={() => campaign ? setAdset(e.id) : setCampaign(e.id)}
                  >
                    {campaign ? "View ads" : "View ad sets"}
                  </button>
                )}
              </div>
              <small>
                {e.values.impressions?.toLocaleString() ?? "Unknown"} impressions ·{" "}
                {e.values.clicks ?? "Unknown"} clicks
              </small>
              {Object.entries(e.values.outcomes).map(([key, o]) => (
                <small key={key}>
                  Meta reported {o.name} · {o.value} ·{" "}
                  {o.cost == null ? "Cost unavailable" : g.currency + " " + o.cost.toFixed(2) + " each"}
                </small>
              ))}
            </div>
          ))}
        </div>
      ))}
      <small>
        Ad sets and ads explain the campaign total. Offer, first-party CPL, CAC, revenue and ROAS require a
        verified conversion link.
      </small>
    </>
  );
}

function Change({ record, plan, refresh }: { record: Revision; plan: Plan; refresh: () => void }) {
  const [error, fail] = useState(""), [busy, saving] = useState(false), [stop, cancel] = useState(false);
  const b = record.body, last = b.changes?.at(-1) || plan.term;
  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) || "").trim();
    const term: Term = {
      amount: value("amount"),
      currency: value("currency"),
      effective: value("effective"),
      renewal: value("renewal"),
      plan: value("plan"),
      discount: value("discount"),
      share: Number(value("share")) || undefined,
      evidence: value("evidence"),
      interval: value("interval") === "Annual" ? "Annual" : "Monthly",
    };
    const body = stop ? { ...b, cancelled: term.effective } : {
      ...b,
      cancelled: undefined,
      changes: [...b.changes || [], term],
      pauses: b.cancelled ? [...b.pauses || [], { stop: b.cancelled, resume: term.effective }] : b.pauses,
    };
    try {
      saving(true);
      await requestReport("/api/admin/finance", undefined, {
        id: record.id,
        revision: record.revision,
        body,
      });
      refresh();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      saving(false);
    }
  }
  return (
    <form onSubmit={update}>
      <div className={s.tools}>
        <button type="button" aria-pressed={!stop} onClick={() => cancel(false)}>
          {b.cancelled ? "Reactivate subscription" : "Change price or renewal"}
        </button>
        <button type="button" aria-pressed={stop} onClick={() => cancel(true)}>Record cancellation</button>
      </div>
      <div className={s.form} key={String(stop)}>
        <label>
          {stop ? "Stop renewals from" : "New terms effective"}
          <input
            name="effective"
            type="date"
            required
            min={stop
              ? b.date
              : shift(b.cancelled && b.cancelled > last.effective ? b.cancelled : last.effective, 1)}
            defaultValue={plan.cycles.find((c) =>
              !c.invoice && c.date > last.effective && c.date >= (plan.next || "")
            )?.date}
          />
        </label>
        {!stop && (
          <>
            <label>
              First charge if later<input name="renewal" type="date" />
            </label>
            <label>
              Plan<input name="plan" defaultValue={last.plan || b.plan} maxLength={160} />
            </label>
            <label>
              EPPT allocation %<input
                type="number"
                name="share"
                min={1}
                max={100}
                defaultValue={last.share ?? b.share ?? 100}
              />
            </label>
            <label>
              Net price<input name="amount" inputMode="decimal" required defaultValue={last.amount} />
            </label>
            <label>
              Currency<input
                name="currency"
                required
                maxLength={3}
                pattern="[A-Z]{3}"
                defaultValue={last.currency}
              />
            </label>
            <label>
              Frequency<select name="interval" defaultValue={last.interval}>
                <option>Monthly</option>
                <option>Annual</option>
              </select>
            </label>
            <label>
              Discount included<input name="discount" maxLength={100} placeholder="Optional amount or %" />
            </label>
            <label>
              Terms evidence<input name="evidence" maxLength={160} required />
            </label>
          </>
        )}
      </div>
      <p>
        {stop
          ? "Register only. Paid service and invoices remain. This cannot cancel the supplier account."
          : "This date replaces the next expected charge. Prior terms and actual invoices remain on file."}
      </p>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className={s.primary}>
        {stop ? "Save cancellation" : b.cancelled ? "Save reactivation" : "Save new terms"}
      </button>
    </form>
  );
}

type Package = { rows: Entry[]; set: (rows: Entry[]) => void };
function ReviewFile(
  { records, edit, rows, set }: Package & { records: Revision[]; edit: (d: Draft) => void },
) {
  const [error, fail] = useState(false);
  return (
    <details className={s.box} open={rows.length > 0 || undefined}>
      <summary>
        Review prepared supplier receipts {rows.length > 0 && " · " + rows.length + " loaded"}
      </summary>
      <p>Choose the local entry package. Review and save each invoice separately.</p>
      <input
        type="file"
        accept=".json"
        aria-label="Local entry package"
        onChange={async (e) => {
          const file = e.currentTarget.files?.[0];
          set([]);
          fail(false);
          if (!file) return;
          try {
            if (file.size > 500000) throw Error();
            const { entries } = JSON.parse(await file.text());
            if (
              !Array.isArray(entries) || !entries.every((b) =>
                ["Expense", "Fee", "Commission", "Supplier credit"].includes(b?.kind) &&
                Object.entries(b).every(([key, v]) =>
                  key === "share"
                    ? typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 100
                    : typeof v === "string" || typeof v === "boolean"
                ) &&
                ["supplier", "reference", "date", "amount", "currency", "category"].every((k) =>
                  typeof b[k] === "string"
                ) &&
                !b.subscription && !b.parent && !b.cancelled
              )
            ) throw Error();
            set(entries);
          } catch {
            fail(true);
          }
        }}
      />
      {error && <p role="alert">Invalid receipt file.</p>}
      {rows.map((b, i) => {
        const exists = records.some((r) =>
          r.body.status !== "Void" &&
          r.body.supplier.toLowerCase() === b.supplier.toLowerCase() &&
          r.body.reference.toLowerCase() === b.reference.toLowerCase()
        );
        return (
          <div key={i} className={s.row}>
            <span>{b.supplier} · {b.date} · {b.currency} {b.amount} · {b.reference}</span>
            <button
              disabled={exists}
              className={s.action}
              onClick={() => edit({ body: b })}
            >
              {exists ? "Already recorded" : "Review invoice"}
            </button>
          </div>
        );
      })}
    </details>
  );
}

export function BusinessExpenses(
  { data, refresh, rows, set, history }: Package & {
    data: Finance;
    refresh: () => void;
    history: (from: string, to: string) => void;
  },
) {
  const [draft, edit] = useState<Draft>(), [inspect, show] = useState(false);
  const x = data.business;
  if (!x) return <p>Expense summary unavailable. Use Expenses & entries for the register.</p>;
  const records = latest(data.entries), byId = new Map(records.map((r) => [r.id, r]));
  const fmt = (v: number | null) => money(v, data.target);
  const next = x.plans.filter((p) => p.next && p.next <= shift(x.today, 30)).sort((a, b) =>
    a.next!.localeCompare(b.next!)
  );
  const reconcile = x.plans.filter((p) =>
    p.due || p.monthly == null || p.cycles.some((c) =>
      c.different || c.invoice && byId.get(c.invoice)?.body.status === "Pending"
    ) ||
    ["Pending", "Estimate"].includes(byId.get(p.id)!.body.status)
  );
  const missing = suppliers.filter((name) =>
    !records.some((r) =>
      r.body.supplier.toLowerCase() === name.toLowerCase() &&
      r.body.kind === "Expense" && r.body.status !== "Void" && r.body.interval !== "Once"
    )
  );
  const add = (supplier = "") =>
    start({
      body: {
        supplier,
        interval: "Monthly",
        status: "Estimate",
        paid: "",
        ...(supplier === "Kling AI"
          ? { intermittent: true, category: supplier, plan: "Premier Monthly", currency: "AED" }
          : {}),
      },
    });
  const change = (r: Revision) => start({ record: r, body: r.body });
  function start(d: Draft) {
    edit(d);
    requestAnimationFrame(() => document.getElementById("record-kind")?.focus());
  }
  return (
    <section className={s.panel}>
      <div className={s.head}>
        <h2>Business Subscriptions & Expenses</h2>
        <div className={s.row}>
          <button className={s.primary} onClick={() => add()}>Add subscription</button>
          <button className={s.action} onClick={() => start({ body: {} })}>One-off expense</button>
        </div>
      </div>
      {draft && (
        <>
          <button className={s.action} onClick={() => edit(undefined)}>Close entry</button>
          <Register key={JSON.stringify(draft.body)} entries={data.entries} draft={draft} refresh={refresh} />
        </>
      )}
      <dl className={s.facts}>
        {[
          ["Committed monthly · partial", fmt(x.committed)],
          ["Projected monthly", fmt(x.monthly)],
          ["Selected dates · incurred", fmt(x.periodCost)],
          ["Selected dates · cash paid", fmt(x.paid)],
          ["Annualised", fmt(x.annual)],
          ["Incurred this month", fmt(x.actual)],
          ["Variable & one-off this month", fmt(x.variable)],
          ["Renewals · next 30 days", next.length + " scheduled"],
          ["Check subscriptions", reconcile.length + " flagged"],
        ].map(([title, value]) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <small>
        Partial coverage · expected costs use current terms and today’s FX. Incurred costs use dated invoices
        and campaign days.
        {x.omitted + x.actualMissing > 0 && " Missing FX on " + (x.omitted + x.actualMissing) + " values."}
      </small>
      {next.length > 0 && (
        <p>Due soon · {next.map((p) => byId.get(p.id)!.body.supplier + " " + p.next).join(" · ")}</p>
      )}
      {reconcile.length > 0 && (
        <p>Review · {reconcile.map((p) => byId.get(p.id)!.body.supplier).join(" · ")}</p>
      )}
      <details className={s.box}>
        <summary>Costs by category · selected dates</summary>
        <dl className={s.facts}>
          {x.groups.map((g) => (
            <div key={g.group}>
              <dt>{g.group} · {g.count} lines</dt>
              <dd>{fmt(g.total)}</dd>
            </div>
          ))}
        </dl>
        <small>
          Incurred includes campaign days and dated invoices. Cash excludes netted fees and unpaid bills.
          Projections include estimates.
        </small>
      </details>
      <h3>Advertising expenditure · Meta</h3>
      <dl className={s.facts}>
        {x.windows.map((w, i) => (
          <div key={i}>
            <dt>
              {[
                "Today",
                "This week",
                "This month",
                "This year",
                "Lifetime recorded",
                "Selected dates",
                "Previous equal period",
              ][i]}
            </dt>
            <dd>
              {w.count ? fmt(w.value) : "No spend rows"}
              <small>
                {w.count || i !== 4 ? w.start + " – " + w.end : "History unavailable"}
                {w.omitted > 0 && " · partial FX"}
              </small>
            </dd>
          </div>
        ))}
      </dl>
      <p>
        Automatic · saved campaign days only. History may be partial. Invoices confirm settlement separately.
      </p>
      {!!x.windows[4].count && x.windows[4].start < data.from && (
        <button
          className={s.action}
          onClick={() => history(x.windows[4].start, x.today)}
        >
          Show recorded history from {x.windows[4].start}
        </button>
      )}
      <button className={s.action} aria-expanded={inspect} onClick={() => show(!inspect)}>
        Campaigns, ad sets & ads
      </button>
      {inspect && <Campaigns key={data.from + data.to} from={data.from} to={data.to} />}
      <details className={s.box}>
        <summary>Match Meta statements · {x.statements.length} recorded</summary>
        <p>
          Compare each full service window in its original currency. Check partial or overlapping bills before
          treating a match as settled.
        </p>
        {x.statements.map(({ id, delta }) => {
          const r = byId.get(id)!;
          return (
            <p key={id}>
              {r.body.reference} · {r.body.status} · {r.body.start} – {r.body.end} · {delta == null
                ? "Check dates, coverage and currency"
                : "Invoice less recorded spend " + nativeMoney(delta, r.body.currency)}
              <button className={s.action} onClick={() => start({ body: r.body, record: r })}>Review</button>
            </p>
          );
        })}
        <button
          className={s.action}
          onClick={() =>
            start({ body: { supplier: "Meta", category: "Advertising", status: "Pending", paid: "" } })}
        >
          Record Meta invoice
        </button>
      </details>
      <h3>Subscription register</h3>
      {records.filter((r) => r.body.kind === "Collection failure" && r.body.status !== "Void").map(
        ({ id, body: b }) => {
          const settled = records.find((r) =>
            r.body.kind === "Expense" && r.body.status === "Paid" && r.body.supplier === b.supplier &&
            r.body.notes.includes(b.reference)
          );
          return (
            <div key={id} className={s.box}>
              <b>{b.supplier} · failed collection {b.currency} {b.amount}</b>
              <p>
                {b.date} · {settled ? "Payment recorded separately" : "Outstanding · no settlement recorded"}
                {" "}
                · contract rate unverified
              </p>
              {!settled && (
                <button
                  className={s.action}
                  onClick={() =>
                    start({
                      body: {
                        supplier: b.supplier,
                        category: b.category,
                        amount: b.amount,
                        currency: b.currency,
                        notes: "Settles " + b.reference,
                      },
                    })}
                >
                  Record verified payment
                </button>
              )}
            </div>
          );
        },
      )}
      <small>
        Unresolved supplier costs, store commissions and unallocated shared subscriptions stay outside
        verified totals.
      </small>
      {!x.plans.length && (
        <p>Set up a plan once or review prepared receipts below. Estimates never count as paid invoices.</p>
      )}
      {x.plans.map((p) => {
        const r = byId.get(p.id)!, b = r.body;
        return (
          <details className={s.record} key={r.id}>
            <summary>
              <span>
                <b>{b.supplier} · {p.term.plan || b.plan || b.category}</b>
                <small>
                  {b.intermittent ? "Intermittent" : p.term.interval === "Annual" ? "Annual" : "Fixed"} ·{" "}
                  {p.state} · {p.term.interval} · {p.next ? "Next " + p.next : "No upcoming renewal"}
                  {b.cancelled && " · stops " + b.cancelled}
                </small>
                <small>
                  {b.status === "Estimate" || p.term.effective !== b.date ? "Expected" : "Invoice basis"} ·
                  {" "}
                  {p.term.evidence} · Auto forecast / manual invoice
                </small>
              </span>
              <span>{p.term.currency} {p.term.amount}</span>
              <strong>
                {fmt(p.monthly)} / mo
              </strong>
            </summary>
            <p>
              {p.due} unmatched past renewals · {p.fx || "Original currency only"} · {b.status} {b.reference}
              {b.end && " · service through " + b.end}
            </p>
            <div className={s.row}>
              <button className={s.action} onClick={() => start({ record: r, body: b })}>
                {b.status === "Estimate" ? "Match first invoice" : "Correct original entry"}
              </button>
              <button
                className={s.action}
                onClick={() =>
                  start({
                    body: {
                      supplier: b.supplier,
                      category: b.category,
                      currency: p.term.currency,
                      plan: b.plan,
                      usage: true,
                    },
                  })}
              >
                Add usage charge
              </button>
            </div>
            {b.pauses?.map((g) => <p key={g.stop}>Inactive from {g.stop} until {g.resume}</p>)}
            <Change record={r} plan={p} refresh={refresh} />
            <h3>Terms & billing history</h3>
            <p>{b.date} · {b.currency} {b.amount} · {b.interval} · {b.status}</p>
            {b.changes?.map((t) => (
              <p key={t.effective}>
                {t.effective} · {t.currency} {t.amount} · {t.interval} {t.renewal && "from " + t.renewal} ·
                {" "}
                {t.discount} · {t.evidence}
              </p>
            ))}
            <details>
              <summary>Expected renewals & matching invoices</summary>
              {p.cycles.map((c) => {
                const actual = c.invoice && byId.get(c.invoice);
                return (
                  <div className={s.row} key={c.date}>
                    <span>{c.date} · Expected {c.term.currency} {c.term.amount}</span>
                    {actual
                      ? (
                        <button
                          className={s.action}
                          onClick={() => start({ body: actual.body, record: actual })}
                        >
                          {actual.body.status} · {actual.body.currency} {actual.body.amount}{" "}
                          {c.different && "· difference"}
                        </button>
                      )
                      : (
                        <button
                          className={s.action}
                          onClick={() =>
                            start({
                              body: {
                                subscription: r.id,
                                cycle: c.date,
                                date: c.date,
                                amount: c.term.amount,
                                currency: c.term.currency,
                                supplier: b.supplier,
                                category: b.category,
                                plan: c.term.plan || b.plan,
                                share: c.term.share ?? b.share,
                                status: "Pending",
                                paid: "",
                                interval: "Once",
                              },
                            })}
                        >
                          Match invoice · {c.date}
                        </button>
                      )}
                  </div>
                );
              })}
            </details>
          </details>
        );
      })}
      {missing.includes("Kling AI") && (
        <div className={s.box}>
          Kling AI · intermittent · Premier Monthly · price unknown{" "}
          <button className={s.action} onClick={() => add("Kling AI")}>Set up Kling AI</button>
        </div>
      )}
      <details className={s.box}>
        <summary>Supplier checklist · verify plan or usage before adding</summary>
        {missing.map((name) => (
          <button
            key={name}
            className={s.action}
            onClick={() => start({ body: { supplier: name } })}
          >
            {name}
          </button>
        ))}
      </details>
      <ReviewFile records={records} edit={start} rows={rows} set={set} />
      <details className={s.box}>
        <summary>Supplier charges & corrections</summary>
        {records.filter((r) => ["Expense", "Fee", "Commission", "Supplier credit"].includes(r.body.kind)).map(
          (r) => (
            <div key={r.id} className={s.row}>
              <span>
                {r.body.date} · {r.body.supplier} · {r.body.usage ? "Usage" : r.body.category} ·{" "}
                {r.body.currency} {r.body.amount} · {r.body.status}
              </span>
              <button
                className={s.action}
                onClick={() => change(r)}
              >
                Review revision {r.revision}
              </button>
            </div>
          ),
        )}
      </details>
    </section>
  );
}
