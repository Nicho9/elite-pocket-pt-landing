"use client";
import { useState } from "react";
import Link from "next/link";
import { bounds, day, displayTime } from "@/lib/admin/dates";
import { type Entry, type Coverage, type Finance, type Line, coverage, money, nativeMoney, products, subtotal } from "@/lib/admin/finance";
import { useReport } from "../_components/useReport";
import { Partnership } from "./Partnership";
import { BusinessExpenses } from "./BusinessExpenses";
import { Register } from "./Register";
import s from "../_components/Dashboard.module.css";

const cards = [
  "Total Revenue",
  "Total Costs",
  "Provisional operating result",
  "Profit Margin",
  "Monthly Recurring Income",
  "Advertising ROAS",
];
const copy = [
  "Billings include full purchases and documented SWP fees due. Cash shows actual settlements. Products and channels describe the same lines.",
  "Recorded costs include actual paid and pending invoices. Meta campaign days count once. Forecasts and Meta statements stay separate.",
  "Net profit is unavailable while expenses, taxes and settlements remain incomplete.",
  "Margin requires reconciled profit and positive earned revenue. Both must cover the same period.",
  "Active monthly memberships, coaching and commercial agreements only. Annual plans, one-offs and known non-renewals are excluded.",
  "Only campaign-level Meta spend is shown. A verified conversion window and matched net revenue are missing.",
];
function originals(summary: Coverage) {
  return Object.entries(summary.originals).sort(([a], [b]) => a.localeCompare(b))
    .map(([unit, value]) => nativeMoney(value, unit)).join(" · ");
}

function basis(summary: Coverage) {
  return [
    summary.omitted ? "Partial · " + summary.omitted + " excluded" : "",
    summary.indicative ? "Indicative FX" : "",
  ].filter(Boolean).join(" · ");
}

