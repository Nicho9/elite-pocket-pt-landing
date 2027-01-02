import { type CommercialRow, matchesCommercialFilter } from "../subscriptionCommercialReporting";
import { bounds, day } from "./dates";

export const cards = [
  "Total Users",
  "App Access",
  "Paid Users",
  "Monthly Paid",
  "Yearly Paid",
  "Six-Week Transformations",
  "Cancelled",
  "VIP Clients",
] as const;
export const vipCard = cards.indexOf("VIP Clients");
const commercialCards = [2, 3, 4, 6, vipCard];
export type Fields = Record<string, string | boolean | number | null>;
type Term = {
  id: string;
  key: string;
  product: string;
  provider: CommercialRow["provider"];
  kind: CommercialRow["kind"];
  sku: string;
  status: CommercialRow["payment_status"];
  verified: boolean;
  plan: string;
  paying: boolean;
  active: boolean;
  refund: boolean;
  start: string;
  end: string;
  renew: boolean | null;
  amount: string | null;
  currency: string;
};
type Event = { id: string; key: string; type: string; at: string; provider: string; product: string };
type Receipt = {
  id: string;
  key: string;
  product: string;
  at: string | null;
  verifiedAt: string;
  plan: string;
  kind: string;
  provider: string;
  amount: string | null;
  currency: string;
  refund: boolean;
};
type Person = {
  id: string;
  eligible: boolean;
  access: boolean;
  profile: Fields | null;
  order: string | null;
  start: string;
  end: string;
  revoked: string | null;
  tier: string;
  partner: string;
  lifting: boolean;
  status: string;
  pending: boolean;
  registered: string;
  designated?: boolean;
};
export type Snapshot = {
  commercialUnavailable?: boolean;
  bandAnnual?: Record<string, { order: string; start: string; end: string; paidAt: string; amount: number }>;
  asOf: string;
  people: Person[];
  terms: Term[];
  history: Event[];
  payments: Receipt[];
};
export type Order = {
  id: string;
  offer: string;
  uid: string | null;
  name: string;
  email: string;
  verified: boolean;
  start: string;
  end: string;
  state: string;
  paid: string;
  removed: string;
  guest: boolean;
  cancel: boolean;
  cents: number;
  fulfilled: string;
  confirmation: string;
  registered: string;
  receipt?: string;
};
export type Member = {
  id: string;
  profile: Fields;
  tags: string[];
  terms: Fields[];
  events: Fields[];
  payments: Fields[];
  order?: Fields;
  vip?: {
    designated: boolean | null;
    periods: Pick<Term, "plan" | "currency" | "amount" | "renew" | "end">[];
  };
  ended?: string;
  eligible: boolean;
  access: boolean;
};
export type Report = {
  asOf: string;
  counts: (number | null)[];
  sixWeek: { registrations: number | null; paidOrders: number } | null;
  reason?: string;
  total: number;
  matched: number;
  rows: Member[];
  facets: Record<string, number | null>;
  commercialUnavailable?: boolean;
  unavailable: boolean;
  trends: Record<string, number>;
  page: number;
  scope: string;
  excluded: number;
  raw: number;
  rawAccess: number;
};
const ms = (s: string) => Date.parse(s);
function byPerson<T extends { id: string }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const x of items) {
    const a = groups.get(x.id) ?? [];
    a.push(x);
    groups.set(x.id, a);
  }
  return groups;
}
function clean<T extends { id: string; key: string }>(x: T) {
  const copy: Fields = {};
  for (const [field, v] of Object.entries(x)) if (field !== "key" && field !== "id") copy[field] = v;
  return copy;
}
export function paid(t: Term, asOf: string) {
  return t.verified === true && t.active === true && t.paying === true && t.status === "paid" &&
    t.refund === false &&
    ["discounted", "full_price"].includes(t.kind) && ["apple", "stripe", "google"].includes(t.provider) &&
    ms(t.end) > ms(asOf) && (!t.start || ms(t.start) <= ms(asOf));
}
const featureTags: Record<string, string> = {
  has_nutrition_logs: "Nutrition",
  has_workout_logs: "Workouts",
  has_mobility_flow: "Mobility",
  has_core_stability_flow: "Core & Stability",
};
const activation: Record<string, string> = {
  activated: "Activated",
  onboarding_incomplete: "Onboarding incomplete",
  missing_workout_profile: "Missing workout profile",
  missing_meal_plan: "Missing meal plan",
  no_feature_usage: "No feature usage",
};
const engagement: Record<string, string> = {
  active_today: "Active today",
  active_this_week: "Active 1–7 days",
  inactive_7_plus: "Inactive 7–14 days",
  inactive_14_plus: "Inactive 14–30 days",
  inactive_30_plus: "Inactive over 30 days",
  never_logged_in: "Never logged in",
};
export const facets = [
  [
    "New today",
    "New this week",
    "New this month",
    "New in 7 days",
    "New in 30 days",
    "Onboarded · updated today",
    "Onboarded · updated in 7 days",
    "Onboarded · updated in 30 days",
    "Paywall drop-offs",
    ...Object.values(activation),
    ...Object.values(engagement),
    "Inactive 7+ days",
    "Inactive 14+ days",
    "Active in 7 days",
    ...Object.values(featureTags),
  ],
  [
    "Paid",
    "Complimentary",
    "VIP tier",
    "Partnership",
    "Lifting Zone",
    "Trial",
    "Voucher",
    "Six-week",
    "Manual or legacy · unconfirmed",
    "Unclassified store access",
    "Unknown reason",
    "Active status",
    "No current payment",
    "Payment without access",
  ],
  [
    "Apple / iOS production",
    "Google",
    "Stripe",
    "Monthly",
    "Annual",
    "Both intervals",
    "Discounted",
    "Full price",
    "Renewal unknown",
    "Pending cancellation",
    "Refund history",
    "Payment without access",
    "Unknown plan",
  ],
  [
    "Active",
    "Awaiting start",
    "Awaiting activation",
    "Activation expired",
    "Guest",
    "Linked",
    "Unmatched",
    "Pending fulfilment",
    "Paid",
    "Programme elapsed",
    "Cancelled",
    "Refunded",
    "Payment review",
    "Unpaid",
    "Later app payment",
    "Later VIP payment",
  ],
  [
    "Confirmed ended",
    "Pending cancellation",
    "Cancel at period end",
    "Expired",
    "Billing failure",
    "Refund history",
    "Involuntary risk",
    "Unknown termination",
    "Returned",
    "Cancellation recorded",
  ],
];
export function membership(data: Snapshot, orders: Order[] | null, q: URLSearchParams): Report {
  const now = ms(data.asOf), today = day(now), card = Number(q.get("card") ?? -1);
  const scope = q.get("scope") || "headline";
  const from = q.get("from") || bounds("Monthly", today).from, to = q.get("to") || today;
  const T = byPerson(data.terms), E = byPerson(data.history), P = byPerson(data.payments);
  const sets: Member[][] = cards.map(() => []),
    all: Member[] = [],
    excluded: Member[] = [],
    loss: Member[] = [];
  const linked = new Map<string, Person[]>(),
    people = new Map<string, Member>(),
    peopleById = new Map(data.people.map((p) => [p.id, p]));
  const missing = data.commercialUnavailable === true;
  const unknownPaid = data.terms.some((t) =>
    paid(t, data.asOf) && t.product === "unknown" && peopleById.get(t.id)?.eligible
  );
  for (const p of data.people) {
    if (p.order) linked.set(p.order, [...(linked.get(p.order) || []), p]);
    const profile = p.profile ?? {},
      terms = T.get(p.id) ?? [],
      events = E.get(p.id) ?? [],
      payments = P.get(p.id) ?? [];
    const subscriptions = terms.filter((t) => t.product === "app" || t.product === "vip");
    const live = subscriptions.filter((t) => paid(t, data.asOf));
    // A paid legacy app plan can carry VIP access. A coaching designation alone cannot prove payment.
    const vip = live.length > 0 && p.tier === "vip" && p.status === "active" && p.access;
    const commercial = subscriptions.filter((t) => t.verified).map((t) => ({
      provider: t.provider,
      kind: t.kind,
      payment_status: t.status,
      environment: "Production",
      user_id: p.id,
      paying: paid(t, data.asOf),
      active_period: t.active && ms(t.end) > now,
    }));
    const tags = new Set<string>();
    const add = (name: string, yes: unknown) => {
      if (yes) tags.add(name);
    };
    // Prepaid passes belong to Yearly Paid only. They have no recurring billing or renewal lifecycle.
    const band = !missing && p.access && data.bandAnnual?.[p.id];
    const showBand = card === 4 && band;
    const monthly = live.some((t) => t.plan === "monthly"), annual = live.some((t) => t.plan === "annual");
    const paidHere = live.length > 0 || !!showBand;
    add("Paid", paidHere);
    add("Monthly", monthly);
    add("Annual", annual || showBand);
    add("Both intervals", monthly && (annual || showBand));
    add("Stripe", showBand);
    add("Stripe prepaid annual", showBand);
    add("Unknown plan", live.some((t) => !["monthly", "annual"].includes(t.plan)));
    for (
      const [label, key] of Object.entries({
        "Apple / iOS production": "apple_subscribers",
        Google: "google_subscribers",
        Stripe: "stripe_subscribers",
        Discounted: "discounted_subscribers",
        "Full price": "full_price_subscribers",
        Voucher: "free_vouchers",
        "Unclassified store access": "unclassified_subscriptions",
      })
    ) add(label, matchesCommercialFilter(commercial, key));
    add(
      "Trial",
      matchesCommercialFilter(commercial, "active_trials") ||
        p.access && ["trial", "trialing"].includes(p.status),
    );
    add("VIP tier", p.tier === "vip");
    add("Complimentary", ["complimentary", "swp"].includes(p.tier));
    add("Partnership", p.partner === "partner");
    add("Lifting Zone", p.lifting || p.partner === "lifting_zone");
    add("Six-week", p.order && !p.revoked && ms(p.start) <= now && ms(p.end) > now);
    add("Unknown reason", p.access && !tags.size);
    add("Active status", p.status === "active");
    add("No current payment", !missing && p.access && !paidHere);
    add("Manual or legacy · unconfirmed", !missing && p.access && !paidHere && p.status === "active");
    add("Payment without access", !p.access && live.length);
    add("Renewal unknown", live.some((t) => t.renew == null));
    add("Pending cancellation", live.some((t) => t.renew === false) || p.pending);
    add("Cancel at period end", p.pending);
    add("Refund history", payments.some((x) => x.refund) || subscriptions.some((x) => x.refund));
    const subscriptionKeys = new Set(subscriptions.map((t) => t.provider + ":" + t.key));
    const timeline = events.filter((e) => subscriptionKeys.has(e.provider + ":" + e.key)).sort((a, b) =>
      ms(b.at) - ms(a.at)
    );
    const last = timeline.find((e) => e.type === "expiration");
    const later = (type: string) => timeline.some((e) => e.type === type && last && ms(e.at) > ms(last.at));
    const returned = !!last && (live.length > 0 || later("purchase") || later("renewal"));
    add("Expired", last);
    add("Returned", returned);
    add("Cancellation recorded", timeline.some((e) => e.type === "cancellation"));
    add("Billing failure", timeline.some((e) => e.type === "billing_failure"));
    let ended: string | undefined;
    if (last && !returned && ms(last.at) <= now) {
      const before = timeline.filter((e) =>
        e.provider === last.provider && e.key === last.key && ms(e.at) <= ms(last.at) &&
        e.type !== "expiration"
      );
      const cancel = before.find((e) => e.type === "cancellation");
      const failure = before[0]?.type === "billing_failure";
      const evidence = payments.some((r) =>
        r.provider === last.provider && r.key === last.key && r.refund === false && Number(r.amount) > 0 &&
        ["discounted", "full_price"].includes(r.kind) && ms(r.at || r.verifiedAt) <= ms(last.at)
      );
      const effective = subscriptions.find((t) => t.provider === last.provider && t.key === last.key);
      if (
        cancel && before[0] === cancel && evidence && effective && !effective.refund &&
        ms(effective.end) <= now &&
        !subscriptions.some((t) => t.paying && !t.refund && ms(t.end) > ms(last.at)) && !terms.some((t) =>
          t.product === "unknown" && paid(t, data.asOf)
        )
      ) {
        ended = last.at;
        tags.add("Confirmed ended");
      } else tags.add(failure ? "Involuntary risk" : "Unknown termination");
    }
    if (p.registered) {
      const d = day(p.registered);
      add("New today", d === today);
      add("New this week", d >= bounds("Weekly", today).from);
      add("New this month", d >= bounds("Monthly", today).from);
      for (const n of [7, 30]) add("New in " + n + " days", now - ms(p.registered) < n * 86400000);
    }
    if (profile.updated_date && profile.onboarding_completed) {
      add("Onboarded · updated today", day(String(profile.updated_date)) === today);
      for (const n of [7, 30]) {
        add("Onboarded · updated in " + n + " days", now - ms(String(profile.updated_date)) < n * 86400000);
      }
    }
    add("Paywall drop-offs", profile.onboarding_completed && !p.access);
    for (const [field, label] of Object.entries(featureTags)) add(label, profile[field]);
    for (
      const label of [
        activation[String(profile.activation_status)],
        engagement[String(profile.engagement_status)],
      ]
    ) if (label) tags.add(label);
    add(
      "Inactive 7+ days",
      ["inactive_7_plus", "inactive_14_plus", "inactive_30_plus"].includes(String(profile.engagement_status)),
    );
    add(
      "Inactive 14+ days",
      ["inactive_14_plus", "inactive_30_plus"].includes(String(profile.engagement_status)),
    );
    add("Onboarding incomplete", profile.onboarding_completed === false);
    add("Missing workout profile", profile.has_workout_profile === false);
    add("Missing meal plan", profile.has_meal_plan === false);
    add("No feature usage", Object.keys(featureTags).every((k) => profile[k] === false));
    add("Active in 7 days", tags.has("Active today") || tags.has("Active 1–7 days"));
    const member: Member = {
      id: p.id,
      profile,
      tags: [...tags],
      eligible: p.eligible,
      access: p.access,
      ended,
      terms: terms.map((t) => ({
        ...clean(t),
        remainingDays: Math.max(0, Math.ceil((ms(t.end) - now) / 86400000)),
      })),
      events: events.map(clean),
      payments: payments.map(clean),
    };
    if (showBand) {
      member.terms.unshift({
        ...showBand, product: "Elite Band", provider: "stripe", plan: "annual", billing: "Prepaid",
        status: "paid", verified: true, currency: "USD",
        remainingDays: Math.ceil((ms(showBand.end) - now) / 86400000),
      });
    }
    all.push(member);
    people.set(p.id, member);
    if (!p.eligible || ms(p.registered) > now) {
      excluded.push(member);
      continue;
    }
    sets[0].push(member);
    if (p.access) sets[1].push(member);
    if (live.length) sets[2].push(member);
    if (monthly) sets[3].push(member);
    if (annual || band) sets[4].push(member);
    if (vip) {
      if (card === vipCard && scope === "headline") {
        member.vip = {
          designated: p.designated ?? null,
          periods: live.map(({ plan, currency, amount, renew, end }) => ({ plan, currency, amount, renew, end })),
        };
      }
      sets[vipCard].push(member);
    }
    if (ended && day(ended) >= from && day(ended) <= to) sets[6].push(member);
    if (facets[4].some((label) => tags.has(label))) loss.push(member);
  }
  let unresolved = !orders, paidOrders = 0;
  const roster: Member[] = [], unique = new Set<string>();
  // Intake may include guests. Purchases are orders, active participants are distinct accounts.
  const bookings = new Map(orders?.filter((o) => o.offer === "challenge").map((o) => [o.id, o]));
  for (const booking of bookings.values()) {
    let o = booking;
    const links = linked.get(o.id) ?? [], id = o.uid || links[0]?.id || "", p = peopleById.get(id);
    const match = !!p && links.length <= 1 && (!links.length || links[0].id === id);
    const tags = new Set<string>([match ? "Linked" : "Unmatched"]);
    if (o.guest) tags.add("Guest");
    const paidOrder = o.verified && o.state === "paid" && !o.removed && ms(o.paid) <= now;
    if (paidOrder) paidOrders++;
    const revoked = p?.order === o.id && p.revoked;
    // Paid guest orders without dates use the window on the exact linked app order.
    const onLogin = o.guest && !o.uid && o.start === null && o.end === null;
    if (onLogin && match && p?.order === o.id) o = { ...booking, start: p.start, end: p.end };
    const validWindow = ms(o.end) - ms(o.start) === 42 * 86400000;
    const granted = match && p?.order === o.id && !revoked &&
      ms(p.start) === ms(o.start) && ms(p.end) === ms(o.end);
    const inWindow = validWindow && ms(o.start) <= now && now < ms(o.end);
    const active = paidOrder && granted && inWindow && p.access;
    if (paidOrder) tags.add("Paid");
    if (o.state === "refunded") tags.add("Refunded");
    else if (o.removed || revoked || ["cancelled", "ended"].includes(o.state)) tags.add("Cancelled");
    else if (onLogin && paidOrder && !links.length) {
      tags.add(now < ms(o.paid) + 168 * 3600000 ? "Awaiting activation" : "Activation expired");
    } else if (o.state === "review" || o.state === "paid" && (!paidOrder || !validWindow)) {
      tags.add("Payment review");
      if (o.state === "paid") unresolved = true;
    } else if (!paidOrder) tags.add("Unpaid");
    else if (active) tags.add("Active");
    else if (!inWindow) tags.add(ms(o.start) > now ? "Awaiting start" : "Programme elapsed");
    if (paidOrder && validWindow && !revoked && now < ms(o.end) && (!granted || (inWindow && !p?.access))) {
      tags.add("Pending fulfilment");
    }
    if (match && paidOrder) {
      for (const r of P.get(id) ?? []) {
        if (
          r.at && ms(r.at) > ms(o.paid) && Number(r.amount) > 0 && !r.refund &&
          ["app", "vip"].includes(r.product)
        ) tags.add(r.product === "vip" ? "Later VIP payment" : "Later app payment");
      }
    }
    const m = match ? people.get(id) : undefined;
    const row: Member = {
      id: m?.id || "",
      eligible: !!m?.eligible,
      access: !!m?.access,
      profile: m?.profile ?? { full_name: o.name, email: o.email },
      order: { ...o },
      tags: [...tags],
      terms: [],
      events: [],
      payments: [],
    };
    roster.push(row);
    if (paidOrder && inWindow && !match && (o.fulfilled || links.length)) unresolved = true;
    if (active && match && !unique.has(id)) {
      sets[5].push(row);
      unique.add(id);
    }
  }
  for (const p of data.people) {
    if (
      p.order && !p.revoked && ms(p.start) <= now && ms(p.end) > now &&
      !bookings.has(p.order)
    ) unresolved = true;
  }
  const counts = sets.map((rows, i) =>
    i === 5 && unresolved || (missing || unknownPaid) && commercialCards.includes(i) ? null : rows.length
  );
  const records = card < 0
    ? []
    : scope === "orders" && card === 5
    ? roster
    : scope === "events" && card === 6
    ? loss
    : scope === "excluded"
    ? excluded
    : scope === "raw"
    ? all
    : scope === "eligible"
    ? sets[0]
    : sets[card];
  const labels = facets[card === 0 ? 0 : card === 1 ? 1 : card === 5 ? 3 : card === 6 ? 4 : 2];
  const unavailable = (!orders && card === 5) ||
    (missing && commercialCards.includes(card) && ["headline", "events"].includes(scope));
  const trends: Record<string, number> = {};
  for (const r of records) {
    const at = card === 6 ? r.ended : card === 5 ? r.order?.registered : r.profile.created_date;
    if (at) {
      const month = day(String(at)).slice(0, 7);
      trends[month] = (trends[month] || 0) + 1;
    }
  }
  const term = q.get("q")?.trim().toLowerCase() || "";
  const filtered = records.filter((r) =>
    (!term ||
      [r.profile.email, r.profile.full_name, r.id, r.order?.email, r.order?.name].some((s) =>
        String(s || "").toLowerCase().includes(term)
      )) &&
    ["tag", "adoption", "engagement", "activation"].every((k) => !q.get(k) || r.tags.includes(q.get(k)!)) &&
    (!q.get("life") ||
      (q.get("life") === "trial_active"
        ? r.tags.includes("Trial")
        : r.profile.lifecycle_status === q.get("life")))
  );
  const page = Math.min(
    Math.ceil(filtered.length / 20) || 1,
    Math.max(1, Math.floor(Number(q.get("page"))) || 1),
  );
  return {
    asOf: data.asOf,
    counts,
    // Intake rows can include guests and repeat purchases. Only counts[5] deduplicates participants.
    sixWeek: orders ? {
      registrations: [...bookings.values()].every((o) => ms(o.registered) <= now) ? bookings.size : null,
      paidOrders,
    } : null,
    scope,
    raw: all.length,
    excluded: excluded.length,
    rawAccess: all.filter((x) => x.access).length,
    commercialUnavailable: missing,
    unavailable,
    reason: [
      missing
        ? "Commercial reporting unavailable. Payment classifications and histories are incomplete."
        : "",
      unresolved ? "Six-week identity, window or payment evidence incomplete. Review all orders." : "",
      unknownPaid ? "Unresolved recurring product. Paid coverage incomplete." : "",
    ].filter(Boolean).join(" "),
    facets: Object.fromEntries(
      labels.map((
        label,
      ) => [
        label,
        unavailable ||
          missing &&
            (card !== 0 && card !== 1 ||
              [
                "Paid",
                "Trial",
                "Voucher",
                "Unclassified store access",
                "No current payment",
                "Payment without access",
                "Manual or legacy · unconfirmed",
              ].includes(label))
          ? null
          : records.filter((r) => r.tags.includes(label)).length,
      ]),
    ),
    trends,
    total: records.length,
    matched: filtered.length,
    rows: filtered.slice((page - 1) * 20, page * 20),
    page,
  };
}
