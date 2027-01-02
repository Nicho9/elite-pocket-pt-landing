"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { bounds, displayTime } from "@/lib/admin/dates";
import { cards, vipCard, type Fields, type Member, type Report } from "@/lib/admin/membership";
import { useReport } from "./_components/useReport";
import s from "./_components/Dashboard.module.css";

function formatStatusLabel(value: string | null | undefined) {
  if (!value) {
    return "Unknown";
  }

  return value
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getStatusTone(value: string | null | undefined) {
  const status = value?.toLowerCase() || "";

  if (["active", "activated", "active_today", "active_this_week"].includes(status)) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }

  if (status.includes("trial") || status.includes("incomplete")) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }

  if (
    status.includes("inactive") ||
    status.includes("missing") ||
    status.includes("expired") ||
    status.includes("never") ||
    status.includes("no_feature")
  ) {
    return "border-red-200 bg-red-50 text-red-700";
  }

  return "border-slate-200 bg-slate-100 text-slate-600";
}

function StatusPill({ value }: { value: string | null | undefined }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold ${
        getStatusTone(
          value,
        )
      }`}
    >
      {formatStatusLabel(value)}
    </span>
  );
}

function Facts({ fields }: { fields: Fields }) {
  return (
    <dl className={s.facts}>
      {Object.entries(fields).map(([key, value]) => (
        <div key={key}>
          <dt>{key.replaceAll("_", " ").replace(/([A-Z])/g, " $1")}</dt>
          <dd>
            {value == null
              ? "Unavailable"
              : typeof value === "boolean"
              ? (value ? "Yes" : "No")
              : typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value)
              ? displayTime(value)
              : String(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
function RecordRow({ row: r, missing }: { row: Member; missing?: boolean }) {
  const p = r.profile;
  const activeBand = r.tags.includes("Stripe prepaid annual");
  return (
    <details className={s.record}>
      <summary>
        <span>
          <b>{p.full_name || p.email || "Unnamed profile"}</b>
          <small>{p.email || r.id || "No app link"}</small>
          {activeBand && <small>Stripe prepaid annual · Elite Band</small>}
        </span>
        <StatusPill value={activeBand ? "active" : String(r.order?.state || p.lifecycle_status || "unknown")} />
        {!r.order && <span className={s.badge}>{r.access ? "App access" : "No access"}</span>}
        {r.order && <span>{r.tags.join(" · ")}</span>}
        {r.ended && <time>{displayTime(r.ended)}</time>}
      </summary>
      {r.vip && (
        <div className={s.vipDetails}>
          <b>Active VIP membership</b>
          {r.vip.periods.map((period, i) => (
            <p key={i}>
              {formatStatusLabel(period.plan)} · {period.amount && period.currency
                ? period.currency + " " + period.amount : "Amount unavailable"} ·{" "}
              {period.renew ? "Renews" : "Paid through"} {displayTime(period.end)} (Dubai)
            </p>
          ))}
          <p>Personal coaching · {r.vip.designated == null
            ? "Designation unavailable" : r.vip.designated ? "Designated" : "Not designated"}</p>
        </div>
      )}
      {r.id && (
        <Link
          href={"/admin/user/" + encodeURIComponent(r.id)}
          target="_blank"
          rel="noopener"
          prefetch={false}
        >
          Open profile in new tab ↗
        </Link>
      )}
      <p className="my-2 text-sm text-slate-600">{r.tags.join(" · ")}</p>
      {r.order && <Facts fields={r.order} />}
      {!r.order && (
        <>
          {missing ? <p>Commercial history unavailable</p> : (
            <>
              <h3>Subscription evidence</h3>
              {!r.terms.length && <small>No commercial classification on file</small>}
              {r.terms.map((term, i) => <Facts key={i} fields={term} />)}
              {([["Payment history", r.payments], ["Lifecycle history", r.events]] as const).map((
                [label, rows],
              ) => (
                <details className={s.box} key={label}>
                  <summary>{label} · {rows.length}</summary>
                  {rows.map((x, i) => <Facts key={i} fields={x} />)}
                </details>
              ))}
            </>
          )}
          <details className={s.box}>
            <summary>Profile, activity, compliance and readiness</summary>
            <Facts fields={{ ...p, eligible: r.eligible }} />
          </details>
        </>
      )}
    </details>
  );
}
const quickFilters = {
  life: ["active", "trial_active", "trial_expired", "inactive"],
  activation: [
    "Activated",
    "Onboarding incomplete",
    "Missing workout profile",
    "Missing meal plan",
    "No feature usage",
  ],
  engagement: [
    "Active today",
    "Active 1–7 days",
    "Inactive 7–14 days",
    "Inactive 14–30 days",
    "Inactive over 30 days",
    "Never logged in",
  ],
  adoption: ["Workouts", "Nutrition", "Mobility", "Core & Stability"],
};
const providers = ["Apple / iOS production", "Google", "Stripe"];
const highlights = [
  ["New today", "New this week", "New this month"],
  ["Paid", "Complimentary", "Trial"],
  providers, providers, providers,
  ["Active", "Linked", "Pending fulfilment"],
  ["Confirmed ended", "Billing failure", "Returned"],
  providers,
];
const descriptions = [
  "Eligible registered identities. Onboarding dates use profile updates. Paywall drop-offs mean onboarded without access.",
  "Current access follows the app entitlement check. Tier and grant labels are supporting evidence only.",
  "Verified paid app and VIP memberships. Each person counts once, even with multiple plans.",
  "Current monthly memberships by verified product. Open a member for renewal and price.",
  "Current annual memberships by verified product. Remaining days round up.",
  "Active participants have a verified purchase and a matching 42-day access period. See All orders & guests for pending access.",
  "Paid history and a confirmed cancellation followed by expiry on the same subscription, without a return. Dates use Dubai time.",
  "Active VIP members with a verified paid subscription. Personal coaching is shown separately.",
];
type Filters = Record<string, string>;
const empty: Filters = {
  q: "",
  tag: "",
  page: "1",
  scope: "headline",
  life: "",
  activation: "",
  adoption: "",
  engagement: "",
};
export default function Members({ programme = false }: { programme?: boolean }) {
  const [card, select] = useState(programme ? 5 : -1);
  const [saved, save] = useState<Record<number, Filters>>(
    programme ? { 5: { ...empty, scope: "orders" } } : {},
  );
  const [range, setRange] = useState(() => bounds("Monthly"));
  const f = saved[card] || empty;
  const [search, edit] = useState("");
  function change(change: Filters) {
    save((old) => ({ ...old, [card]: { ...f, page: "1", ...change } }));
  }
  function open(i: number) {
    select(i);
    edit(saved[i]?.q || "");
    if (i >= 0) requestAnimationFrame(() => {
      const detail = document.getElementById("member-detail");
      detail?.focus({ preventScroll: true });
      if (window.matchMedia("(max-width: 760px)").matches) {
        detail?.scrollIntoView({ block: "start", behavior: "instant" });
      }
    });
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== f.q) save((old) => ({ ...old, [card]: { ...f, q: search, page: "1" } }));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, f, card]);
  const query = new URLSearchParams({ ...range, ...(card < 0 ? {} : { ...f, card: String(card) }) });
  const report = useReport<Report>("/api/admin/members?" + query);
  const [last, remember] = useState<Report>();
  useEffect(() => {
    if (report.data) {
      const timer = setTimeout(() => remember({ ...report.data!, rows: [] }), 0);
      return () => clearTimeout(timer);
    }
  }, [report.data]);
  const current = report.data, summary = current || last;
  function facet(tag: string) {
    const n = current?.facets[tag];
    return (
      <button key={tag} disabled={n == null} className={s.choice}
        aria-pressed={tag === f.tag}
        onClick={() => change({ tag: tag === f.tag ? "" : tag })}>
        {tag}<b>{n ?? "Unavailable"}</b>
      </button>
    );
  }
  const scopes = card === 5
    ? [["orders", "All orders & guests"]]
    : card === 6
    ? [["events", "All cancellation & loss signals"]]
    : [["eligible", "All eligible"], ["raw", "All profiles"], ["excluded", "Excluded & unmatched"]];
  return (
    <main className={s.page}>
      <header className={s.head}>
        <div>
          <h1>{programme ? "Six-week participants" : "Users"}</h1>
          <small>{summary ? "Dubai · " + displayTime(summary.asOf) : "Membership and access"}</small>
        </div>
        <button className={s.action} onClick={report.retry}>Refresh</button>
      </header>
      {report.error && (
        <p role="alert" className={s.error}>{report.error} {last && "Last successful totals shown."}</p>
      )}
      {!programme && (
        <div className={s.cards + " " + s.membershipGrid}>
          {cards.map((name, i) => {
            const count = i === 6 && !current ? undefined : summary?.counts[i];
            return (
              <button
                key={name}
                className={i === 6 ? s.card + " " + s.datedCard : s.card}
                aria-expanded={card === i}
                aria-controls={card === i ? "member-detail" : undefined}
                onClick={() => open(i === card ? -1 : i)}
              >
                <span>{name}</span>
                {count == null
                  ? <small>{current || report.error ? "Unavailable" : "Loading…"}</small>
                  : <strong>{count.toLocaleString()}</strong>}
                {i === 5 && summary && (
                  <small>
                    Active · {summary.sixWeek?.paidOrders ?? "—"} paid {summary.sixWeek?.paidOrders === 1 ? "order" : "orders"}
                  </small>
                )}
                {i === 6 && current && (
                  <small>
                    {range.from.slice(8)}{" "}
                    {new Date(range.from).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} –{" "}
                    {range.to.slice(8)}{" "}
                    {new Date(range.to).toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}
                  </small>
                )}
              </button>
            );
          })}
        </div>
      )}
      {summary?.reason && <p role="status" className={s.warn}>{summary.reason}</p>}
      {card < 0
        ? <button className={s.primary} onClick={() => open(0)}>Search user directory</button>
        : (
          <section key={card} className={s.panel} id="member-detail" tabIndex={-1}>
            <div className={s.head}>
              <h2>{cards[card]}</h2>
              {!programme && (
                <button
                  className={s.action}
                  onClick={() => {
                    document.querySelectorAll<HTMLButtonElement>("main button[aria-expanded]")[card]?.focus();
                    open(-1);
                  }}
                >
                  Close details
                </button>
              )}
            </div>
            <small>{descriptions[card]}</small>
            {card === 6 && (
              <div className={s.tools}>
                <label>
                  From<input
                    type="date"
                    value={range.from}
                    max={range.to}
                    onChange={(e) => {
                      if (e.target.value) setRange({ ...range, from: e.target.value });
                    }}
                  />
                </label>
                <label>
                  Through<input
                    type="date"
                    value={range.to}
                    min={range.from}
                    onChange={(e) => {
                      if (e.target.value) setRange({ ...range, to: e.target.value });
                    }}
                  />
                </label>
                <button onClick={() => setRange(bounds("Monthly"))}>This month</button>
                <Link href="/admin/newsletter/communications">Cancellation feedback →</Link>
              </div>
            )}
            {card === 5 && <Link href="/admin/transformations">Programme administration →</Link>}
            {current && !current.unavailable && (
              <div className={s.highlights}>{highlights[card].map(facet)}</div>
            )}
            <div className={s.tools}>
              <label>
                Search<input
                  type="search"
                  placeholder="Name or email"
                  value={search}
                  onChange={(e) => edit(e.target.value)}
                />
              </label>
              <button
                onClick={() => {
                  edit("");
                  change({ ...empty, scope: f.scope });
                }}
              >
                Clear filters
              </button>
            </div>
            <details className={s.compact}>
              <summary>Directory filters · {([["headline", "Headline records"], ...scopes].find(
                ([scope]) => scope === f.scope
              )?.[1])}{Object.keys(quickFilters).some((k) => f[k]) && " · Filtered"}</summary>
              <div className={s.tools}>
                {[["headline", "Headline records"], ...scopes].map(([scope, name]) => (
                  <button
                    key={scope}
                    aria-pressed={f.scope === scope}
                    onClick={() => {
                      change({ ...empty, scope });
                      edit("");
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {summary && (card < 5 || card === vipCard) && (
                <small>
                  {summary.raw} profiles · {summary.excluded} excluded · {summary.rawAccess}{" "}
                  entitled before exclusions
                </small>
              )}
              {card !== 5 && <div className={s.tools}>
                {Object.entries(quickFilters).map(([key, options]) => (
                  <label key={key}>
                    {key === "life" ? "Lifecycle" : formatStatusLabel(key)}
                    <select value={f[key]} onChange={(e) => change({ [key]: e.target.value })}>
                      <option value="">All</option>
                      {options.map((x) => (
                        <option
                          key={x}
                          disabled={x === "trial_active" && current?.commercialUnavailable}
                          value={x}
                        >
                          {formatStatusLabel(x)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>}
            </details>
            {current
              ? (
                <div>
                  {current.unavailable
                    ? (
                      <p role="status">
                        Records unavailable for this selection. Try another scope or refresh.
                      </p>
                    )
                    : (
                      <>
                        {current.counts[card] == null && f.scope === "headline" && (
                          <p className={s.warn}>Confirmed subset only. The full count is unavailable.</p>
                        )}
                        <details className={s.compact}>
                          <summary>Breakdown and filters{f.tag ? " · " + f.tag : ""}</summary>
                          <small>Before search and filters. Categories can overlap.</small>
                          <div className={s.stats}>
                            {Object.keys(current.facets).filter((tag) => !highlights[card].includes(tag)).map(facet)}
                          </div>
                        </details>
                        <details className={s.compact}>
                          <summary>{card === 6 ? "Confirmed ends" : "Registrations"} by month</summary>
                          <Facts fields={current.trends} />
                        </details>
                        <div className={s.head + " mt-2"}>
                          <b aria-live="polite">{current.matched} of {current.total} records</b>
                          <span className={s.tools}>
                            <button
                              disabled={current.page <= 1}
                              onClick={() => change({ page: String(current.page - 1) })}
                            >
                              Previous
                            </button>
                            <span>Page {current.page}</span>
                            <button
                              disabled={current.page * 20 >= current.matched}
                              onClick={() => change({ page: String(current.page + 1) })}
                            >
                              Next
                            </button>
                          </span>
                        </div>
                        {current.rows.length
                          ? current.rows.map((r, i) => (
                            <RecordRow
                              row={r}
                              missing={current.commercialUnavailable}
                              key={(r.order?.id || r.id) + ":" + i}
                            />
                          ))
                          : <p>No matching confirmed records.</p>}
                      </>
                    )}
                </div>
              )
              : !report.error && <p role="status">Loading records…</p>}
          </section>
        )}
    </main>
  );
}
