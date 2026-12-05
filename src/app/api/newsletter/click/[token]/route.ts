import { trackingResponse } from '@/lib/newsletterDelivery/trackingHandlers';
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  return trackingResponse((await params).token, 'click', new URL(request.url).searchParams.get('link') || '', true);
}
export async function HEAD() { return new Response(null, { status: 405 }); }
