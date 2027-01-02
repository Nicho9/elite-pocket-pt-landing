import {
  type Amount,
  type Breakdown,
  type Group,
  human,
  type Observation,
  type Report,
  resultNames,
  type Source,
  type Totals,
} from "./paidAdvertising";

function numeric(raw?: string): Amount {
  if (raw == null) return null;
  if (!/^\d+(\.\d+)?$/.test(raw) || !Number.isFinite(Number(raw))) throw Error("Invalid measure");
  return Number(raw);
}
function sum(values: Amount[]): Amount {
  if (!values.length || values.includes(null)) return null;
  return values.reduce<number>((total, n) => total + n!, 0);
}
function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(item);
  }
  return groups;
}
// The ingestion contract permits 20 fractional digits. Accumulate in
// fixed-point units before converting a final total to a display number.
function units(value: string) {
  if (!/^\d+(\.\d{1,20})?$/.test(value)) throw Error("Invalid amount");
  const [whole, part = ""] = value.split(".");
  return BigInt(whole + part.padEnd(20, "0"));
}
const decimal = (value: bigint) => Number(value.toString() + "e-20");
function spend(rows: Observation[]) {
  if (!rows.length || rows.some((r) => r.metrics.spend == null)) return null;
  return decimal(rows.reduce((total, row) => total + units(row.metrics.spend!), BigInt(0)));
}
function attribution(value: string) {
  return value.replace(/(\d+)d_(click|view|ev)(?=_|\b)/g, (_, n, k) => n + "-day " + (k === "ev" ? "engaged view" : k))
    .replaceAll("_", " ");
}
const windows = (w: string[] | null) => w?.slice().sort().join(", ") || "Unspecified window";
// Exact website events from the five campaigns. The account objective (e.g.
// OUTCOME_LEADS) alone cannot distinguish an application from a registration.
const goals = [
  { id: "120251113655710619", campaign: /^(?:A )?App Access$/i,
    name: "Paid website subscriptions", indicator: "conversions:subscribe_website" },
  { id: "120251113654490619", campaign: /^(?:B )?VIP Coaching$/i,
    name: "Applications submitted", indicator: "conversions:submit_application_website" },
  { id: "120251113657100619", campaign: /^(?:C )?Six-Week Transformation$/i,
    name: "Purchases", indicator: "actions:offsite_conversion.fb_pixel_purchase" },
  { id: "120251113657160619", campaign: /^(?:D )?48-Hour (?:Nutrition and Training )?Analysis$/i,
    name: "Registrations", indicator: "actions:offsite_conversion.fb_pixel_lead" },
  { id: "120251113657200619", campaign: /^(?:E )?(?:Post-Workout Nutrition )?Webinar$/i,
    name: "Webinar registrations", indicator: "actions:offsite_conversion.fb_pixel_complete_registration" },
];
type Goal = typeof goals[number];
function campaignGoal(source: Source, id: string, name: string): Goal | null {
  if (source.platform !== "meta") return null;
  // On drill-down the row ID and name identify the child, never the campaign.
  const parent = source.grain !== "campaign";
  const campaignId = parent ? source.campaignId : id;
  const label = (parent ? source.path?.[0] : name)?.trim()
    .replace(/^EPPT\s*\|\s*(?:\d{6}\s*\|\s*)?/i, "").replace(/\s*[|–—]\s*|\s+-\s+/g, " ");
  return goals.find((g) => g.id === campaignId) ?? goals.find((g) => label && g.campaign.test(label)) ?? null;
}
function outcomes(rows: Observation[], goal: Goal | null, spend: Amount) {
  const primary = new Set<string>(), defaults = new Set<string>(), fallback = new Set<string>();
  const result: Totals["outcomes"] = {};
  const weights = new Map<string, { count: bigint; amount: bigint; missing: boolean }>();
  for (const row of rows) {
    const m = row.metrics, seen = new Set<string>();
    function add(source: "Reported result" | "Action" | "Conversion", indicator: string, window: string, value?: string, cost?: string) {
      if (value == null) return;
      const kind = indicator.replace(/^(actions|conversions):/, "");
      // Meta also uses the "onsite_conversion" namespace for likes and saves.
      // Only recognised outcome events can enter any measurement family.
      const event = source === "Action" ? "actions:" + indicator :
        source === "Conversion" ? "conversions:" + indicator : indicator;
      if (goal ? event !== goal.indicator : !Object.hasOwn(resultNames, kind)) return;
      const count = units(value);
      const key = JSON.stringify([row.definition, source, indicator, m.attribution_setting ?? null, window]);
      if (seen.has(key)) throw Error("Duplicate measurement");
      seen.add(key);
      if (source !== "Reported result") fallback.add(key);
      else if (window === "default") defaults.add(key);
      else primary.add(key);
      const basis = [
        source,
        attribution(m.attribution_setting || "Attribution unknown"),
        window === "default" ? "Default window" : attribution(window),
      ].filter(Boolean).join(" · ");
      const w = weights.get(key) ?? { count: BigInt(0), amount: BigInt(0), missing: false };
      w.count += count;
      if (count > 0 && cost == null) w.missing = true;
      if (cost != null) w.amount += count * units(cost);
      weights.set(key, w);
      result[key] ??= { name: resultNames[kind] ?? human(kind), basis, value: 0, cost: null, observations: 0 };
      result[key].observations++;
    }
    for (const r of row.availability.results ? [] : m.results ?? []) {
      for (const v of r.values ?? []) {
        const window = windows(v.attribution_windows);
        const price = m.cost_per_result?.find((c) => c.indicator === r.indicator)?.values.find((x) =>
          windows(x.attribution_windows) === window
        );
        add("Reported result", r.indicator, window, v.value, price?.value);
      }
    }
    // Keep the three families separate, even if the labels coincide.
    for (const a of row.availability.actions ? [] : m.actions ?? []) {
      add(
        "Action",
        a.action_type,
        "",
        a.value,
        m.cost_per_action_type?.find((c) => c.action_type === a.action_type)?.value,
      );
    }
    for (const a of row.availability.conversions ? [] : m.conversions ?? []) {
      add(
        "Conversion",
        a.action_type,
        "",
        a.value,
        m.cost_per_conversion?.find((c) => c.action_type === a.action_type)?.value,
      );
    }
  }
  for (const [key, w] of weights) {
    result[key].value = decimal(w.count);
    if (w.count && !w.missing) result[key].cost = decimal((w.amount + w.count / BigInt(2)) / w.count);
  }
  // Never sum an indicator with its underlying action, or different windows.
  // A measured zero also takes precedence over a secondary representation.
  const keys = defaults.size ? defaults : primary.size ? primary : fallback;
  if (!goal || keys.size !== 1) return { outcomes: result, result: null };
  const [key] = keys;
  const match = result[key];
  return {
    outcomes: result,
    result: {
      ...match,
      name: goal.name,
      cost: spend != null && match.value > 0 && match.observations === rows.length ? spend / match.value : null,
    },
  };
}

