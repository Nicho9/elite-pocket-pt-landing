import { controls, journeys, sectionNames, videoKinds, type Page, type Signal } from "./behaviour";
import { landingQuery } from "./landing";

export const publicPages = ["/", "/6-week-transformation", "/vip-coaching/apply", "/48-hour-analysis",
  "/vip-webinars", "/vip-webinars/post-workout-nutrition/register"] as const satisfies readonly Page[];
export const channels = ["unknown","meta","facebook","fb","instagram","ig","google","youtube","linkedin",
  "tiktok","email","newsletter","whatsapp","eppt","bing","threads","x"] as const;
export type Counts = Record<string,number>;
export type Region = "AE" | "GB";

// Send only numeric campaign/ad candidates for catalogue validation. Never forward a raw URL,
// a free-text campaign label, a referral, a click ID or a tracking token.
export function dailyTags(url: URL, region: Region) {
  const params = landingQuery(url);
  const source = params.get("utm_source")?.toLowerCase() || "";
  const number = (id: string | null) => region === "AE" && id && /^[0-9]{1,22}$/.test(id) ? id : "unknown";
  return {
    source: region === "AE" && channels.some(c => c === source) ? source : "unknown",
    campaign: number(params.get("campaign_id") || params.get("utm_campaign")),
    ad: number(params.get("ad_id")),
  };
}

const allowed = (values: readonly string[]) => "(?:" + values.join("|") + ")";
const section = allowed(sectionNames.filter(s => !/^(lesson|quiz|diary|access|confirmation)/.test(s)));
const control = allowed(controls.filter(c => !/diary|lesson|quiz/.test(c)));
const placement = section + "/" + control + "/(?:[1-9]|[1-9][0-9]|[1-4][0-9]{2}|500)";
const metric = new RegExp("^(?:view|pricingEntry|(?:section|exit)/" + section +
  "|depth/(?:25|50|75|100)|point/" + section + "/1?[0-9]/1?[0-9]|click/" + placement +
  "|video/" + placement + "/" + allowed(videoKinds) +
  "|(?:cta|start|inline|inlineSubmit)/" + allowed(journeys) + ")$");

export function validMetric(key: string) {
  return metric.test(key);
}

// This state lasts for one mounted page. The only output is unordered increments.
// Pricing is a second slice starting at the first actual view of the section.
export function pageCounters() {
  const reached = new Set<string>();
  let pricing = false;
  return (events: Signal[]) => {
    const counts: Counts = {}, prices: Counts = {};
    function tally(key: string, once = false, priceOnly = false) {
      for (const bucket of priceOnly ? [prices] : pricing ? [counts, prices] : [counts]) {
        const id = (bucket === prices ? "p/" : "") + key;
        if (once && reached.has(id)) continue;
        if (once) reached.add(id);
        bucket[key] = (bucket[key] || 0) + 1;
      }
    }
    for (const e of events) {
      const where = e.section + "/" + e.control + "/" + e.slot;
      if (e.kind === "view" || e.kind === "pricingEntry") {
        tally(e.kind, true);
      } else if (e.kind === "section" || e.kind === "exit") {
        if (e.kind === "section" && e.section === "pricing" && !pricing) {
          pricing = true;
          tally("view", true, true);
          if (reached.has("pricingEntry")) tally("pricingEntry", true, true);
          for (const d of [25,50,75,100]) if (reached.has("depth/" + d)) tally("depth/" + d, true, true);
        }
        tally(e.kind + "/" + e.section, true);
      } else if (e.kind === "depth") {
        for (const d of [25,50,75,100]) if (e.depth! >= d) tally("depth/" + d, true);
      } else if (e.kind === "click") {
        tally("click/" + where);
        if (e.x != null) tally("point/" + e.section + "/" + e.x + "/" + e.y);
      } else if (videoKinds.some(k => k === e.kind)) {
        tally("video/" + where + "/" + e.kind);
      }
      if (e.journey) {
        for (const bucket of pricing ? [counts, prices] : [counts]) {
          const prefix = bucket === prices ? "p/" : "";
          const first = reached.has(prefix + "cta/" + e.journey);
          const inline = reached.has(prefix + "inline/" + e.journey);
          const step = e.kind === "start" ? (first ? "start" : "inline") : (inline ? "inlineSubmit" : "cta");
          const key = step + "/" + e.journey;
          if (!reached.has(prefix + key)) bucket[key] = 1;
          reached.add(prefix + key);
        }
      }
    }
    return {counts,prices};
  };
}
