import { dubaiDate, lifetimeMetric, type Measurement, type Publication } from "./organic";
import { prose } from "./recommendationPresentation";

type Draft = { created_at: string; review_status: string; payload?: Record<string, unknown> };

export function todaysReel(items: Draft[], day: string) {
  const prefix = "Today's Reel | " + day + " | ";
  for (const { payload, review_status, created_at } of items) {
    const title = payload?.title;
    if (typeof title !== "string" || !title.startsWith(prefix)) continue;
    if (!Number.isFinite(Date.parse(created_at)) || dubaiDate(created_at) !== day) continue;
    // Dismissing the latest version must not resurrect an older suggestion.
    if (!["New", "Reviewed", "Accepted"].includes(review_status)) return null;
    const topic = prose(title.slice(prefix.length), "");
    const idea = prose(payload?.recommendation, "");
    const why = prose(payload?.commercial_rationale, "");
    if (!topic || !idea || !why) return null;
    return { topic, idea, why, action: prose(payload?.proposed_action, ""),
      measure: prose(payload?.success_measurement, "") };
  }
  return undefined;
}
export type ReelIdea = NonNullable<ReturnType<typeof todaysReel>>;

export function reelNumbers(post: Publication) {
  const read = (name: string, units: (string | null)[] = ["count"]) => {
    const m = lifetimeMetric(post, "posts." + name);
    if (!m || m.availability !== "available" || !units.includes(m.unit) ||
        m.value == null || !Number.isFinite(m.value) || m.value < 0 ||
        (m.unit === "count" && !Number.isSafeInteger(m.value)) ||
        m.retained || m.provenance?.stale || m.provenance?.staleSince ||
        m.provenance?.syncPending) return;
    return m;
  };
  const asOf = (m: Measurement) => Date.parse(m.source_as_of ?? m.observed_at);
  const reach = read("reach");
  const rate = (metric?: Measurement) => metric?.value != null && reach?.value &&
    asOf(metric) === asOf(reach) ? 100 * metric.value / reach.value : null;
  const skip = read("skipRate", [null, "percent"])?.value;
  const watch = read("averageWatchTime", ["milliseconds", "seconds"]);
  const likes = read("likes"), shares = read("shares");
  return {
    skip: skip != null && skip <= 100 ? skip : null,
    likes: likes?.value, likeRate: rate(likes), shares: shares?.value, shareRate: rate(shares),
    reach: reach?.value, saves: read("saves")?.value, comments: read("comments")?.value,
    seconds: watch?.value != null ? watch.value / (watch.unit === "milliseconds" ? 1000 : 1) : null,
  };
}
