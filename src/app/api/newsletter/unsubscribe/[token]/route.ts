import { newsletterRpc } from '@/lib/newsletterDelivery/service';
import { validTrackingToken } from '@/lib/newsletterDelivery/trackingHandlers';
const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" };
function page(content: string, status = 200) { return new Response(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Elite Pocket PT newsletter</title></head><body style="font:18px Arial,sans-serif;max-width:640px;margin:60px auto;padding:24px"><h1>Elite Pocket PT newsletter</h1>${content}</body></html>`, { status, headers }); }
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!validTrackingToken((await params).token)) return page('<p>Invalid unsubscribe link.</p>', 404);
  return page('<p>You can stop receiving newsletters without changing your app or consultation access.</p><form method="post"><button style="padding:14px 22px" type="submit">Unsubscribe from newsletters</button></form>');
}
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token; if (!validTrackingToken(token)) return page('<p>Invalid unsubscribe link.</p>',404);
  try {
    const result = await newsletterRpc()('unsubscribe', { token });
    if (result.test) return page('<p>This is a test email. Your newsletter preferences have not changed.</p>');
    if (!result.unsubscribed) return page('<p>Invalid unsubscribe link.</p>',404);
    return page('<p>You are now unsubscribed from newsletters.</p>');
  } catch { return page('<p>We could not save your preference. Please try again.</p>',503); }
}
