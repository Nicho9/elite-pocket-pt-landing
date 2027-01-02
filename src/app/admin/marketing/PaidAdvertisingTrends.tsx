import { useId, useState } from "react";
import { type Amount, type Group, money, number, shortDate } from "../../../lib/marketing/paidAdvertising";

const metrics = {
  spend: "Spend",
  impressions: "Impressions",
  clicks: "All clicks",
  likes: "Net post likes",
  results: "Meta-reported results",
  ctr: "CTR",
  links: "Link clicks",
  visits: "Landing page views",
};
type Metric = keyof typeof metrics;

export default function PaidAdvertisingTrends({ group: g }: { group: Group }) {
  const [metric, setMetric] = useState<Metric>("spend");
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const data = g.days.map(({ day, values: v }) => ({
    day,
    n: metric === "results"
      ? (v.result?.observations === v.samples ? v.result.value : null)
      : v[metric],
  }));
  const max = Math.max(0, ...data.map((d) => d.n ?? 0));
  const unit = 10 ** Math.floor(Math.log10(max || 1));
  const ceiling = Math.ceil((max || 1) / unit * 2) * unit / 2;
  const x = (i: number) => data.length === 1 ? 50 : 100 * i / (data.length - 1);
  const y = (n: number) => 100 - n / ceiling * 96;
  const label = (n: Amount) =>
    n === null ? "Unavailable" : metric === "spend" ? money(n, g.currency) : number(n) + (metric === "ctr" ? "%" : "");
  const ticks = [...new Set([0, Math.round((data.length - 1) / 2), data.length - 1])];
  const hit = hover === null ? null : data[hover];
  // Break the line on absent observations. Only provider zeroes touch the baseline.
  const lines: string[] = [];
  data.forEach(({ n }, i) => {
    if (n === null) return;
    const p = x(i) * 6 + "," + y(n) * 2;
    if (data[i - 1]?.n == null) lines.push("M" + p);
    else lines[lines.length - 1] += " L" + p;
  });
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold tracking-tight">Daily performance</h3>
        <select
          aria-label="Trend metric"
          value={metric}
          onChange={(e) => setMetric(e.target.value as Metric)}
          className="max-w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-sm font-medium"
        >
          {Object.entries(metrics).filter(([k]) => k !== "results" || g.values.goal).map(([k, l]) => (
            <option key={k} value={k}>{k === "results" ? "Meta · " + g.values.goal : l}{k === "spend" ? " (" + g.currency + ")" : ""}</option>
          ))}
        </select>
      </div>
      {!lines.length
        ? <p className="my-14 text-sm text-slate-500">No daily measurements for this selection.</p>
        : (
          <div className="mt-5 mb-7 mr-4 ml-12">
            <div
              role="slider"
              tabIndex={0}
              aria-label={"Daily " + metrics[metric]}
              aria-valuemin={1}
              aria-valuemax={data.length}
              aria-valuenow={(hover ?? 0) + 1}
              aria-valuetext={shortDate((hit ?? data[0]).day) + ", " + label((hit ?? data[0]).n)}
              onKeyDown={(e) => {
                if (["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(e.key)) {
                  e.preventDefault();
                  setHover(
                    e.key === "Escape"
                      ? null
                      : e.key === "Home"
                      ? 0
                      : e.key === "End"
                      ? data.length - 1
                      : Math.max(0, Math.min(data.length - 1, (hover ?? 0) + (e.key === "ArrowRight" ? 1 : -1))),
                  );
                }
              }}
              onFocus={() => setHover(0)}
              onBlur={() => setHover(null)}
              onPointerMove={(e) => {
                const b = e.currentTarget.getBoundingClientRect();
                setHover(Math.round(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * (data.length - 1)));
              }}
              onPointerDown={(e) => {
                const b = e.currentTarget.getBoundingClientRect();
                setHover(Math.round((e.clientX - b.left) / b.width * (data.length - 1)));
              }}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") setHover(null);
              }}
              className="relative h-40 cursor-crosshair touch-pan-y text-[11px] text-slate-500 focus-visible:outline-blue-600 md:h-48"
            >
              {[0, 1, 2, 3, 4].map((t) => (
                <div
                  key={t}
                  style={{ top: y(ceiling * t / 4) + "%" }}
                  className="absolute inset-x-0 border-t border-dashed border-slate-200"
                >
                  <span className="absolute right-full mr-2 -translate-y-1/2">
                    {(ceiling * t / 4).toLocaleString("en-GB", { notation: "compact", maximumSignificantDigits: 3 })}
                    {metric === "ctr" ? "%" : ""}
                  </span>
                </div>
              ))}
              <svg
                className="absolute inset-0 h-full w-full overflow-visible"
                viewBox="0 0 600 200"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop stopColor="#2563eb" stopOpacity=".22" />
                    <stop offset="1" stopColor="#2563eb" stopOpacity=".01" />
                  </linearGradient>
                </defs>
                {lines.map((line, i) => {
                  const start = line.slice(1).split(",")[0], end = line.slice(line.lastIndexOf("L") + 1).split(",")[0];
                  return (
                    <g key={i}>
                      {line.includes("L") && (
                        <path d={line + " L" + end + ",200 L" + start + ",200 Z"} fill={"url(#" + id + ")"} />
                      )}
                      <path
                        d={line + " l0.001,0"}
                        fill="none"
                        stroke="#2563eb"
                        strokeWidth="2.6"
                        vectorEffect="non-scaling-stroke"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })}
              </svg>
              {ticks.map((i, j) => (
                <span
                  className="absolute top-full mt-2 whitespace-nowrap"
                  key={i}
                  style={{
                    left: x(i) + "%",
                    transform: j === 0 && ticks.length > 1
                      ? "none"
                      : j === ticks.length - 1 && ticks.length > 1
                      ? "translateX(-100%)"
                      : "translateX(-50%)",
                  }}
                >
                  {shortDate(data[i].day)}
                </span>
              ))}
              {hit && hover !== null && (
                <div
                  className="pointer-events-none absolute inset-y-0 border-l border-blue-400"
                  style={{ left: x(hover) + "%" }}
                >
                  {hit.n !== null && (
                    <span
                      className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600"
                      style={{ top: y(hit.n) + "%" }}
                    />
                  )}
                  <div
                    className={"absolute top-2 rounded-lg bg-slate-900 px-3 py-2 text-xs whitespace-nowrap text-white shadow-sm " +
                      (x(hover) > 50 ? "right-2" : "left-2")}
                  >
                    {shortDate(hit.day)}
                    <strong className="mt-1 block">{label(hit.n)}</strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
    </section>
  );
}
