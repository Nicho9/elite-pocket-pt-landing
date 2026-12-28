"use client";
import { useState } from "react";
import Link from "next/link";
import { bounds, day, displayTime } from "@/lib/admin/dates";
import { type Finance, type Line, money, products } from "@/lib/admin/finance";
import { useReport } from "../_components/useReport";
import { Register } from "./Register";
import s from "../_components/Dashboard.module.css";

const cards = [
  "Total Revenue",
  "Total Costs",
  "Net Profit",
  "Profit Margin",
  "Monthly Recurring Revenue",
  "Advertising ROAS",
];
const copy = [
  "Recorded sales and adjustments. Product and channel are two views of the same lines.",
  "Recorded costs include actual paid and pending invoices. Estimates and campaign spend are evidence only.",
  "Complete expense, tax and settlement evidence is missing. Recorded income less recorded costs is a provisional operating surplus.",
  "Margin requires reconciled profit and positive earned revenue. Both must cover the same period.",
  "Current recurring app and coaching terms only. Annual amounts are divided by twelve. Known non-renewals are excluded. Historical snapshots are unavailable.",
  "Only campaign-level Meta spend is shown. A verified conversion window and matched net revenue are missing.",
];
function Evidence({ data, index }: { data: Finance; index: number }) {
  const [q, search] = useState("");
  const sides =
    ["income", "cost", "income cost", "income cost", "mrr", "ad", "settlement pending exception"][index];
  const lines = data.lines.filter((x) => sides.split(" ").includes(x.side));
  const visible = lines.filter((x) =>
    [x.category, x.key, x.note, x.channel, x.currency].join(" ").toLowerCase().includes(q.toLowerCase())
  );
  const fmt = (n: number | null) => money(n, data.target);
  function group(key: keyof Line, seed: string[] = []) {
    const names = [...new Set([...seed, ...lines.map((x) => String(x[key]))])];
    return (
      <dl className={s.facts}>
        {names.map((name) => {
          const subset = lines.filter((x) => x[key] === name);
          return (
            <div key={name}>
              <dt>{name} · {subset.length} lines</dt>
              <dd>
                {!subset.length || subset.some((l) => l.amount == null)
                  ? "Unavailable"
                  : fmt(subset.reduce((n, l) => n + l.amount!, 0))}
              </dd>
            </div>
          );
        })}
      </dl>
    );
  }
  return (
    <section className={s.panel}>
      <h2>{cards[index] || "Settlement, estimate & exception evidence"}</h2>
      <p>
        {copy[index] ||
          "Payouts affect cash only. Check pending amounts and unclassified evidence against statements."}
      </p>
      {index === 5 && (
        <>
          <p>Reported spend · {fmt(data.totals.ad)}</p>
          <Link href="/admin/marketing?section=advertising">Inspect advertising →</Link>
        </>
      )}
      {index === 0 && (
        <>
          <h3>Products</h3>
          {group("category", products)}
          <h3>Payment channels</h3>
          {group("channel", ["apple", "google", "stripe", "Manual"])}
        </>
      )}
      {[1, 4].includes(index) && group("category")}
      {[2, 3].includes(index) && (
        <p>
          Recorded income {fmt(data.totals.income)} less costs {fmt(data.totals.cost)} · difference{" "}
          {fmt(data.totals.surplus)}
        </p>
      )}
      {index < 2 && (
        <small>
          Previous equal-length period · {data.previous} to {data.until} ·{" "}
          {fmt(index === 0 ? data.prior.income : data.prior.cost)}
        </small>
      )}
      <div className={s.tools}>
        <input
          type="search"
          aria-label="Search evidence"
          value={q}
          placeholder="Filter evidence"
          onChange={(e) => search(e.target.value)}
        />
        {visible.length} of {lines.length} lines
      </div>
      {!visible.length && <p>No matching evidence. Coverage is incomplete.</p>}
      {visible.map((l, i) => (
        <details key={l.key + i} className={s.record}>
          <summary>
            <span>
              {l.category} · {l.channel}
              <small>{l.date || "Date unavailable"} · {l.side}</small>
            </span>
            <span>{l.currency} {l.original || "Unavailable"}</span>
            <b>{fmt(l.amount)}</b>
          </summary>
          <p>{l.note}</p>
          <small>{l.key}</small>
          {l.start && <p>Service · {displayTime(l.start)} to {displayTime(l.end)} exclusive</p>}
          {l.fx && <p>FX · {l.fx}</p>}
        </details>
      ))}
      {index === 6 && (
        <details>
          <summary>Source coverage</summary>
          <p>
            Apple, Google and Stripe commercial transactions, live six-week orders and Meta reports. VIP
            orders without individual invoice IDs are for reconciliation only.
          </p>
          <p>
            Enter supplier invoices, other income, adjustments, documented rates and actual bank settlements
            in the register. Flag deductions already included in a net payout to keep the bank movement
            separate.
          </p>
        </details>
      )}
    </section>
  );
}
export default function FinancePage() {
  const [period, choose] = useState("Monthly"), [range, setRange] = useState(() => bounds("Monthly"));
  const [target, currency] = useState("AED"),
    [view, setView] = useState("Earned"),
    [selected, select] = useState(-1);
  const query = new URLSearchParams({
    ...range,
    target,
    view,
    ...(selected >= 0 ? { detail: "1" } : {}),
    ...(selected === 7 ? { register: "1" } : {}),
  });
  const { data, error, retry } = useReport<Finance>(
    range.from && range.to && range.from <= range.to ? "/api/admin/finance?" + query : null,
  );
  const t = data?.totals;
  const values = [t?.income, t?.cost, null, null, t?.mrr, null];
  const toggle = (i: number) => select(selected === i ? -1 : i);
  return (
    <main className={s.page}>
      <div className={s.head}>
        <div>
          <h1>Revenue & Costs</h1>
          <small>
            Dubai calendar · management figures · {data ? displayTime(data.asOf) : "Awaiting evidence"}
          </small>
        </div>
        <button className={s.primary} aria-expanded={selected === 7} onClick={() => toggle(7)}>
          Expenses & entries
        </button>
      </div>
      <div className={s.tools}>
        {["Billings", "Earned", "Cash"].map((x) => (
          <button
            aria-pressed={view === x}
            key={x}
            onClick={() => {
              setView(x);
              select(-1);
            }}
          >
            {x}
          </button>
        ))}
        <label>
          Period<select
            value={period}
            onChange={(e) => {
              choose(e.target.value);
              if (e.target.value !== "Custom") setRange(bounds(e.target.value));
            }}
          >
            {["Daily", "Weekly", "Monthly", "Quarterly", "Annual", "Custom"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          From<input
            type="date"
            max={range.to}
            value={range.from}
            onChange={(e) => {
              choose("Custom");
              setRange({ ...range, from: e.target.value });
            }}
          />
        </label>
        <label>
          Through<input
            type="date"
            min={range.from}
            max={day()}
            value={range.to}
            onChange={(e) => {
              choose("Custom");
              setRange({ ...range, to: e.target.value });
            }}
          />
        </label>
        <label>
          Display<select value={target} onChange={(e) => currency(e.target.value)}>
            <option>AED</option>
            <option>USD</option>
          </select>
        </label>
        <button onClick={retry}>Refresh</button>
      </div>
      {(!range.from || !range.to || range.from > range.to)
        ? <p className={s.error}>Select a valid reporting range.</p>
        : error
        ? <p className={s.error} role="alert">{error}</p>
        : !data && <p role="status">Loading financial evidence…</p>}
      {view === "Cash"
        ? (
          <button className={s.card + " w-full"} aria-expanded={selected === 6} onClick={() => toggle(6)}>
            Recorded net cash movement<strong>{money(t?.settlement ?? null, target)}</strong>
            <small>Settled entries only · payouts are separate from sales</small>
          </button>
        )
        : (
          <div className={s.cards}>
            {cards.map((name, i) => (
              <button
                className={s.card}
                key={name}
                aria-expanded={selected === i}
                onClick={() => toggle(i)}
              >
                <span>{name}</span>
                {values[i] == null
                  ? <small>{data || error ? "Unavailable" : "Loading…"}</small>
                  : <strong>{money(values[i]!, target)}</strong>}
                <small>
                  {[
                    "Recorded · " + view,
                    "Recorded expenses",
                    "Incomplete sources",
                    "Requires net profit",
                    "Current · partial",
                    "Attribution missing",
                  ][i]}
                </small>
              </button>
            ))}
          </div>
        )}
      <div className={s.warn}>
        Profit and margin unavailable. Missing invoices, adjustments, taxes, commissions and payout evidence.
        {view === "Earned" && t?.surplus != null && (
          <p>
            <b>Provisional operating surplus · {money(t.surplus, target)}</b>
          </p>
        )}
        {data?.missing.map((x) => <p key={x}>{x}</p>)}
      </div>
      <div className={s.row}>
        <button className={s.action} aria-expanded={selected === 6} onClick={() => toggle(6)}>
          Reconciliation & exceptions
        </button>
        <Link href="/admin/marketing?section=revenue">Payment attribution →</Link>
      </div>
      {data && selected >= 0 && (selected === 7
        ? <Register entries={data.entries} refresh={retry} />
        : <Evidence key={selected} data={data} index={selected} />)}
      <details className={s.box}>
        <summary>Reporting conventions · pending owner approval</summary>
        <p>
          Billings use purchase dates. Earned amounts use actual service windows with cumulative minor-unit
          rounding. Manual dates are inclusive. Undated service periods on one-off expenses use the invoice
          date.
        </p>
        <p>
          Only original-currency amounts or documented daily rates are used. Missing rates withhold the
          affected totals. Enter each invoice and adjustment once. Meta spend is independent evidence for
          matching advertising bills.
        </p>
      </details>
    </main>
  );
}
