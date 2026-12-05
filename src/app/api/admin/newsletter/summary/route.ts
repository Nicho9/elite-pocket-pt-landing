import { createClient } from '@supabase/supabase-js';
import { requireNewsletterAdmin } from '../auth';
import { errorResponse, jsonResponse } from '../responses';
export async function GET(request: Request) {
  const admin = await requireNewsletterAdmin(request, { routeName:'newsletter-summary' });
  if ('error' in admin) return admin.error;
  const client = createClient(admin.supabaseUrl,admin.serviceRoleKey);
  const [totals, directory, drafts] = await Promise.all([
    client.rpc('newsletter_totals_v1'), client.rpc('newsletter_directory_v1',{p:{}}),
    client.from('marketing_email_draft').select('*',{count:'exact',head:true}).eq('status','draft'),
  ]);
  const keys=['all_newsletter_contacts','lead_only','active_members','unclear_app_users','pending','accepted'];
  if (totals.error || directory.error || drafts.error || drafts.count === null || !totals.data ||
      keys.some(k=>!Number.isSafeInteger(totals.data[k])) || !Number.isSafeInteger(directory.data?.totalActive)) {
    return errorResponse('Newsletter summary is unavailable. Counts have not been assumed to be zero.',503);
  }
  return jsonResponse({success:true,summary:{
    totalAudience:directory.data.totalActive, eligibleAudience:directory.data.totalEligible,
    allNewsletterContactsCount:totals.data.all_newsletter_contacts,leadOnlyCount:totals.data.lead_only,
    activeMembersCount:totals.data.active_members,unclearAppUsersCount:totals.data.unclear_app_users,
    draftCount:drafts.count,pendingEmailCount:totals.data.pending,sentEmailCount:totals.data.accepted,
  }},200);
}
