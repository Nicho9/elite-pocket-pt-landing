import { handleConsultation } from '../../../../lib/consultations/server';
import {consultationRuntime} from '../../../../lib/consultations/runtime';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function POST(request:Request,context:{params:Promise<{action:string}>}) {
  const {action}=await context.params;
  return handleConsultation(request,action,consultationRuntime());
}
