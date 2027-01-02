export const platforms = { meta: "Meta Ads", apple: "Apple Ads", google: "Google Ads" } as const;
export type Platform = keyof typeof platforms;
export const periods = {
  today: "Today",
  yesterday: "Yesterday",
  "7": "Last 7 days",
  "30": "Last 30 days",
  month: "Current month",
  previous: "Previous month",
  custom: "Custom dates",
};
export type Period = keyof typeof periods;
export type Selection = {
  platform: Platform | "all";
  period: Period;
  from: string;
  to: string;
  campaign: string;
  adset: string;
  ad: string;
};
export function validDates(from: string, to: string) {
  return [from, to].every((v) =>
    /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v
  ) && from <= to && Date.parse(to) - Date.parse(from) <= 365 * 86400000;
}
export function selection(q: URLSearchParams): Selection | null {
  const platform = q.get("platform") ?? "all", period = q.get("period") ?? "30";
  const [from, to, campaign, adset, ad] = ["from", "to", "campaign", "adset", "ad"].map((k) => q.get(k) ?? "");
  if (
    !(platform === "all" || Object.hasOwn(platforms, platform)) || !Object.hasOwn(periods, period) ||
    (period === "custom" ? !validDates(from, to) : !!(from || to)) ||
    [campaign, adset, ad].some((id) => id && !/^\d{1,32}$/.test(id)) ||
    (adset && !campaign) || (ad && !adset) || (campaign && platform === "all")
  ) return null;
  return { platform: platform as Selection["platform"], period: period as Period, from, to, campaign, adset, ad };
}
export const noDrill = { campaign: "", adset: "", ad: "" };
export function queryFor(s: Selection) {
  const q = new URLSearchParams();
  for (const [key, v] of Object.entries(s)) if (v) q.set(key, v);
  return q.toString();
}

type Stat = { action_type: string; value?: string };
type Result = { indicator: string; values: { value: string; attribution_windows: string[] | null }[] };
type Metrics = {
  spend?: string;
  impressions?: string;
  clicks?: string;
  inline_link_clicks?: string;
  reach?: string;
  frequency?: string;
  cpm?: string;
  cpc?: string;
  ctr?: string;
  attribution_setting?: string;
  actions?: Stat[];
  conversions?: Stat[];
  cost_per_action_type?: Stat[];
  cost_per_conversion?: Stat[];
  results?: Result[];
  cost_per_result?: Result[];
};
type Entity = { id: string; name: string; status: string | null; objective: string | null };
export type Observation = Entity & {
  currency: string;
  definition: string;
  day: string;
  metrics: Metrics;
  availability: Record<string, string>;
  observed: string;
  updating: boolean;
  freshness: string;
};
export type Source = {
  platform: Platform;
  account: string | null;
  timezone: string | null;
  currency: string;
  from: string | null;
  to: string | null;
  today: string | null;
  completed: string | null;
  connection: "connected" | "delayed" | "attention" | "pending" | "paused";
  freshness: "stale" | "fresh" | "unavailable";
  partial: boolean;
  active: number | null;
  grain: "campaign" | "adset" | "ad";
  path: (string | null)[];
  campaignId?: string;
  inventory: Entity[];
  rows: Observation[];
};
export type Amount = number | null;
type Outcome = { name: string; basis: string; value: number; cost: Amount; observations: number };
export type Totals = {
  spend: Amount;
  impressions: Amount;
  clicks: Amount;
  links: Amount;
  costPerLink: Amount;
  likes: Amount;
  likeSamples: number;
  goal: string | null;
  result: Outcome | null;
  visits: Amount;
  cpm: Amount;
  cpc: Amount;
  ctr: Amount;
  reach: Amount;
  frequency: Amount;
  outcomes: Record<string, Outcome>;
  samples: number;
  unsupported: string[];
};
type Daily = { day: string; values: Totals };
export type Breakdown = Entity & {
  platform: Platform;
  values: Totals;
  engagement: { name: string; value: number; observations: number }[];
  audience: { day: string; reach: Amount; frequency: Amount }[];
};
export type Summary = Omit<Source, "rows" | "inventory"> & { values: Totals };
export type Group = {
  currency: string;
  timezone: string | null;
  from: string | null;
  to: string | null;
  today: string | null;
  grain: Source["grain"];
  sources: Summary[];
  values: Totals;
  active: Amount;
  days: Daily[];
  entities: Breakdown[];
};
export type Report = { version: 1; connectedSources: Platform[]; groups: Group[] };
export const human = (s: string) => s.replace(/[_:.]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
export const number = (n: Amount) => n == null ? "—" : n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
export const money = (n: Amount, currency: string) =>
  n == null ? "—" : currency + " " + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function shortDate(s: string, year = false) {
  return new Date(s + "T00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
}
export const resultNames: Record<string, string> = {
  lead: "Leads",
  mobile_app_install: "Mobile app installs",
  omni_app_install: "App installs (all sources)",
  app_install: "App installs",
  complete_registration: "Registrations",
  submit_application: "Applications submitted",
  subscribe: "Subscriptions",
  start_trial: "Trial starts",
  contact: "Contacts",
  omni_purchase: "Purchases (all sources)",
  "offsite_conversion.fb_pixel_lead": "Website leads",
  "offsite_conversion.fb_pixel_complete_registration": "Website registrations",
  "offsite_conversion.fb_pixel_purchase": "Website purchases",
  subscribe_website: "Website subscriptions",
  submit_application_website: "Website applications",
  purchase: "Purchases",
};
