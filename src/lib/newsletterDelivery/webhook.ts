import { Resend } from 'resend';
import type { Rpc } from './service';
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export async function newsletterWebhook(request: Request, secret: string | undefined, rpc: Rpc, webinar?: (op: string, data: Record<string, unknown>) => Promise<unknown>) {
  const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
  if (!secret) return reply(503);
  let event;
  const eventId = request.headers.get('svix-id') || '';
  try {
    if (!eventId || eventId.length > 100) return reply(400);
    const reader = request.body?.getReader(); if (!reader) return reply(400);
    let raw = '', size = 0; const decoder = new TextDecoder();
    try { for (;;) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.length; if (size > 65536) { await reader.cancel(); return reply(413); } raw += decoder.decode(chunk.value, { stream: true }); } raw += decoder.decode(); }
    finally { reader.releaseLock(); }
    event = new Resend('verification-only').webhooks.verify({ payload: raw, webhookSecret: secret, headers: { id: eventId, timestamp: request.headers.get('svix-timestamp') || '', signature: request.headers.get('svix-signature') || '' } });
  } catch { return reply(400); }
  if (!event || typeof event.type !== 'string' || !event.data || typeof event.data !== 'object') return reply(400);
  if (!event.type.startsWith('email.') || !('email_id' in event.data)) return reply(204);
  const data = event.data, tags = 'tags' in data ? data.tags : undefined;
  // Separate route, secret and namespace. Consultation events are ignored without touching their tables.
  if (tags?.eppt_webinar_access && webinar) {
    if (!uuid.test(tags.eppt_webinar_access) || tags.newsletter_delivery_id ||
        !Array.isArray(data.to) || data.to.length !== 1 || !data.email_id) return reply(400);
    try {
      await webinar("event", { mail_id: tags.eppt_webinar_access, provider_id: data.email_id,
        recipient: data.to[0], kind: event.type.slice(6) });
      return reply(204);
    } catch { return reply(503); }
  }
  if (!tags?.newsletter_delivery_id) return reply(204);
  if (!uuid.test(tags.newsletter_delivery_id) || !uuid.test(tags.newsletter_campaign_id || '') || !['production','test'].includes(tags.newsletter_environment || '') || !Array.isArray(data.to) || data.to.length !== 1) return reply(400);
  try {
    await rpc('provider_event', { event_id: `resend:${eventId}`, delivery_id: tags.newsletter_delivery_id, campaign_id: tags.newsletter_campaign_id, environment: tags.newsletter_environment, provider_id: data.email_id, recipient: data.to[0], occurred_at: event.created_at, kind: event.type.slice(6) });
    return reply(204);
  } catch { console.error('newsletter_webhook_persistence_failed', { eventId }); return reply(503); }
}
