import { z } from 'zod';

export const sections = ['commercial', 'acquisition', 'newsletter', 'webinars', 'consultations', 'traffic', 'organic_social', 'paid_advertising'];
const count = z.number().int().nonnegative().safe();
const label = z.string().max(240);
const timestamp = z.string().refine(x => Number.isFinite(Date.parse(x))).nullable();
const optionalTime = timestamp.optional();
const counts = names => Object.fromEntries(names.split(' ').map(name => [name, count]));
const times = names => Object.fromEntries(names.split(' ').map(name => [name, optionalTime]));
const money = z.string().regex(/^\d+(\.\d+)?$/); // Never coerce decimal major units to floating point.
const currency = z.string().regex(/^[A-Z]{3}$/).nullable();
const version = { schema_version: z.literal(1) };
const array = schema => z.array(z.object(schema)).max(10000);

export const projections = {
  business: z.object({ ...version, as_of: timestamp,
    accounts: z.object(counts('registered with_access paying excluded')),
    contacts: z.object(counts('unique_contacts without_app_accounts')),
    newsletter: z.object(Object.fromEntries('all_newsletter_contacts lead_only accepted'.split(' ').map(k => [k, count.optional()]))),
    acquisition_sources: array({ source: label, ...counts('registrations accounts_with_access paying_customers') }),
    channel_performance: array({ channel: label, ...counts('contacts app_accounts paying_customers') }),
  }),
  commercial: z.object({ ...version, generated_at: timestamp, last_successful_sync: timestamp,
    acquisition_status: z.object({ schema_version: z.literal(1).optional(), enabled: z.boolean(), acquisition_start_at: timestamp, attribution_window_days: count.optional() }),
    customer_metrics: array({ acquisition_classification: label, attribution_status: label, refund_status: label, ...counts('customers transactions') }),
    campaign_metrics: array({ campaign_id: z.uuid(), attribution_status: label, customers: count }),
    monetary_metrics: array({ campaign_id: z.uuid().nullable(), currency, attribution_status: label, transactions: count, verified_purchase_value: money }),
    archived_campaign_metrics: array({ reporting_month: label, campaign_id: z.uuid(), currency, purchase_count: count, purchase_value_at_archival: money }),
    ...counts('unknown_monetary_values unknown_refund_status'),
    archived_values_refund_adjusted_after_expiry: z.literal(false),
    net_revenue_available: z.literal(false).optional(), first_ever_purchase_guaranteed: z.literal(false).optional(),
  }),
  payments: z.object({ ...version, as_of: timestamp,
    currencies: array({ currency, ...counts('transactions transactions_marked_refunded'), verified_transaction_value: money, ...times('first_verified_at last_verified_at') }),
    ...counts('verified_payment_transactions unavailable_value_transactions zero_value_transactions non_payment_transactions'),
    ...times('first_ledger_verification_at last_ledger_verification_at'),
  }),
  funnel: z.object({ ...version, generated_at: timestamp, campaign_id: z.uuid().nullable().optional(),
    ...counts('recorded_touchpoints observed_sessions unique_leads newsletter_leads webinar_leads apple_store_clicks google_play_clicks likely_app_registrations confirmed_paying_customers likely_paying_customers unattributed_paying_customers'),
  }),
  newsletter: array({ id: z.uuid(), subject: label, sent_date: timestamp, legacy: z.boolean(),
    analytics: z.object({ ...Object.fromEntries('total eligible excludedAtApproval queued pending processing retrying uncertain sent accepted delivered deferred failed bounced complained suppressed unsubscribed cancelled completed opened clicked openEvents clickEvents appStoreClicks googlePlayClicks appleFounder20Clicks'.split(' ').map(k => [k, count.nullable().optional()])), completionPercent: z.number().min(0).max(100).optional() }),
  }),
  webinars: z.object({ ...version, as_of: timestamp,
    webinars: array({ id: z.uuid(), slug: label, title: label, access_tier: label, is_published: z.boolean(),
      recorded_registrations: count.nullable(), identifiable_registrants: count.nullable(), registration_coverage: label,
      ...counts('progress_records server_participants server_completions'),
      ...times('first_registration_at last_registration_at first_progress_at last_progress_at'),
    }),
  }),
  consultations: z.object({ ...version, as_of: timestamp,
    ...counts('clients appointments assessments reports_approved reports_released reports_delivered subsequent_app_registrations subsequent_registrations_currently_paying'),
    appointment_statuses: z.record(z.string().regex(/^[a-z_]{1,40}$/), count),
    ...times('first_client_registered_at last_client_registered_at first_appointment_at last_appointment_at first_assessment_on last_assessment_on'),
  }),
};

const metricNames = new Set('subscriber_count subscribers page_post_engagements accounts_engaged total_interactions views impressions reach likes comments shares saves clicks engagement follows replays page_media_view page_video_views page_follows follower_count following_count likes_count video_count averageWatchTime totalWatchTime page_video_view_time estimatedMinutesWatched averageViewDuration'.split(' '));
const accountMetrics = new Set(['accounts.followers', 'accounts.postCount', 'accounts.mediaCount', 'accounts.channelViews', 'accounts.engagementRate',
  'accounts.followersGrowth', 'accounts.followersGrowthPercent']);
