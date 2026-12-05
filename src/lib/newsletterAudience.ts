/** Selection identity persists through autosave, reopen, preview and atomic approval. */
export type NewsletterAudience = 'all_newsletter_contacts' | 'lead_only' | 'active_members' | 'unclear_app_users' | `segment:${string}`;
export function isNewsletterAudience(value: unknown): value is NewsletterAudience {
  return typeof value === 'string' && (['all_newsletter_contacts','lead_only','active_members','unclear_app_users'].includes(value) || /^segment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value));
}
export const membershipFilters = [
  ['lead_only','Newsletter only'],['active_member','Active app member'],['trial_member','App trial status (not payment evidence)'],
  ['app_user_no_clear_membership','App membership unclear'],['expired_or_inactive_member','Expired / inactive app membership'],
  ['complimentary','Complimentary / SWP'],['partnership','Partnership'],['internal_test','Internal test'],['vip','VIP designation'],['lifting_zone','Lifting Zone'],
] as const;
export const commercialFilters = [
  ['paying','Verified paying'],['introductory_trial','Introductory trial'],['free_voucher','Free voucher'],
  ['discounted','Discounted paying'],['full_price','Full-price paying'],['cancelled','Renewal cancelled'],['expired','Verified period expired'],['unverified','Registered · payment unverified'],
] as const;
export const statusFilters = [['subscribed','Subscribed'],['unsubscribed','Unsubscribed'],['suppressed','Suppressed'],['eligible','Eligible for marketing']] as const;
export type AudienceFilters = { search?: string; source?: string; membership?: string; commercial?: string; status?: string };
export function validateAudienceFilters(value: unknown): AudienceFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid audience filters');
  const f = value as Record<string, unknown>;
  for (const [key,v] of Object.entries(f)) {
    if (!['search','source','membership','commercial','status'].includes(key) || typeof v !== 'string' || v.length > 150) throw new Error('Invalid audience filters');
    const options = key === 'membership' ? membershipFilters : key === 'commercial' ? commercialFilters : key === 'status' ? statusFilters : null;
    if (options && v !== '' && !options.some(([id])=>id===v)) throw new Error('Invalid audience filters');
  }
  return f as AudienceFilters;
}
export type AudienceContact = {
  email: string; name: string; registeredAt: string | null; newsletterSources: string[];
  audienceSegment: string; newsletterActive: boolean; suppressed: boolean; internal: boolean; eligible: boolean;
  hasAppAccount: boolean; subscriptionStatus: string | null; subscriptionTier: string | null;
  designations: string[]; commercial: string[]; commercialAvailable: boolean;
};
export type AudienceDirectory = {
  schemaVersion: 1; filters: AudienceFilters; totalContacts: number; totalActive: number; totalEligible: number; filteredCount: number;
  eligibleCount: number; pageSize: number; offset: number; commercialAvailable: boolean; sources: string[]; rows: AudienceContact[];
};
