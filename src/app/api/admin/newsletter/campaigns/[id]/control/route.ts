import { requireNewsletterAdmin } from '../../../auth';
import { newsletterRpc, serviceError, json, readObject } from '@/lib/newsletterDelivery/service';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await requireNewsletterAdmin(request, { routeName: 'newsletter-control' });
  if ('error' in admin) return admin.error;
  try {
    const { id } = await params, body = await readObject(request);
    const result = await newsletterRpc()('control', { campaign_id: id, operation: body.operation, actor: admin.adminUserId });
    return json({ success: true, ...result });
  } catch (e) { return serviceError(e); }
}
