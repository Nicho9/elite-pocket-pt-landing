import type {Profile} from './database';

export type RegistrationInput={command:string;token:string;email:string;profile:Profile;consents:Record<string,boolean>};
export type RegistrationResult={state:'registered';finalPriceFils:number;marketingRequested:boolean};
export type RegistrationDependencies={register:(input:RegistrationInput)=>Promise<RegistrationResult>};
const purposes=['privacy','assessment_processing','physical_assessment','metabolic_assessment','marketing'];
const textFields=['firstName','surname','phone','dateOfBirth','occupation','dailyActivity','trainingExperience','trainingType','dietaryHabits','healthScreening','medications','recentIllness','preparation'];
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
class Rejected extends Error {constructor(public status:number,message:string){super(message);}}
function reply(body:unknown,status=200){return Response.json(body,{status,headers:{'Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});}
function validProfile(p:Record<string,unknown>){
  if(Object.keys(p).some(k=>![...textFields,'equationSex','trainingFrequency','goals'].includes(k))
    ||textFields.some(k=>typeof p[k]!=='string'||(p[k] as string).length>4000)
    ||['firstName','surname','healthScreening','medications','recentIllness'].some(k=>['','Yes —'].includes((p[k] as string).trim()))
    ||!['male','female'].includes(p.equationSex as string)
    ||(p.trainingFrequency!==null&&(!Number.isInteger(p.trainingFrequency)||Number(p.trainingFrequency)<0||Number(p.trainingFrequency)>14))
    ||!Array.isArray(p.goals)||p.goals.length>30||p.goals.some(g=>typeof g!=='string'||g.length>4000))return false;
  const dob=p.dateOfBirth as string,date=new Date(`${dob}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(dob)&&!Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===dob&&dob<='9999-12-31'&&dob>='1900-01-01'&&dob<=new Date().toISOString().slice(0,10);
}
/** Invitation possession plus its recipient email authorises one atomic submission. */
export async function handleConsultationRegistration(request:Request,deps:RegistrationDependencies){
  try{
    const url=new URL(request.url),host=request.headers.get('host')??url.host;
    // Next may use an internal URL behind the hosting proxy; Host is the browser-facing authority.
    const protocol=request.headers.get('x-forwarded-proto')??url.protocol.slice(0,-1);
    if(request.headers.get('origin')!==`${protocol}://${host}`)throw new Rejected(403,'Open your personal invitation on this website to register.');
    if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new Rejected(415,'Use the consultation registration form.');
    const reader=request.body?.getReader();if(!reader)throw new Rejected(400,'Complete the registration form.');
    let raw='',bytes=0;const decoder=new TextDecoder();
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>32000){await reader.cancel();throw new Rejected(413,'The registration request is too large.');}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
    let b:unknown;try{b=JSON.parse(raw);}catch{throw new Rejected(400,'Complete the registration form.');}
    if(!object(b)||Object.keys(b).some(k=>!['command','token','email','profile','consents'].includes(k))
      ||typeof b.command!=='string'||!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(b.command)
      ||typeof b.token!=='string'||!/^[\da-f]{64}$/.test(b.token)
      ||typeof b.email!=='string'||b.email.length>320||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email.trim()))throw new Rejected(400,'Use your invitation and the email address that received it.');
    if(!object(b.profile)||!validProfile(b.profile))throw new Rejected(400,'Complete the questionnaire, including your name, valid date of birth and health screening answers.');
    const consents=b.consents;
    if(!object(consents)||Object.keys(consents).some(k=>!purposes.includes(k))||purposes.some(k=>typeof consents[k]!=='boolean')||consents.privacy!==true||consents.assessment_processing!==true)throw new Rejected(400,'Review all consent choices and accept privacy and assessment-data processing. Newsletter consent is optional.');
    const result=await deps.register({...b,email:b.email.trim().toLowerCase()} as RegistrationInput);
    // Return only a receipt, never client identifiers, questionnaire data or tokens.
    return reply({data:{state:result.state,finalPriceFils:result.finalPriceFils,marketingRequested:result.marketingRequested}});
  }catch(error){
    if(error instanceof Rejected)return reply({error:error.message},error.status);
    const code=error instanceof Error?error.message:'';
    if(code.includes('CONSULTATION_INVITATION_UNAVAILABLE'))return reply({error:'This invitation is unavailable for that email. Check the recipient, expiry or revocation with Coach Mike.'},400);
    if(/CONSULTATION_PROFILE_INVALID|CONSULTATION_CONSENT_REQUIRED/.test(code))return reply({error:'Review your questionnaire and required consent choices.'},400);
    return reply({error:'Registration could not be confirmed. Retry the same submission; your invitation will not create a duplicate registration.'},503);
  }
}
