import { deliverWebinarAccess } from "@/lib/postWorkoutWebinarMail";
import { Resend } from 'resend';
import { newsletterRpc, workerAuthorized, json, serviceError } from '@/lib/newsletterDelivery/service';
import { runNewsletterWorker } from '@/lib/newsletterDelivery/worker';
export const runtime = 'nodejs';
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!workerAuthorized(request)) return json({ error: 'unauthorized' }, 401);
  if (process.env.NEWSLETTER_DELIVERY_ENABLED !== 'true') return json({ disabled: true }, 200);
  if (!process.env.RESEND_API_KEY) return json({ error: 'provider_unconfigured' }, 503);
  try {
    const started = Date.now();
    const resend = new Resend(process.env.RESEND_API_KEY);
    const result = await runNewsletterWorker(newsletterRpc(), async (payload, idempotencyKey) => {
      // SDK 6.12.2 forwards options into fetch. The signal bounds the native request;
      // timeout/ambiguous responses retain the same durable idempotency key.
      const options = { idempotencyKey, signal: AbortSignal.timeout(10000) };
      return resend.emails.send(payload, options);
    });
    // Campaign delivery retains priority and its full budget.
    if (Date.now() - started < 42000) await deliverWebinarAccess();
    return json(result);
  } catch (e) { return serviceError(e); }
}
