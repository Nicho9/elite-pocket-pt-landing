import {handleConsultationRegistration} from '../../../../lib/consultations/registration';
import {consultationRegistrationRuntime} from '../../../../lib/consultations/registrationRuntime';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function POST(request:Request){return handleConsultationRegistration(request,consultationRegistrationRuntime());}
