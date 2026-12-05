import { trackingResponse } from '@/lib/newsletterDelivery/trackingHandlers';
export async function GET(_request: Request, { params }: { params: Promise<{ token: string; link: string }> }) {
  const { token, link } = await params; return trackingResponse(token, 'click', link);
}
// HEAD/link previews do not create click events.
export async function HEAD() { return new Response(null, { status: 405 }); }
