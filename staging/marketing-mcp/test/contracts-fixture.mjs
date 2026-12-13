// Synthetic examples of the existing contracts. Never load this module in production.
export const at = '2026-12-13T07:00:00.000Z';
export const accountId = 'b12c72c8-df64-43f3-8f17-cbc620daec11';
export const blockedId = 'b12c72c8-df64-43f3-8f17-cbc620daec12';
export const adminId = 'e50921c5-3ddf-44a2-b397-f7d38f6fb001';
export const memberId = 'e50921c5-3ddf-44a2-b397-f7d38f6fb002';
export const reportId = '8a61cffc-6eae-4e61-b7f9-5fc296162fa8';
const zero = names => Object.fromEntries(names.split(' ').map(k => [k, 0]));
const account = { id: accountId, platform: 'instagram', enabled: true, status: 'connected', last_success_at: at, native_id: 'DO_NOT_RETURN', name: 'Synthetic account' };
export const fixtures = {
  business: { schema_version: 1, as_of: at, accounts: { registered: 150, with_access: 45, paying: 32, excluded: 3 },
    contacts: { unique_contacts: 250, without_app_accounts: 100 }, newsletter: { all_newsletter_contacts: 220, lead_only: 80, accepted: 200 },
    acquisition_sources: [{ source: 'webinar', registrations: 20, accounts_with_access: 10, paying_customers: 6 }],
    channel_performance: [{ channel: 'email', contacts: 30, app_accounts: 15, paying_customers: 5 }],
    customers: [{ email: 'DO_NOT_RETURN', name: 'DO_NOT_RETURN' }] },
  commercial: { schema_version: 1, generated_at: at, last_successful_sync: '2026-12-12T10:00:00Z',
    acquisition_status: { enabled: true, acquisition_start_at: '2026-10-01T00:00:00Z' },
    customer_metrics: [{ acquisition_classification: 'new', attribution_status: 'confirmed', refund_status: 'unknown', customers: 6, transactions: 7 }],
    campaign_metrics: [], monetary_metrics: [{ campaign_id: null, currency: 'AED', attribution_status: 'confirmed', transactions: 7, verified_purchase_value: '1234.50' }],
    archived_campaign_metrics: [], unknown_monetary_values: 2, unknown_refund_status: 1, archived_values_refund_adjusted_after_expiry: false,
    transactions: [{ user_id: 'DO_NOT_RETURN' }] },
  payments: { schema_version: 1, as_of: at, currencies: [
    { currency: 'AED', transactions: 10, transactions_marked_refunded: 1, verified_transaction_value: '2000.10', first_verified_at: '2026-10-01T00:00:00Z', last_verified_at: at },
    { currency: 'USD', transactions: 3, transactions_marked_refunded: 0, verified_transaction_value: '59.97', first_verified_at: at, last_verified_at: at }],
    verified_payment_transactions: 13, unavailable_value_transactions: 2, zero_value_transactions: 1, non_payment_transactions: 4,
    first_ledger_verification_at: '2026-10-01T00:00:00Z', last_ledger_verification_at: at },
  funnel: { schema_version: 1, generated_at: at, campaign_id: null,
    ...zero('recorded_touchpoints observed_sessions unique_leads newsletter_leads webinar_leads apple_store_clicks google_play_clicks likely_app_registrations confirmed_paying_customers likely_paying_customers unattributed_paying_customers'), observed_sessions: 42 },
  newsletter: [{ id: reportId, subject: 'Synthetic campaign', sent_date: at, legacy: false,
    analytics: { total: 100, accepted: 90, delivered: 85, opened: 25, clicked: 8, openEvents: 35, clickEvents: 12, completionPercent: 100 },
    recipientAnalytics: [{ email: 'DO_NOT_RETURN' }] }],
  webinars: { schema_version: 1, as_of: at, webinars: [{ id: reportId, slug: 'synthetic-webinar', title: 'Synthetic webinar', access_tier: 'free', is_published: true,
    recorded_registrations: null, identifiable_registrants: null, registration_coverage: 'no_dedicated_registration_source',
    progress_records: 12, server_participants: 10, server_completions: 4, first_progress_at: at, last_progress_at: at }] },
  consultations: { schema_version: 1, as_of: at, ...zero('clients appointments assessments reports_approved reports_released reports_delivered subsequent_app_registrations subsequent_registrations_currently_paying'),
    clients: 12, appointments: 8, appointment_statuses: { booked: 5, completed: 3 }, first_client_registered_at: at, last_client_registered_at: at,
    assessment_details: 'DO_NOT_RETURN' },
  organic_accounts: { schema_version: 1, retrieved_at: at, accounts: [account, { ...account, id: blockedId, status: 'restricted' }] },
  organic_account: { schema_version: 1, retrieved_at: at, account,
    metrics: [
      { name: 'instagram.followers.follower_count', value: 500, availability: 'available', basis: 'snapshot', unit: 'count', observed_at: at, source_as_of: '2026-12-12T00:00:00Z',
        period_from: null, period_to: null, reporting_date: '2026-12-12', retained: true, provenance: { stale: true, cached: true }, payload: 'DO_NOT_RETURN' },
      { name: 'instagram.demographics.age', value: 14, availability: 'available', payload: 'DO_NOT_RETURN' },
      { name: 'instagram.reach', value: 100, availability: 'restricted' },
      { name: 'instagram.views', value: 80, availability: 'available', provenance: { unavailableReason: 'permission_missing' } },
    ] },
};
export function trafficFixture(period = 30) {
  const until = '2026-12-12T23:59:59.999Z', since = new Date(Date.parse('2026-12-13T00:00:00Z') - period * 86400000).toISOString();
  const query = { since, until };
  return { schema_version: 1, as_of: at, period_days: period, reporting_period: { ...query, bucket_timezone: 'UTC' },
    totals: { version: 1, query, data: { visitors: 120, pageviews: 250 } },
    daily: { version: 1, query, data: [{ timestamp: since, visitors: 10, pageviews: 20 }] },
    lifetime: null, section_errors: { lifetime: 'not_available_on_plan' }, engagement_duration: null, paths: ['DO_NOT_RETURN'] };
}
export function recommendation(report = reportId) {
  return { title: 'Synthetic conversion review', recommendation: 'Review the existing webinar acquisition journey.',
    supporting_evidence: [{ report_id: report, section: 'commercial', metric_path: '/sources/0/data/accounts/paying' }],
    commercial_rationale: 'Compare eligible paying account outcomes before committing resources.',
    proposed_action: 'Prepare a separately approved experiment for review only.', priority: 'Medium',
    success_measurement: 'Compare eligible conversion outcomes against the approved baseline.' };
}
