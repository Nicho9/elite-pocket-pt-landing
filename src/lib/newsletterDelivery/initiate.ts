import { createClient } from '@supabase/supabase-js';
import { approveNewsletterRendering, type ApprovedDraft } from './render';
import { newsletterRpc, readObject, json, serviceError } from './service';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export async function initiateNewsletter(request: Request, admin: { supabaseUrl: string; serviceRoleKey: string; adminUserId: string }, kind: 'production' | 'test') {
  if (process.env.NEWSLETTER_CAMPAIGNS_ENABLED !== 'true') return json({ success: false, error: 'Newsletter delivery is not enabled.' }, 503);
  try {
    const p = await readObject(request);
    if (typeof p.draftId !== 'string' || !uuid.test(p.draftId) || typeof p.expectedUpdatedDate !== 'string' || !Number.isFinite(Date.parse(p.expectedUpdatedDate))) return json({ success: false, error: 'Save the campaign before sending. A confirmed revision is required.' }, 428);
    if (typeof p.requestKey !== 'string' || !uuid.test(p.requestKey)) return json({ success: false, error: 'A stable campaign request identity is required. Reload the editor.' }, 428);
    if (kind === 'production' && (typeof p.audienceDigest !== 'string' || !/^[a-f0-9]{64}$/.test(p.audienceDigest))) return json({ success: false, error: 'Review the complete audience before sending.' }, 428);
    if (kind === 'test' && (typeof p.testEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.testEmail))) return json({ success: false, error: 'A valid test email is required.' }, 400);
    if (p.scheduledAt && (typeof p.scheduledAt !== 'string' || !Number.isFinite(Date.parse(p.scheduledAt)) || Date.parse(p.scheduledAt) > Date.now() + 366 * 86400000)) return json({ success: false, error: 'Choose a valid send time within one year.' }, 400);
    const client = createClient(admin.supabaseUrl, admin.serviceRoleKey);
    const { data, error } = await client.from('marketing_email_draft').select('id,subject,body,preview_text,updated_date,status,target_audience').eq('id', p.draftId).maybeSingle();
    if (error) throw new Error('draft_lookup_failed');
    if (!data) return json({ success: false, error: 'Saved campaign not found.' }, 404);
    const draft = data as ApprovedDraft;
    if (!draft.subject?.trim() || !draft.body?.trim()) return json({ success: false, error: 'Subject and content are required.' }, 400);
    const rendered = approveNewsletterRendering(draft, kind);
    const result = await newsletterRpc(client)('initiate', {
      draft_id: draft.id, request_key: p.requestKey, revision: p.expectedUpdatedDate, actor: admin.adminUserId, kind,
      subject: draft.subject, source_body: draft.body, preview_text: draft.preview_text || '',
      audience_digest: p.audienceDigest, test_email: p.testEmail, scheduled_at: p.scheduledAt || null, ...rendered,
    });
    return json({ success: true, ...result, message: kind === 'test' ? 'Test email queued separately. Your draft is preserved.' : 'Campaign approved. Delivery continues automatically; you can close this page.' }, 202);
  } catch (e) { return serviceError(e); }
}
