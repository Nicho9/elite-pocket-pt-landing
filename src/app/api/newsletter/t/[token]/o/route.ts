import { trackingResponse } from '@/lib/newsletterDelivery/trackingHandlers';
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return trackingResponse((await params).token, 'open');
}
export async function HEAD() { return new Response(null, { status: 405 }); }