function Evidence({ data, index }: { data: Finance; index: number }) {
  const [q, search] = useState("");
  const sides =
    ["income", "cost ad", "income cost ad", "income cost ad", "mrr ending", "ad", "settlement pending exception"][index];
  const lines = data.lines.filter((x) => sides.split(" ").includes(x.side));
  const visible = lines.filter((x) =>
    [x.category, x.key, x.note, x.channel, x.currency].join(" ").toLowerCase().includes(q.toLowerCase())
  );
  const fmt = (n: number | null) => money(n, data.target);
  function group(key: keyof Line, seed: string[] = [], rows = lines) {
    const names = [...new Set([...seed, ...rows.map((x) => String(x[key]))])];
    return (
      <dl className={s.facts}>
        {names.map((name) => {
          const subset = rows.filter((x) => x[key] === name);
          const summary = coverage(subset);
          return (
            <div key={name}>
              <dt>{name} · {subset.length} {subset.length === 1 ? "line" : "lines"}</dt>
              <dd>
                {subset.length ? fmt(subtotal(subset)) : "No records"}
                {basis(summary) && <small>{basis(summary)}</small>}
                {originals(summary) && <small className={s.origins}>{originals(summary)}</small>}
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
      {(index === 0 || index === 1 || index === 4 || index === 5) && (
        <p className={s.origins}>
          Original currencies · {originals(coverage(lines.filter((l) => l.side !== "ending"))) || "No amounts in range"}
        </p>
      )}
      {index === 5 && (
        <>
          <p>Reported spend · {fmt(data.totals.ad)}</p>
          <Link href="/admin/marketing?section=advertising">Inspect advertising →</Link>
        </>
      )}
      {index === 0 && (
        <>
          <h3>Products</h3>
          {data.swpDue != null && <p>SWP due · {fmt(data.swpDue)} included in revenue. Payment unconfirmed.</p>}
          {group("category", products)}
          <h3>Payment channels</h3>
          {group("channel", ["apple", "google", "stripe", "Manual"])}
        </>
      )}
      {index === 1 && (
        <>
          {group("category")}
          <p>Meta campaign spend · {fmt(data.totals.ad)} · included once, before settlement.</p>
        </>
      )}
      {index === 4 && (
        <>
          <h3>Current monthly arrangements</h3>
          <p>Active including ending terms {fmt(data.currentValue)} · renewal enabled {fmt(data.confirmed)} · {data.uncertain} unknown</p>
          {group("renewal")}
          <h3>Monthly recurring income by product</h3>
          {group("category", [products[0], products[2], products[6], products[5]], lines.filter((l) => l.side === "mrr"))}
        </>
      )}
      {[2, 3].includes(index) && (
        <p>
          {data.view === "Earned" ? "Earned revenue" : "Customer billings"} {fmt(data.totals.income)} less costs {fmt(data.totals.cost)} · provisional difference{" "}
          {fmt(data.totals.surplus)}
        </p>
      )}
      {index < 2 && (
        <small>
          Previous recorded subtotal · equal-length period · {data.previous} to {data.until} ·{" "}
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
              <small>{l.date || "Date unavailable"} · {l.side === "mrr" ? "monthly" : l.side}</small>
            </span>
            <span>{l.currency} {l.original || "Unavailable"}</span>
            <b>{fmt(l.amount)}</b>
          </summary>
          <p>{l.note}</p>
          {l.nativeMinor != null && <p>Original currency in this subtotal · {nativeMoney(l.nativeMinor, l.currency)}</p>}
          {l.amount == null && l.nativeMinor != null && <p>Conversion unavailable · excluded from the converted subtotal.</p>}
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
  const [receipts, setReceipts] = useState<Entry[]>([]);
  const [period, choose] = useState("Monthly"), [range, setRange] = useState(() => bounds("Monthly"));
  const [target, currency] = useState("AED"),
    [view, setView] = useState("Billings"),
    [selected, select] = useState(-1);
  const query = new URLSearchParams({
    ...range,
    target,
    view,
    ...(selected >= 0 && selected < 7 ? { detail: "1" } : {}),
    ...(selected >= 7 ? { register: "1" } : {}),
    ...(selected === 9 ? {swp:"1"}:{}),
    ...(selected === 8 ? { business: "1" } : {}),
  });
  const { data, error, retry } = useReport<Finance>(
    range.from && range.to && range.from <= range.to ? "/api/admin/finance?" + query : null,
  );
  const t = data?.totals;
  const values = [t?.income, t?.cost, t?.surplus, null, t?.mrr, null];
  const summaries = [data?.coverage.income, data?.coverage.cost, null, null, data?.coverage.mrr, null];
  const notes = [
    view === "Earned" ? "Recorded · service periods" :
      data?.swpDue != null ? "Includes SWP due · " + money(data.swpDue, target) : "Full purchases · includes annual plans",
    data?.coverage.ad.count ? "Includes Meta spend · partial" : data?.expenseRecords ?
      (view === "Earned" ? "Recognised expenses" : "Dated invoices & fees") : "Actual costs unknown",
    view === "Earned" ? "Earned less recognised costs · partial" : "Billings less dated costs · partial",
    "Requires reconciled profit",
    data && data.to !== day(data.asOf) ? "Current terms only" :
      data?.uncertain ? data.uncertain + (data.uncertain === 1 ? " renewal unknown" : " renewals unknown") : "Current recurring terms",
    "Verified attribution missing",
  ];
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
        <button className={s.primary} aria-expanded={selected === 8} onClick={() => toggle(8)}>
          Business Subscriptions & Expenses
        </button>
        <Link href="/admin/elite-band" className={s.action}>Elite Band orders</Link>
        <button className={s.action} aria-expanded={selected === 9} onClick={()=>toggle(9)}>Sunny Webster Performance</button>
        <button className={s.action} aria-expanded={selected === 7} onClick={() => toggle(7)}>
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
              <option key={x} value={x}>{x === "Monthly" ? "This Month" : x}</option>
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
      {data && selected === 9 && <Partnership data={data} refresh={retry}/>}
      {data && selected === 8 && <BusinessExpenses data={data} refresh={retry} rows={receipts} set={setReceipts}
        history={(from, to) => { choose("Custom"); setRange({ from, to }); }} />}
      {view === "Cash"
        ? (
          <button className={s.card + " w-full"} aria-expanded={selected === 6} onClick={() => toggle(6)}>
            Recorded net cash movement<strong>{money(t?.settlement ?? null, target)}</strong>
            <small>Settled entries only · payouts are separate from sales</small>
          </button>
        )
        : (
          <div className={s.cards + " " + s.financeGrid}>
            {[0, 1, 4, 2, 3, 5].map((i) => (
              <button
                className={s.card}
                key={cards[i]}
                aria-expanded={selected === i}
                onClick={() => toggle(i)}
              >
                <span>{cards[i]}</span>
                {values[i] != null ? <strong>{money(values[i], target)}</strong> : (
                  <span className={s.status}>
                    {!data && !error ? "Loading…" :
                      i === 1 && data && !data.coverage.cost.count ?
                        (data.expenseRecords ? "None in period" : "None recorded") :
                      (summaries[i] && originals(summaries[i])) || "Unavailable"}
                  </span>
                )}
                <small>{[notes[i], summaries[i] && basis(summaries[i])].filter(Boolean).join(" · ")}</small>
                {values[i] != null && !!summaries[i]?.omitted &&
                  <small>Originals · {originals(summaries[i]!)}</small>}
              </button>
            ))}
          </div>
        )}
      {data && (
        <div className={s.financeNote}>
          {data.recurring && <div className={s.row}>
            <span>SWP · {data.recurring.count} active · {money(data.recurring.monthly,target)} / mo</span>
            <span>Committed · {money(data.commitments??null,target)} / mo</span>
            {t?.mrr!=null && data.commitments!=null && <b>Projected recurring surplus · {money(t.mrr-data.commitments,target)} / mo · partial</b>}
          </div>}
          {view === "Cash" ?
            <>Only recorded cash movements. {basis(data.coverage.settlement)} {originals(data.coverage.settlement)}</> :
            <>Net profit unavailable · {data.expenseRecords ? "Check invoices against statements." : "Add actual costs in Expenses & entries."}</>}
          {data.missing.includes("Commercial intake unavailable") && " Commercial intake unavailable."}
          {!!data.missing.length && (
            <details>
              <summary>Coverage & exceptions ({data.missing.length})</summary>
              {data.missing.map((x) => <p key={x}>{x}</p>)}
            </details>
          )}
        </div>
      )}
      <div className={s.row}>
        <button className={s.action} aria-expanded={selected === 6} onClick={() => toggle(6)}>
          Reconciliation & exceptions
        </button>
        <button className={s.action} onClick={() => { select(8); window.scrollTo(0, 0); }}>
          Meta spend · {data ? (data.coverage.ad.count ? money(data.totals.ad, target) : "No spend rows in range") : "Awaiting report"}
        </button>
        <Link href="/admin/marketing?section=revenue">Payment attribution →</Link>
      </div>
      {data && selected >= 0 && selected < 8 && (selected === 7
        ? <Register entries={data.entries} refresh={retry} />
        : <Evidence key={selected} data={data} index={selected} />)}
      <details className={s.box}>
        <summary>Expense setup checklist</summary>
        <p>1. Open Business Subscriptions & Expenses to review prepared receipts. Save each confirmed entry once.</p>
        <p>2. Enter one expense per invoice with supplier, category, original currency, reference and service dates.</p>
        <p>3. Choose Once, Monthly or Annual. Match later invoices against expected renewals and confirm payment dates.</p>
        <p>4. Match Meta spend to the advertising invoice once. Mark fees included in a net payout.</p>
      </details>
      <details className={s.box}>
        <summary>Reporting conventions & exchange rates</summary>
        <p>
          Billings count verified purchases in full on the purchase date, including annual memberships. Earned amounts use actual service windows with cumulative minor-unit
          rounding. Manual dates are inclusive. Undated service periods on one-off expenses use the invoice
          date.
        </p>
        <p>
          Documented daily register rates take priority. Indicative conversions use the CBUAE USD/AED
          reference of 3.6725 and ECB EUR/USD and EUR/GBP observations from 2025, up to seven days earlier.
          Use statements to reconcile actual settlements. Amounts without a rate stay in original subtotals.
        </p>
        <p>
          FX uses the transaction date, the service start for undated earnings, the payment date for
          cash and today for recurring values. Monthly Recurring Income excludes annual plans and one-offs.
          Active SWP agreements contribute once. Unknown renewals are included and future collections can differ.
        </p>
      </details>
    </main>
  );
}
