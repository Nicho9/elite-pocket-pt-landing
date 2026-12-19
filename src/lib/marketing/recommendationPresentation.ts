// Only return display values. Saved reports can contain unrelated rows, identifiers
// and diagnostic text, even when the cited value is an ordinary business metric.
type Row = Record<string, unknown>;
const row = (value: unknown): Row => value && typeof value === "object" ? value as Row : {};
const lookup = (labels: Record<string, string>, key: unknown) =>
  typeof key === "string" && Object.hasOwn(labels, key) ? labels[key] : "";

const time = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" });
const dubai = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Dubai" });
const utc = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const timestamp = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? Date.parse(value) : NaN;
function date(value: unknown, format = dubai) {
  const ms = timestamp(value);
  return Number.isFinite(ms) ? format.format(ms) : "";
}
export const submitted = (value: unknown) => date(value, time);
export function count(value: unknown) {
  const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number >= 0 ? number.toLocaleString("en-GB") : "—";
}

function range(from: unknown, to: unknown, format = dubai, exclusive = false) {
  const start = timestamp(from), end = timestamp(to) - (exclusive ? 1 : 0);
  return Number.isFinite(start) && Number.isFinite(end) && end >= start ? format.formatRange(start, end) : "";
}

// Apply the same checks to every authored field, including titles and campaign
// subjects. Keep readable sentences without quoting embedded report fragments.
const identifiers = /[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}|[a-f\d]{24,}|_|\w\.[a-z]|\/\w+\/|(?:^|\s)\/[a-z]/i;
const diagnostics = /\b(?:sqlstate|uuid|json|rpc|traceback|stack trace|exception|debug|diagnostics?|error|undefined|supabase|postgres|schema version|unauthorized|internal server error|https?|API response)\b|\w+\(\)|["']\s*:/i;
function readable(sentence: string) {
  const words = sentence.replace(/\b(?:YouTube|LinkedIn|TikTok|WhatsApp|iPhone|iPad|iOS|PayPal|AppStore|GooglePlay)\b/g, "");
  return !identifiers.test(words) && !diagnostics.test(words) && !/[a-z][A-Z][a-z]|[\\<>`}|\]]/.test(words);
}
export function prose(value: unknown, fallback: string) {
  if (typeof value !== "string") return fallback;
  const plain = value.normalize("NFKC").replace(/[\u200B-\u200F\uFEFF]/g, "").split(/[{\[]/, 1)[0];
  return plain.split(/\n+|(?<=[.!?])\s+/).filter(readable).join(" ").replace(/\s+/g, " ").trim() || fallback;
}

const labels: Record<string, string> = {
  registered: "Registered accounts", with_access: "Accounts with access", paying: "Paying accounts", excluded: "Excluded accounts",
  unique_contacts: "Unique contacts", without_app_accounts: "Contacts without accounts", all_newsletter_contacts: "Newsletter contacts",
  lead_only: "Newsletter leads only", registrations: "Registrations", accounts_with_access: "Accounts with access",
  paying_customers: "Paying customers", contacts: "Contacts", app_accounts: "App accounts",
  customers: "Customers", transactions: "Transactions", verified_purchase_value: "Verified purchase value",
  purchase_count: "Archived purchases", purchase_value_at_archival: "Archived purchase value",
  unknown_monetary_values: "Unknown purchase values", unknown_refund_status: "Unknown refund status",
  transactions_marked_refunded: "Refunded transactions", verified_transaction_value: "Verified payment value",
  verified_payment_transactions: "Verified payments", unavailable_value_transactions: "Payments without a value",
  zero_value_transactions: "Zero-value payments", non_payment_transactions: "Non-payment transactions",
  attribution_window_days: "Attribution window", enabled: "Tracking enabled", net_revenue_available: "Net revenue available",
  first_ever_purchase_guaranteed: "First purchase verified", archived_values_refund_adjusted_after_expiry: "Later refunds included",
  recorded_touchpoints: "Recorded touchpoints", observed_sessions: "Observed sessions", unique_leads: "Unique leads",
  newsletter_leads: "Newsletter leads", webinar_leads: "Webinar leads", apple_store_clicks: "App Store clicks",
  google_play_clicks: "Google Play clicks", likely_app_registrations: "Likely app registrations",
  confirmed_paying_customers: "Confirmed paying customers", likely_paying_customers: "Likely paying customers",
  unattributed_paying_customers: "Unattributed paying customers",
  total: "Campaign audience", eligible: "Eligible recipients", excludedAtApproval: "Excluded at approval",
  queued: "Queued emails", pending: "Pending emails", processing: "Emails being processed", retrying: "Emails awaiting retry",
  uncertain: "Unconfirmed emails", sent: "Emails sent", accepted: "Emails accepted", delivered: "Emails delivered",
  deferred: "Deferred emails", failed: "Failed emails", bounced: "Bounces", complained: "Spam complaints",
  suppressed: "Suppressed emails", unsubscribed: "Unsubscribes", cancelled: "Cancelled emails", completed: "Completed emails",
  opened: "Recipients with opens", clicked: "Recipients with clicks", openEvents: "Recorded opens", clickEvents: "Recorded clicks",
  appStoreClicks: "App Store clicks", googlePlayClicks: "Google Play clicks", appleFounder20Clicks: "Apple offer clicks",
  completionPercent: "Campaign completion", legacy: "Legacy campaign",
  recorded_registrations: "Recorded registrations", identifiable_registrants: "Identifiable registrants",
  progress_records: "Progress records", server_participants: "Recorded participants", server_completions: "Recorded completions",
  is_published: "Published", clients: "Registered clients", appointments: "Appointments", assessments: "Assessments",
  reports_approved: "Approved reports", reports_released: "Released reports", reports_delivered: "Delivered reports",
  subsequent_app_registrations: "Later app registrations", subsequent_registrations_currently_paying: "Later registrations now paying",
  visitors: "Website visitors", pageviews: "Page views", period_days: "Reporting period",
  views: "Views", impressions: "Impressions", reach: "Reach", likes: "Likes", comments: "Comments", shares: "Shares",
  saves: "Saves", clicks: "Clicks", engagement: "Engagements", follows: "Follows", replays: "Replays",
  page_media_view: "Media views", page_video_views: "Video views", page_follows: "Page follows",
  follower_count: "Followers", following_count: "Accounts followed", likes_count: "Likes", video_count: "Videos",
  averageWatchTime: "Average watch time", totalWatchTime: "Total watch time", page_video_view_time: "Video watch time",
  estimatedMinutesWatched: "Estimated watch time", averageViewDuration: "Average view duration",
};
const sections: Record<string, string> = {
  commercial: "Commercial performance", acquisition: "Customer acquisition", newsletter: "Newsletter",
  webinars: "Webinars", consultations: "Consultations", traffic: "Website traffic", organic_social: "Organic social", paid_advertising: "Paid advertising",
};
const measures: Record<string, string> = {
  paying: "Eligible accounts with a current paying subscription. This is a count of accounts, independent of the number of payments.",
  registered: "Eligible registered app accounts, including those without current access.",
  with_access: "Accounts with current app access, including eligible non-paying accounts.",
  unique_contacts: "Distinct recorded contacts across the business, including people without an app account.",
  observed_sessions: "Sessions recorded with consent during the tracking period. Visitors who declined tracking are excluded.",
  verified_payment_transactions: "Verified historical payment transactions. A customer may have made several payments.",
  delivered: "Messages with a confirmed delivery. Delivery alone does not show that a recipient read the email.",
  opened: "Recipients with at least one recorded open. Privacy tools can register opens automatically.",
  clicked: "Recipients with at least one recorded link click. Automated link checks can also register clicks.",
  openEvents: "All recorded opens, including repeats and activity from privacy tools.",
  clickEvents: "All recorded link clicks, including repeats and automated checks.",
  recorded_registrations: "Recorded registrations for this webinar. Registration alone does not confirm attendance.",
  server_participants: "Distinct participants with recorded webinar activity. Browser-only viewing is excluded.",
  server_completions: "Recorded webinar completions. Viewing without a saved completion is excluded.",
  appointments: "Consultation appointments for eligible registered clients. A client can have several appointments.",
  follower_count: "Followers reported for this account at the time of measurement.",
};
const definitions: Record<string, string> = {
  commercial: "Account counts reflect current eligibility. Historical payments and purchases attributed to acquisition are measured separately.",
  acquisition: "The tracking funnel covers consented activity. Confirmed, likely and unattributed outcomes are counted separately.",
  newsletter: "Campaign totals are cumulative. Delivery differs from acceptance. Automated activity can contribute to recorded opens and clicks.",
  webinars: "Registrations, participants and completions are separate measures of recorded webinar activity.",
  consultations: "Counts cover registered clients with verified email. Later registrations can overlap with paying accounts.",
  traffic: "The reporting period covers completed UTC days. Website visitors and tracked marketing sessions are separate measures.",
  paid_advertising: "Meta reports results using its attribution settings. Results can overlap and do not confirm paying customers.",
  organic_social: "The connected account supplied this measurement. Snapshots and overlapping periods are kept separate.",
};

function money(value: unknown, currency: unknown) {
  // Decimal strings are already in major units. Preserve their precision and currency.
  if (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value)) return "";
  const [whole, fraction = ""] = value.split(".");
  const code = typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? currency : "";
  const places = code ? new Intl.NumberFormat("en-GB", { style: "currency", currency: code }).resolvedOptions().minimumFractionDigits : 0;
  const decimal = fraction.padEnd(places ?? 0, "0");
  const amount = BigInt(whole).toLocaleString("en-GB") + (decimal ? "." + decimal : "");
  return code ? code + " " + amount : amount + " (currency unavailable)";
}

const units = { count: "", percent: "%", seconds: " sec", minutes: " min", milliseconds: " ms", provider_ratio: " (ratio)" };
const platform = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok", linkedin: "LinkedIn" };
const sources = { ...platform, webinar: "Webinar", newsletter: "Newsletter", email: "Email", organic_social: "Organic social", paid_advertising: "Paid advertising",
  consultation: "Consultation", website: "Website", direct: "Direct", referral: "Referral", paid_social: "Paid social" };
const categories = { confirmed: "Confirmed", candidate: "Likely", unattributed: "Unattributed",
  first_observed_purchase: "First observed purchase", returning_customer: "Returning customer",
  not_refunded: "No recorded refund", refunded: "Refunded", unknown: "Refund status unknown" };
const appointment = { booked: "Booked", completed: "Completed", cancelled: "Cancelled", no_show: "Missed", scheduled: "Scheduled", pending: "Pending" };

export function presentEvidence(input: unknown) {
  const evidence = row(input), source = row(evidence.source), data = row(source.data);
  const parts = typeof evidence.metric_path === "string" ? evidence.metric_path.split("/").slice(4) : [];
  const [group, index] = parts;
  const key = parts.at(-1) ?? "";
  const record = row(row(data[group])[index]);
  const section = lookup(sections, evidence.section);
  const context: string[] = [];
  const value = evidence.value;
  let definition = lookup(measures, key) || lookup(definitions, evidence.section);
  let label = lookup(labels, key);
  let unit = key === "completionPercent" ? "%" : ["period_days", "attribution_window_days"].includes(key) ? " days" : "";
  let period = "";
  let amount = "";

  if (group === "monetary_metrics" || group === "archived_campaign_metrics" || group === "currencies") {
    if (["verified_purchase_value", "verified_transaction_value", "purchase_value_at_archival"].includes(key)) {
      amount = money(value, record.currency);
      definition = group === "archived_campaign_metrics" ? "Purchase value at archival excludes later refund adjustments."
        : "Verified values are shown in their original currency before any adjustment for refunds. They do not measure net revenue.";
    } else if (typeof record.currency === "string" && /^[A-Z]{3}$/.test(record.currency)) context.push(record.currency);
    if (typeof record.reporting_month === "string" && /^\d{4}-\d\d/.test(record.reporting_month)) {
      const ms = timestamp(record.reporting_month.slice(0, 7) + "-01");
      if (Number.isFinite(ms)) period = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(ms);
    }
    const verified = range(record.first_verified_at, record.last_verified_at);
    if (verified) context.push("Payments verified " + verified);
  }
  if (group === "newsletter" && key === "accepted") label = "Accepted newsletter contacts";
  if (group === "appointment_statuses") label = (lookup(appointment, key) || "Recorded") + " appointments";
  if (group === "channel_performance" || group === "acquisition_sources") context.push(lookup(sources, record.channel ?? record.source));
  if (["customer_metrics", "monetary_metrics", "campaign_metrics"].includes(group)) {
    context.push(lookup(categories, record.acquisition_classification), lookup(categories, record.attribution_status), lookup(categories, record.refund_status));
  }

  if (evidence.section === "newsletter") {
    const campaign = row(data[group]);
    context.push(prose(campaign.subject, ""));
    if (date(campaign.sent_date)) period = "Sent " + date(campaign.sent_date);
    if (campaign.legacy === true) {
      context.push("Legacy campaign. Sent counts reflect sender acknowledgement.");
      if (key === "delivered") label = "";
    }
  }
  if (group === "webinars") context.push(prose(record.title, ""));
  if (evidence.section === "traffic") {
    const window = row(data.reporting_period);
    const day = row(row(row(data.daily).data)[parts[2]]).timestamp;
    // The traffic report ends at the start of the next UTC day. A saved
    // end-of-day timestamp also stays on its correct calendar date.
    const dates = group === "daily" ? date(day, utc) : range(window.since, window.until, utc, true);
    if (dates) period = dates + " UTC";
    else if (count(data.period_days) !== "—") period = count(data.period_days) + " days";
    if (key === "visitors") definition = "Visitors recorded by website analytics during this period. One visitor can view several pages.";
    if (key === "pageviews") definition = "Total page views recorded during the period, including repeat views.";
  }
  const requested = row(source.requested_period);
  const selection = range(requested.from, requested.to, dubai, requested.end_exclusive === true);
  if (selection) {
    period = selection + " Dubai";
    context.push("Requested dates. Coverage begins when tracking starts.");
  }
  if (group === "metrics" && evidence.section === "paid_advertising") {
    label = lookup({
      spend: "Advertising spend", impressions: "Impressions", clicks: "All clicks", link_clicks: "Link clicks",
      landing_page_views: "Landing page views", reach: "Daily reach", frequency: "Daily frequency",
      cpc: "Cost per click", cpm: "Cost per 1,000 impressions", ctr: "Click-through rate",
      active_campaigns_now: "Active campaigns", reported_count: "Reported results", cost_per_result: "Cost per result",
    }, record.name);
    const category = prose(record.category, "");
    if (category && record.name === "reported_count") label = category;
    if (category && record.name === "cost_per_result") label += " · " + category;
    if (label && typeof value === "string" && /^\d+(\.\d+)?$/.test(value)) {
      const [whole, decimals] = value.split(".");
      amount = record.unit === "currency" ? money(value, data.currency)
        : BigInt(whole).toLocaleString("en-GB") + (decimals ? "." + decimals : "") + (record.unit === "percent" ? "%" : "");
    }
    const dates = range(data.from, data.to, utc);
    const zone = data.timezone === "Asia/Dubai" ? "Dubai" : "account time";
    period = record.name === "active_campaigns_now" ? "At report time" : dates ? dates + " " + zone : "";
    const coverage = row(data.coverage);
    context.push("Meta Ads", prose(data.campaign_name, ""), prose(data.adset_name, ""), prose(data.name, ""),
      lookup({ result: "Reported result", conversion: "Platform conversion", action: "Reported action" }, record.family));
    for (const window of [record.attribution, record.window]) {
      if (typeof window === "string" && /^\d{1,3}d_(click|view|ev)(, *\d{1,3}d_(click|view|ev))*$/.test(window)) {
        context.push(window.replaceAll("d_ev", "-day engaged view").replaceAll("d_", "-day "));
      }
    }
    if (data.period === "comparison") context.push("Comparison period");
    if (coverage.partial || row(data.outcomes).incomplete) context.push("Incomplete coverage");
    if (coverage.stale) context.push("May be out of date");
    if (record.observations && record.observations !== coverage.observations) context.push("Reported observations only");
    if (date(data.last_completed_sync)) context.push("Last sync " + date(data.last_completed_sync));
    if (!record.family) definition = lookup({
      active_campaigns_now: "Current campaign inventory at report time, including active campaigns without delivery.",
      reach: "People reached in one daily observation. Audiences can overlap across days and ads.",
      frequency: "Average impressions per person reached in one daily observation.",
      ctr: "All clicks per 100 impressions.", cpc: "Advertising spend per click, including all click types.",
      cpm: "Advertising spend per 1,000 impressions.",
    }, record.name) || "Meta Ads delivery for the selected reporting level and dates. Missing measurements are excluded.";
  } else if (group === "metrics") {
    const name = typeof record.name === "string" ? record.name.split(".").at(-1) : "";
    label = key === "value" ? lookup(labels, name) : "";
    definition = lookup(measures, name) || definition;
    unit = record.unit === "count" ? "" : lookup(units, record.unit) || " (unit unavailable)";
    const basis = lookup({ snapshot: "Snapshot", cumulative: "Cumulative", period: "Period total", daily: "Daily" }, record.basis);
    const dates = range(record.period_from, record.period_to, utc) || date(record.reporting_date, utc);
    if (dates) period = dates + " UTC";
    context.push(lookup(platform, row(data.account).platform), basis);
    const flags = row(record.provenance);
    if (record.retained === true) context.push("Retained reading");
    if (flags.cached === true) context.push("Cached");
    if (flags.stale === true) context.push("May be out of date");
    if (flags.provisionalSince || flags.syncPending === true) context.push("Update pending");
  }
  const asOf = date(record.source_as_of ?? record.observed_at ?? data.as_of ?? data.generated_at);
  if (asOf && !period) period = "As of " + asOf;
  else if (asOf) context.push("As of " + asOf);
  if (date(data.last_successful_sync)) context.push("Last updated " + date(data.last_successful_sync));
  const captured = submitted(evidence.report_generated_at);
  if (captured) context.push("Report generated " + captured + " Dubai time");

  const event = lookup({
    sent_date: "Campaign sent", as_of: "Data as of", reporting_date: "Reporting date", acquisition_start_at: "Tracking started",
    first_verified_at: "First payment verified", last_verified_at: "Last payment verified",
    first_ledger_verification_at: "First verification", last_ledger_verification_at: "Latest verification",
    first_progress_at: "First recorded activity", last_progress_at: "Last recorded activity",
    first_registration_at: "First registration", last_registration_at: "Most recent registration",
    first_client_registered_at: "First client registered", last_client_registered_at: "Latest client registered",
    first_appointment_at: "First appointment", last_appointment_at: "Latest appointment",
    first_assessment_on: "First assessment", last_assessment_on: "Latest assessment",
  }, key);
  if (event) {
    label = event;
    amount = date(value, group === "metrics" ? utc : dubai);
  }
  if (label && !amount) {
    if (typeof value === "boolean") amount = value ? "Yes" : "No";
    if (typeof value === "number" && Number.isFinite(value)) amount = value.toLocaleString("en-GB", { maximumFractionDigits: 20 }) + unit;
  }
  return {
    label: label || section || "Supporting measure", value: amount || "Unavailable", period,
    context: [label && section, ...context].filter(Boolean).join(" · "),
    definition: definition || "A measurement definition is unavailable for this report.",
  };
}
