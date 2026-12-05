import {consultationRuntime} from '../../../../lib/consultations/runtime';
import {consultationWebhook} from '../../../../lib/consultations/webhook';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request){return consultationWebhook(request,process.env.CONSULTATION_RESEND_WEBHOOK_SECRET,consultationRuntime().delivery);}
