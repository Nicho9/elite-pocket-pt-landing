import { webinarMailRpc } from "@/lib/postWorkoutWebinarMail";
import { newsletterWebhook } from '@/lib/newsletterDelivery/webhook';
import { newsletterRpc } from '@/lib/newsletterDelivery/service';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  return newsletterWebhook(request, process.env.NEWSLETTER_RESEND_WEBHOOK_SECRET, (...args) => newsletterRpc()(...args), webinarMailRpc);
}
