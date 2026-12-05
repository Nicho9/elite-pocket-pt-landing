import { requireNewsletterAdmin } from '../../../auth';
import { serviceClient, serviceError, json } from '@/lib/newsletterDelivery/service';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireNewsletterAdmin(request, { routeName: 'newsletter-campaign-analytics' });
  if ('error' in admin) return admin.error;
  try {
    const { id } = await params, url = new URL(request.url), offset = Number(url.searchParams.get('offset') || 0);
    if (!Number.isSafeInteger(offset) || offset < 0) return json({ success: false, error: 'Invalid page.' }, 400);
    const { data, error } = await serviceClient().rpc('newsletter_report_v1', { p_draft: id, p_kind: url.searchParams.get('kind') === 'test' ? 'test' : 'production', p_offset: offset });
    if (error || !data) throw new Error('report_unavailable');
    return json({ success: true, ...data });
  } catch (e) { return serviceError(e); }
}
