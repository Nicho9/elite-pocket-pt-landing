import { newsletterRpc, serviceClient } from './service';
import { eligibleDestination } from './tracking';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=','base64');
const headers = { 'Cache-Control': 'no-store, max-age=0', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };
export async function trackingResponse(token: string, kind: 'open'|'click', link?: string, legacy = false) {
  if (!uuid.test(token) || (kind === 'click' && !legacy && !/^[a-f0-9]{64}$/.test(link || ''))) return new Response(null, { status: 404, headers });
  try {
    let data;
    if (legacy) {
      const result = await serviceClient().rpc('newsletter_legacy_track_v1', { p_token: token, p_kind: kind, p_link: link || null });
      if (result.error) throw new Error('legacy_tracking_failed'); data = result.data;
    } else data = await newsletterRpc()('track', { token, kind, link_id: link });
    if (kind === 'open') return new Response(pixel, { headers: { ...headers, 'Content-Type': 'image/png' } });
    if (!data?.destination || !eligibleDestination(data.destination)) return new Response(null, { status: 404, headers });
    return new Response(null, { status: 302, headers: { ...headers, Location: data.destination } });
  } catch {
    console.error('newsletter_tracking_persistence_failed', { kind, legacy });
    return new Response(null, { status: 503, headers });
  }
}
export function validTrackingToken(token: string) { return uuid.test(token); }