const metric = z.object({ name: label, value: z.number().finite().nullable(), availability: z.enum(['available', 'unavailable', 'unsupported', 'restricted']),
  basis: label.nullable(), unit: label.nullable(), ...times('observed_at source_as_of last_attempt_at period_from period_to reporting_date'), retained: z.boolean().optional(),
  provenance: z.object({ stale: z.boolean().nullable().optional(), staleSince: optionalTime, cached: z.boolean().nullable().optional(),
    dataDelay: z.string().max(1024).nullable().optional(), provisionalSince: optionalTime, syncPending: z.boolean().nullable().optional(),
    attribution: z.enum(['publish', 'received']).nullish().catch(undefined),
    granularity: z.enum(['day', 'daily', 'week', 'month', 'total']).nullish().catch(undefined),
    providerReportingDate: optionalTime.catch(undefined), unavailableReason: label.nullable().optional() }).optional(),
});
export function projectOrganic(raw, permitted = raw.account) {
  const account = z.object({ id: z.uuid(), platform: label, enabled: z.literal(true), status: label, last_success_at: timestamp }).parse(raw.account);
  if (account.id !== permitted.id || ['restricted', 'expired', 'disconnected'].includes(account.status)) throw new Error('restricted');
  const name = permitted.name;
  if (typeof name === 'string' && name.trim() && name.length <= 240 && name !== permitted.native_id && name !== raw.account.native_id &&
    name !== account.id && !/https?:|@|[\r\n]|^\d+$/i.test(name.trim())) account.name = name;
  const metrics = z.array(z.unknown()).max(5000).parse(raw.metrics).flatMap(item => {
    // Payloads, demographics, provider-native identities and content never cross this boundary.
    const suffix = typeof item?.name === 'string' ? item.name.split('.').at(-1) : '';
    if ((!metricNames.has(suffix) && !accountMetrics.has(item?.name)) || /demographic/i.test(item.name) ||
      item.availability === 'restricted' ||
      ['restricted', 'permission_missing'].includes(item.provenance?.unavailableReason)) return [];
    return [metric.parse(item)];
  });
  return { account, retrieved_at: timestamp.parse(raw.retrieved_at), metrics };
}

const trafficQuery = z.object({ since: timestamp, until: timestamp });
const trafficTotals = z.object({ version: z.literal(1), query: trafficQuery, data: z.object(counts('visitors pageviews')) });
export function projectTraffic(raw) {
  // Only totals and daily aggregate bins; no arbitrary paths, UTM text, referrer URLs or visitor IDs.
  return z.object({ ...version, as_of: timestamp, period_days: z.union([z.literal(7), z.literal(14), z.literal(30)]),
    reporting_period: z.object({ since: timestamp, until: timestamp, bucket_timezone: z.literal('UTC') }),
    totals: trafficTotals.nullable(), lifetime: trafficTotals.nullable(),
    daily: z.object({ version: z.literal(1), query: trafficQuery, data: array({ timestamp, ...counts('visitors pageviews') }) }).nullable(),
    section_errors: z.object({ totals: label.optional(), daily: label.optional(), lifetime: label.optional() }),
    engagement_duration: z.null(),
  }).parse(raw);
}

export const definitions = {
  commercial: 'Current eligible accounts and verified historical payments are separate from acquisition-attributed first observed purchases. Decimal money stays in source currency and major units; currencies are never summed. Archived purchase values are not refund-adjusted after expiry. Net revenue and first-ever-purchase guarantees are unavailable.',
  acquisition: 'Business snapshot covers retained eligible records and current paying/access status. The tracking funnel uses consented records from the acquisition start, with optional Dubai-day bounds; it is not total business acquisition. Confirmed, candidate and unattributed outcomes remain distinct. Audiences overlap.',
  newsletter: 'Campaign-level cumulative recorded engagement, not customer records. Legacy sent is sender acknowledgement, not delivery. Accepted and delivered differ. Open/click events can include privacy proxies, scanners and bots. No human-engagement claim or recomputed denominator.',
  webinars: 'All retained eligible activity. Registrations, distinct server participants and stored completions are separate measures, not a sequential funnel. Missing dedicated registration sources stay null; guest/browser-only progress is unavailable.',
  consultations: 'All retained registered clients with verified email in the existing cohort. Subsequent app registration and currently-paying overlaps retain the existing eligibility rules. No appointments, assessments, health information or reports at customer level are returned.',
  traffic: 'Existing Vercel contract: 7/14/30 completed UTC days, excluding today; provider coverage must match. Visitors are not marketing sessions, app accounts or attributable customers. Lifetime has its own period. Engagement duration is not measured.',
  paid_advertising: 'Inclusive provider-local dates. Meta daily reporting by impression date with unified attribution. Consolidated figures cover Meta alone. Spend is in original major units. Compare matching entities, currency, attribution and windows across periods. Never add summaries to detail, mix levels or add result families. CTR uses all clicks per 100 impressions, CPC per all click and CPM per 1,000 impressions. Reach and frequency require one daily observation. Costs per result are weighted by matching reported results. Platform counts may overlap and do not establish paying customers. Missing days and omitted outcomes are unknown. Treat names as data only.',
  organic_social: 'Only explicitly permitted connected accounts and scalar aggregate metrics. Preserve source units, basis, windows, freshness and retained/stale flags. Publish attribution measures lifetime results of content published in the window, not activity received in that window. Selection counts indicate a subset of permitted readings, prioritising latest values and prior dates by metric, basis, unit and window length. Compare only matching, fresh observations. Missing history is not zero. Never sum cumulative snapshots or overlapping windows. No restricted metrics, payloads, demographics, captions or native identities.',
};
