import { requireNewsletterAdmin } from '../auth';
import { newsletterRpc, serviceError, json } from '@/lib/newsletterDelivery/service';
export async function GET(request: Request) {
  const admin = await requireNewsletterAdmin(request, { routeName: 'newsletter-recipient-preview' });
  if ('error' in admin) return admin.error;
  const url = new URL(request.url), offset = Number(url.searchParams.get('offset') || 0);
  if (!Number.isSafeInteger(offset) || offset < 0) return json({ success: false, error: 'Invalid page.' }, 400);
  try {
    const result = await newsletterRpc()('preview', { draft_id: url.searchParams.get('draftId'), offset });
    return json({ success: true, ...result });
  } catch (e) { return serviceError(e); }
}
