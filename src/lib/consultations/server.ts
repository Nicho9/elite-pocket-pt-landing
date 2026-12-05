import { calculateAssessment, assessmentVersionsFor } from './calculation';
import { engineSourceSha256 } from './engineIdentity';
import type { Assessment, Document, Overview, Profile, Revision } from './database';
import type {ReportDeliveryService} from './delivery';
import type {NewsletterStatus} from './newsletter';

type DBError={message:string;code?:string;details?:string};
export type RpcClient={rpc:(name:string,args?:Record<string,unknown>)=>PromiseLike<{data:unknown;error:DBError|null}>};
export type ServerDependencies={verify:(token:string)=>Promise<{id:string;email_confirmed_at?:string;is_anonymous?:boolean}|null>;user:(token:string)=>RpcClient;worker:()=>RpcClient;delivery?:ReportDeliveryService;
    invitationEmail?:(input:{
      invitationId:string;
      command:string;
      email:string;
      token:string;
      finalPriceFils:number;
      expiresAt:string;
    })=>Promise<{status:string;providerId?:string}>;newsletter?:(client:RpcClient)=>Promise<NewsletterStatus>};
export class Failure extends Error {constructor(public code:string,public status=400,public details:unknown=null){super(code);}}
const messages:Record<string,string>={
  CONSULTATION_AUTH_REQUIRED:'Sign in with a verified account to continue.',CONSULTATION_ADMIN_REQUIRED:'Consultation administrator access is required.',
  CONSULTATION_REVISION_CONFLICT:'A newer revision is saved. Review the server copy before continuing.',CONSULTATION_CONSENT_REQUIRED:'The required assessment consent has not been recorded or has been withdrawn.',
  CONSULTATION_INVITATION_UNAVAILABLE:'This invitation is unavailable for this verified account. Check the recipient, expiry or revocation with Coach Mike.',
  CONSULTATION_EDITOR_REQUIRED:'Only the assigned consultation administrator can edit this assessment.',CONSULTATION_AGE_MISMATCH:'Age must match the client’s date of birth on the assessment date.',
  CONSULTATION_PROVENANCE_REQUIRED:'Complete equipment, calibration, measurement time and caliper range before calculating.',CONSULTATION_CALCULATION_REQUIRED:'Calculate the current saved revision on the server before approval.',
  CONSULTATION_INTERPRETATION_REQUIRED:'Complete all five professional interpretation sections.',CONSULTATION_PROFILE_REQUIRED:'The client must complete their name and profile.',
  CONSULTATION_REPLACEMENT_REQUIRED:'Select the previously released report that this correction replaces.',CONSULTATION_NOT_FOUND:'This consultation record is unavailable.',
  CONSULTATION_COMMAND_REUSED:'This request identifier has already been used for different information.',CONSULTATION_SERVICE_UNAVAILABLE:'The consultation calculation service is not configured.',
  CONSULTATION_PDF_UNAVAILABLE:'The private PDF is not available. Generate or restore the approved artifact before release.',CONSULTATION_PDF_INTEGRITY:'The stored PDF failed its integrity check. Release and download are blocked.',
  CONSULTATION_STORAGE_UNAVAILABLE:'Private consultation storage is not configured or is unavailable.',CONSULTATION_REVIEWED_ARTIFACT_REQUIRED:'Review the final stored PDF and confirm this exact artifact before release.',
  CONSULTATION_REPORT_WITHDRAWN:'This report has been withdrawn.',CONSULTATION_RETRY_UNSAFE:'This send is not safe to retry. Reconcile the provider outcome first.',
  CONSULTATION_DELIVERY_UNAVAILABLE:'This delivery is unavailable, withdrawn or suppressed.',CONSULTATION_EMAIL_UNAVAILABLE:'Email delivery is unavailable. The durable queue can be processed after configuration is restored.',
  CONSULTATION_PROVIDER_ID_REQUIRED:'A provider email ID is required to reconcile this uncertain delivery.',CONSULTATION_PROVIDER_ID_MISMATCH:'The provider email does not match this consultation delivery.',
};
function response(body:unknown,status=200){return Response.json(body,{status,headers:{'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});}
export async function consultationRpc(client:RpcClient,name:string,args:Record<string,unknown>={}) {
  const {data,error}=await client.rpc(`consultation_${name}_v1`,args);
  if(error){const code=error.message.match(/CONSULTATION_[A-Z_]+/)?.[0]??'CONSULTATION_REQUEST_FAILED';let details:unknown=null;
    if(code==='CONSULTATION_REVISION_CONFLICT'){try{const d=JSON.parse(error.details??'{}');details={serverRevision:d.serverRevision,recoverableRevisionId:d.recoverableRevisionId};}catch{}}
    throw new Failure(code,code==='CONSULTATION_REVISION_CONFLICT'?409:error.code==='42501'?403:400,details);}
  return data;
}
const rpc=consultationRpc;
const id=(v:unknown)=>{if(typeof v!=='string'||!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(v))throw new Failure('INVALID_REQUEST');return v;};
const integer=(v:unknown)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)throw new Failure('INVALID_REQUEST');return v;};
const text=(v:unknown,max=320)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw new Failure('INVALID_REQUEST');return v;};
async function body(request:Request):Promise<Record<string,unknown>> {
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new Failure('INVALID_REQUEST',415);
  const reader=request.body?.getReader();if(!reader)throw new Failure('INVALID_REQUEST');let bytes=0,raw='';const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>250000){await reader.cancel();throw new Failure('REQUEST_TOO_LARGE',413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
  const value=JSON.parse(raw);if(!value||typeof value!=='object'||Array.isArray(value))throw new Failure('INVALID_REQUEST');return value;
}

/** A closed action list, never a browser-controlled RPC/service-role proxy. */
export async function handleConsultation(request:Request,action:string,deps:ServerDependencies):Promise<Response> {
  try {
    const url=new URL(request.url),host=request.headers.get('host')??url.host;
    const protocol=request.headers.get('x-forwarded-proto')??url.protocol.slice(0,-1);
    const origin=request.headers.get('origin');if(origin && origin!==`${protocol}://${host}`)throw new Failure('INVALID_ORIGIN',403);
    const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];if(!token)throw new Failure('CONSULTATION_AUTH_REQUIRED',401);
    const user=await deps.verify(token);if(!user||!user.email_confirmed_at||user.is_anonymous)throw new Failure('CONSULTATION_AUTH_REQUIRED',401);
    const b=await body(request),client=deps.user(token);let result:unknown;
    switch(action){
      case 'overview': result=await rpc(client,'admin_overview');break;
      case 'me': result=await rpc(client,'me');break;
      case 'newsletter-status': if(!deps.newsletter)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');result=await deps.newsletter(client);break;
      case 'redeem': result=await rpc(client,'redeem_invitation',{p_command:id(b.command),p_token:text(b.token,64)});break;
      case 'consent': if(typeof b.granted!=='boolean')throw new Failure('INVALID_REQUEST');result=await rpc(client,'record_consent',{p_command:id(b.command),p_purpose:text(b.purpose),p_granted:b.granted,p_version:text(b.version,120)});break;
      case 'profile': result=await rpc(client,'save_profile',{p_command:id(b.command),p_expected:integer(b.expected),p_profile:b.profile});break;
      case 'invite':
      case 'resend-invitation': {
        const command=id(b.command);

        const issued=(action==='invite'?
          await rpc(client,'issue_invitation',{
            p_command:command,
            p_email:text(b.email),
            p_expires:text(b.expires),
            p_adjustment:text(b.adjustment),
            p_value:b.value
          }):
          await rpc(client,'resend_invitation',{
            p_command:command,
            p_invitation:id(b.invitation)
          })
        ) as {
          invitationId:string;
          token:string|null;
          finalPriceFils:number;
        };

        let emailDelivery:{status:string;providerId?:string}={
          status:issued.token?'not_sent':'unknown'
        };

        if(issued.token&&deps.invitationEmail){
          try{
            const overview=await rpc(client,'admin_overview') as Overview;
            const invitation=overview.invitations.find(
              i=>i.id===issued.invitationId
            );

            if(invitation&&!invitation.revoked_at&&
              !invitation.redeemed_by&&
              new Date(invitation.expires_at).getTime()>Date.now()){
              emailDelivery=await deps.invitationEmail({
                invitationId:invitation.id,
                command,
                email:invitation.recipient_email,
                token:issued.token,
                finalPriceFils:invitation.final_fils,
                expiresAt:invitation.expires_at
              });
            }
          }catch{
            emailDelivery={status:'unknown'};
          }
        }

        result={...issued,emailDelivery};
        break;
      }
      case 'revoke': result=await rpc(client,'revoke_invitation',{p_invitation:id(b.invitation)});break;
      case 'price': result=await rpc(client,'create_price',{p_command:id(b.command),p_fils:integer(b.fils),p_effective:text(b.effective),p_minutes:integer(b.minutes),p_recording:integer(b.recording)});break;
      case 'appointment': result=await rpc(client,'save_appointment',{p_command:id(b.command),p_invitation:id(b.invitation),p_expected:integer(b.expected),p_start:text(b.start),p_timezone:'Asia/Dubai',p_minutes:integer(b.minutes),p_recording:integer(b.recording),p_status:text(b.status),p_payment:b.payment??null});break;
      case 'create-assessment': result=await rpc(client,'create_assessment',{p_command:id(b.command),p_appointment:id(b.appointment),p_date:text(b.date)});break;
      case 'assessment': {
        const a=await rpc(client,'get_assessment',{p_assessment:id(b.assessment)}) as Assessment;
        const directory=await rpc(client,'admin_overview') as Overview;
        result={...a,client:directory.clients.find(c=>c.id===a.client_id),appointment:directory.appointments.find(p=>p.id===a.appointment_id),reports:directory.reports.filter(r=>a.revisions.some(v=>v.id===r.revision_id))};break;
      }
      case 'draft': result=await rpc(client,'save_draft',{p_command:id(b.command),p_assessment:id(b.assessment),p_expected:integer(b.expected),p_document:b.document});break;
      case 'calculate': {
        const a=await rpc(client,'get_assessment',{p_assessment:id(b.assessment)}) as Assessment;
        if(a.head_revision!==integer(b.expected))throw new Failure('CONSULTATION_REVISION_CONFLICT',409);
        const r=a.revisions.find(r=>r.revision===a.head_revision);if(!r)throw new Failure('CONSULTATION_CALCULATION_REQUIRED');
        // Authorization has already succeeded using the caller's JWT. Never trust submitted outputs.
        const worker=deps.worker();const input=await rpc(worker,'worker_input',{p_kind:'calculation',p_id:r.id}) as Revision & {assessedOn:string;profile_snapshot:Profile;document:Document};
        const results=calculateAssessment(input.document,input.profile_snapshot,input.assessedOn);
        result=await rpc(worker,'record_calculation',{p_revision:r.id,p_input_hash:input.input_hash,p_versions:assessmentVersionsFor(input.document),p_results:results,p_engine_sha256:engineSourceSha256});
        break;
      }
      case 'approve': {
        const approved=await rpc(client,'approve_report',{p_command:id(b.command),p_assessment:id(b.assessment),p_expected:integer(b.expected),p_calculation_hash:text(b.calculationHash,64),p_replaces:b.replaces?id(b.replaces):null}) as {reportId:string};
        try{result={...approved,artifact:await deps.delivery?.prepare(client,approved.reportId)};}catch{result={...approved,pdfPending:true};}
        break;
      }
      case 'prepare-pdf': if(!deps.delivery)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');result=await deps.delivery.prepare(client,id(b.report));break;
      case 'pdf-download': {
        if(!deps.delivery)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');
        const file=await deps.delivery.download(client,id(b.report));
        return new Response(new Uint8Array(file.bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="elite-pocket-pt-assessment.pdf"','Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'Authorization','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"sandbox; default-src 'none'",'X-Consultation-Pdf-Sha256':file.sha256}});
      }
      case 'release': if(!deps.delivery)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');result=await deps.delivery.release(client,id(b.command),id(b.report),text(b.pdfHash,64));break;
      case 'delivery': if(!deps.delivery)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');result=await deps.delivery.requestDelivery(client,id(b.command),id(b.delivery),text(b.mode,20));break;
      case 'delivery-status': if(!deps.delivery)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');result=await deps.delivery.status(client,id(b.report));break;
      case 'process-deliveries': if(!deps.delivery)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');result=await deps.delivery.process(client);break;
      case 'reconcile-delivery': if(!deps.delivery)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE');result=await deps.delivery.reconcile(client,id(b.delivery),b.providerId?text(b.providerId,100):undefined);break;
      case 'withdraw': result=await rpc(client,'withdraw_report',{p_report:id(b.report),p_reason:text(b.reason,1000)});break;
      case 'report': result=await rpc(client,'get_report',{p_report:id(b.report)});break;
      case 'reports': result=await rpc(client,'list_reports');break;
      default:throw new Failure('UNKNOWN_ACTION',404);
    }
    return response({data:result});
  } catch(error) {
    const e=error instanceof Failure?error:error instanceof Error && messages[error.message]?new Failure(error.message):new Failure('CONSULTATION_UNAVAILABLE',503);
    // Do not log request bodies, access tokens or raw database/provider errors.
    return response({error:{code:e.code,message:messages[e.code]??'The request could not be completed. Check your entries or retry the same request.',details:e.details}},e.status);
  }
}