const netLike = "onsite_conversion.post_net_like";
function action(row: Observation, kind: string) {
  if (row.availability.actions) return null;
  return numeric(row.metrics.actions?.find((a) => a.action_type === kind)?.value);
}
function engagement(rows: Observation[]) {
  const isEngagement = /^(?:onsite_conversion\.)?(?:post(?:_\w+)?|page_engagement|like|comment|video_view|photo_view)$/;
  const actions = rows.flatMap((r) => r.availability.actions ? [] : r.metrics.actions ?? [])
    .filter((a) => a.value != null && isEngagement.test(a.action_type));
  return Array.from(groupBy(actions, (a) => a.action_type), ([kind, entries]) => ({
    name: human(kind.replace(/^onsite_conversion\./, "")),
    value: sum(entries.map((a) => numeric(a.value)))!,
    observations: entries.length,
  }));
}
function totals(rows: Observation[], goal: Goal | null | "mixed"): Totals {
  const single = rows.length === 1 ? rows[0].metrics : null;
  const cost = spend(rows),
    impressions = sum(rows.map((r) => numeric(r.metrics.impressions))),
    clicks = sum(rows.map((r) => numeric(r.metrics.clicks)));
  const links = sum(rows.map((r) => r.availability.inline_link_clicks ? null : numeric(r.metrics.inline_link_clicks)));
  const likes = rows.map((r) => action(r, netLike)).filter((n) => n != null);
  const unsupported = [
    ...new Set(rows.flatMap((r) => Object.keys(r.availability).filter((k) => r.availability[k] === "unsupported"))),
  ];
  function rate(field: "cpc" | "cpm" | "ctr", a: Amount, b: Amount, multiplier: number) {
    if (single?.[field] != null) return numeric(single[field]);
    return a === null || !b || unsupported.includes(field) ? null : multiplier * a / b;
  }
  return {
    samples: rows.length,
    spend: cost,
    impressions,
    clicks,
    unsupported,
    links,
    costPerLink: cost != null && links ? cost / links : null,
    likes: sum(likes),
    likeSamples: likes.length,
    visits: sum(rows.map((r) => action(r, "landing_page_view"))),
    cpm: rate("cpm", cost, impressions, 1000),
    cpc: rate("cpc", cost, clicks, 1),
    ctr: rate("ctr", clicks, impressions, 100),
    reach: numeric(single?.reach),
    frequency: numeric(single?.frequency),
    goal: goal === "mixed" ? null : goal?.name ?? null,
    ...(goal === "mixed" ? { outcomes: {}, result: null } : outcomes(rows, goal, cost)),
  };
}
function breakdown(source: Source): Breakdown[] {
  const items = groupBy(source.rows, (r) => r.id);
  const catalog = new Map(source.inventory.map((c) => [c.id, c]));
  for (const id of catalog.keys()) if (!items.has(id)) items.set(id, []);
  return Array.from(items, ([id, rows]) => {
    const { name, objective, status } = catalog.get(id) ?? rows[rows.length - 1];
    return {
      platform: source.platform,
      id,
      name,
      objective,
      status,
      values: totals(rows, campaignGoal(source, id, name)),
      engagement: engagement(rows),
      audience: rows.map((r) => ({
        day: r.day,
        reach: numeric(r.metrics.reach),
        frequency: numeric(r.metrics.frequency),
      })),
    };
  });
}
function consolidate(sources: Source[]): Group {
  const { currency, timezone, from, to, today, grain } = sources[0];
  const rows = sources.flatMap((s) => s.rows);
  const entities = sources.flatMap(breakdown);
  const campaignGoals = new Set(entities.filter((e) => e.values.samples).map((e) => e.values.goal));
  const goal = campaignGoals.size > 1 ? "mixed" : goals.find((g) => campaignGoals.has(g.name)) ?? null;
  const byDay = groupBy(rows, (r) => r.day);
  const days: Group["days"] = [];
  if (from && to) {
    for (let d = Date.parse(from); d <= Date.parse(to); d += 86400000) {
      const day = new Date(d).toISOString().slice(0, 10);
      days.push({ day, values: totals(byDay.get(day) ?? [], goal) });
    }
  }
  return {
    currency,
    timezone,
    from,
    to,
    today,
    grain,
    days,
    values: totals(rows, goal),
    active: sum(sources.map((s) => s.active)),
    sources: sources.map((s) => ({
      platform: s.platform,
      account: s.account,
      timezone: s.timezone,
      currency: s.currency,
      from: s.from,
      to: s.to,
      today: s.today,
      completed: s.completed,
      connection: s.connection,
      freshness: s.freshness,
      partial: s.partial,
      active: s.active,
      grain: s.grain,
      path: s.path,
      values: totals(s.rows, goal),
    })),
    entities: entities.sort((a, b) =>
      (b.values.spend ?? -1) - (a.values.spend ?? -1) || a.name.localeCompare(b.name)
    ),
  };
}
export function buildReport(sources: Source[]): Report {
  for (const s of sources) {
    if (
      !Array.isArray(s.rows) || !Array.isArray(s.inventory) ||
      s.rows.some((r) => r.currency !== s.currency || !s.from || !s.to || r.day < s.from || r.day > s.to)
    ) {
      throw Error("Invalid reporting scope");
    }
    s.partial ||= s.rows.some((r) => r.updating || r.freshness === "stale");
  }
  // Different reporting days, currencies and levels never share a roll-up.
  const groups = groupBy(sources, (s) => JSON.stringify([s.currency, s.timezone, s.from, s.to, s.grain]));
  return {
    version: 1,
    connectedSources: sources.map((s) => s.platform),
    groups: Array.from(groups.values(), consolidate),
  };
}
