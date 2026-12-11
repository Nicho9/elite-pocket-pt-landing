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
export const audienceSortOptions = [
  ['date_newest', 'Date added — newest first'], ['date_oldest', 'Date added — oldest first'],
  ['name_asc', 'Name — A–Z'], ['name_desc', 'Name — Z–A'],
] as const;
export type AudienceSort = typeof audienceSortOptions[number][0];
export function validateAudienceSort(value: unknown): AudienceSort {
  if (!audienceSortOptions.some(([id]) => id === value)) throw new Error('Invalid audience sort');
  return value as AudienceSort;
}
export const registrationDateOptions = [
  ['all_time', 'All time'], ['today', 'Today'], ['yesterday', 'Yesterday'],
  ['last_7_days', 'Last 7 days'], ['last_30_days', 'Last 30 days'], ['custom', 'Custom date range'],
] as const;
export type RegistrationDateFilter = typeof registrationDateOptions[number][0];
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01' || value > '9999-12-31') return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function registrationDateError(from: string, through: string): string {
  if (!from || !through) return 'Choose both a start date and an end date.';
  if (!isCalendarDate(from) || !isCalendarDate(through)) return 'Choose valid calendar dates.';
  return from > through ? 'End date must be on or after start date.' : '';
}
// Resolve relative choices once when selected. Saved campaign selections retain these
// exact calendar dates even when the campaign is reopened on a different day.
export function registrationDatePreset(preset: Exclude<RegistrationDateFilter, 'custom'>, now = new Date()): Pick<AudienceFilters, 'registeredFrom' | 'registeredThrough'> {
  if (preset === 'all_time') return {};
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)!.value;
  const today = `${part('year')}-${part('month')}-${part('day')}`;
  const day = (delta: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + delta);
    return date.toISOString().slice(0, 10);
  };
  return { registeredFrom: day(preset === 'yesterday' ? -1 : preset === 'last_7_days' ? -6 : preset === 'last_30_days' ? -29 : 0), registeredThrough: day(preset === 'yesterday' ? -1 : 0) };
}
export function formatRegistrationDate(value: string | null): string {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Date not recorded';
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}
export type AudienceFilters = { search?: string; source?: string; membership?: string; commercial?: string; status?: string; registeredFrom?: string; registeredThrough?: string };
export function validateAudienceFilters(value: unknown): AudienceFilters {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid audience filters');
  const f = value as Record<string, unknown>;
  for (const [key,v] of Object.entries(f)) {
    if (!['search','source','membership','commercial','status','registeredFrom','registeredThrough'].includes(key) || typeof v !== 'string' || v.length > 150) throw new Error('Invalid audience filters');
    const options = key === 'membership' ? membershipFilters : key === 'commercial' ? commercialFilters : key === 'status' ? statusFilters : null;
    if (options && v !== '' && !options.some(([id])=>id===v)) throw new Error('Invalid audience filters');
  }
  if (('registeredFrom' in f || 'registeredThrough' in f) && registrationDateError(String(f.registeredFrom || ''), String(f.registeredThrough || ''))) throw new Error('Invalid registration date range');
  return f as AudienceFilters;
}
export type AudienceContact = {
  email: string; name: string | null; registeredAt: string | null; newsletterSources: string[];
  audienceSegment: string; newsletterActive: boolean; suppressed: boolean; internal: boolean; eligible: boolean;
  hasAppAccount: boolean; subscriptionStatus: string | null; subscriptionTier: string | null;
  designations: string[]; commercial: string[]; commercialAvailable: boolean;
};
export type AudienceDirectory = {
  schemaVersion: 1; filters: AudienceFilters; totalContacts: number; totalActive: number; totalEligible: number; filteredCount: number;
  eligibleCount: number; pageSize: number; offset: number; commercialAvailable: boolean; sources: string[]; rows: AudienceContact[];
  sort?: AudienceSort; registrationDateFilters?: boolean;
};
