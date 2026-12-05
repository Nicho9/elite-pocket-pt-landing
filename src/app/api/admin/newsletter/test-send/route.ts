import { requireNewsletterAdmin } from '../auth';
import { initiateNewsletter } from '@/lib/newsletterDelivery/initiate';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  const admin = await requireNewsletterAdmin(request, { routeName: 'newsletter-test-send' });
  if ('error' in admin) return admin.error;
  return initiateNewsletter(request, admin, 'test');
}
