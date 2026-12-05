import { requireNewsletterAdmin } from '../auth';
import { errorResponse } from '../responses';
/** Retired newsletter sender. Already-open legacy editors must never compete with the durable queue. */
export async function POST(request: Request) {
  const admin = await requireNewsletterAdmin(request, { routeName: 'newsletter-send-pending' });
  if ('error' in admin) return admin.error;
  return errorResponse('Manual batch sending is retired. Refresh the campaign to view automatic delivery progress.', 410);
}
