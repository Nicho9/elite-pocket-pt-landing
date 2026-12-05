import {createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {Failure,consultationRpc as rpc,type RpcClient} from './server';
import type {Artifact,Delivery,Overview,ReportResponse} from './database';
import type {ReportSnapshot} from './reportTypes';
import {releasedResultsEmail} from './email';

export const reportBucket='consultation-reports';
export const reportObject=(id:string)=>`consultation/${id}/approved.pdf`;
export const sha256=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
export type StoragePort={
  privateBucket:()=>Promise<void>;
  read:(key:string)=>Promise<Uint8Array|null>;
  putOnce:(key:string,bytes:Uint8Array)=>Promise<void>;
};
export type SentEmail={id:string;to:string[];tags?:{name:string;value:string}[];last_event:string};
export type EmailPort={
  send:(message:{to:string;subject:string;html:string;text:string;deliveryId:string;attachments:{filename:string;content:string;contentType:'application/pdf'}[]})=>Promise<{id?:string;errorStatus?:number|null}>;
  get:(id:string)=>Promise<SentEmail>;
};
type Job=Delivery&{claim_token:string;snapshot:ReportSnapshot;snapshotHash:string};
type DeliveryPdf=ReportResponse&{recipientEmail:string};
type Dependencies={worker:()=>RpcClient;storage:StoragePort;render:(r:ReportSnapshot,hash:string)=>Promise<Uint8Array>;email:()=>EmailPort;siteOrigin:()=>string};
const metadata=(a:{id:string;sha256:string;byte_length:number;template_version:string}):Artifact=>({id:a.id,sha256:a.sha256,byteLength:a.byte_length,templateVersion:a.template_version});

/** All health material comes from immutable database snapshots, never request bodies. */
export function reportDeliveryService(d:Dependencies){
  const admin=(client:RpcClient)=>rpc(client,'admin_overview') as Promise<Overview>;
  const report=(client:RpcClient,id:string)=>rpc(client,'get_report',{p_report:id}) as Promise<ReportResponse>;
  async function stored(r:ReportResponse){
    if(r.withdrawnAt||!r.artifact)throw new Failure('CONSULTATION_PDF_UNAVAILABLE',409);
    await d.storage.privateBucket();
    const bytes=await d.storage.read(reportObject(r.reportId));
    if(!bytes||bytes.length>20000000||bytes.length!==r.artifact.byteLength||sha256(bytes)!==r.artifact.sha256||Buffer.from(bytes.subarray(0,5)).toString('ascii')!=='%PDF-')throw new Failure('CONSULTATION_PDF_INTEGRITY',409);
    return {bytes,sha256:r.artifact.sha256};
  }
  async function prepare(client:RpcClient,id:string):Promise<Artifact>{
    await admin(client);
    const r=await report(client,id);
    if(r.withdrawnAt)throw new Failure('CONSULTATION_REPORT_WITHDRAWN',409);
    if(r.artifact){await stored(r);return r.artifact;}
    const worker=d.worker();
    const input=await rpc(worker,'worker_input',{p_kind:'artifact',p_id:id}) as {snapshot:ReportSnapshot;snapshotHash:string};
    const bytes=await d.render(input.snapshot,input.snapshotHash),hash=sha256(bytes);
    if(bytes.length===0||bytes.length>20000000)throw new Failure('CONSULTATION_PDF_UNAVAILABLE');
    await d.storage.privateBucket();
    // Never overwrite. A concurrent renderer or lost upload response must leave
    // identical bytes at this report's immutable key, or fail closed.
    await d.storage.putOnce(reportObject(id),bytes);
    const saved=await d.storage.read(reportObject(id));
    if(!saved||sha256(saved)!==hash)throw new Failure('CONSULTATION_PDF_INTEGRITY',409);
    return metadata(await rpc(worker,'record_artifact',{p_report:id,p_snapshot_hash:input.snapshotHash,p_sha256:hash,p_bytes:bytes.length}) as Parameters<typeof metadata>[0]);
  }
  async function download(client:RpcClient,id:string){
    const r=await report(client,id); // DB requires an authenticated consultation administrator.
    const result=await stored(r);
    const current=await report(client,id); // Withdrawal/identity gate after storage I/O.
    if(current.withdrawnAt||current.artifact?.sha256!==result.sha256)throw new Failure('CONSULTATION_PDF_UNAVAILABLE',409);
    return result;
  }
  async function event(worker:RpcClient,job:Job,status:string,key:string,provider:string|null=null){
    await rpc(worker,'delivery_event',{p_delivery:job.id,p_claim:job.claim_token,p_event_key:key,p_status:status,p_provider_id:provider});
  }
  async function drain(){
    // Check configuration before claiming work; missing configuration leaves it queued.
    const provider=d.email(),origin=d.siteOrigin(),worker=d.worker();
    const outcomes:{id:string;status:string}[]=[],started=Date.now();
    for(let i=0;i<5;i++){
      if(Date.now()-started>35000)break;
      const claimed=await rpc(worker,'claim_delivery') as Job|null;if(!claimed)break;
      let sent:{id?:string;errorStatus?:number|null}|undefined,sendStarted=false;
      try{
        const job=await rpc(worker,'worker_input',{p_kind:'delivery',p_id:claimed.id}) as Job;
        if(job.claim_token!==claimed.claim_token||job.status!=='processing')throw new Error('Claim changed');
        if(job.content_mode!=='pdf_attachment')throw new Error('Legacy delivery requires a new explicit intent');
        const input=()=>rpc(worker,'delivery_pdf',{p_delivery:job.id,p_claim:job.claim_token}) as Promise<DeliveryPdf>;
        const approved=await input();
        if(approved.reportId!==job.report_id||approved.snapshotHash!==job.snapshotHash||approved.recipientEmail!==job.recipient_email||!approved.releasedAt)throw new Error('Delivery changed');
        const file=await stored(approved);
        const mail=releasedResultsEmail(approved.snapshot,approved.reportId,origin);
        const attachments=[{filename:'elite-pocket-pt-assessment.pdf',content:Buffer.from(file.bytes).toString('base64'),contentType:'application/pdf' as const}];
        // Revalidate the claim, consent, recipient, release and withdrawal after storage I/O.
        const current=await input();
        if(current.reportId!==approved.reportId||current.snapshotHash!==approved.snapshotHash||current.recipientEmail!==approved.recipientEmail||current.withdrawnAt||!current.releasedAt||current.artifact?.sha256!==file.sha256||current.artifact.byteLength!==file.bytes.length)throw new Error('Delivery changed');
        sendStarted=true;
        sent=await provider.send({...mail,to:approved.recipientEmail,deliveryId:job.id,attachments});
        const status=sent.id?'accepted':sent.errorStatus===429?'deferred':sent.errorStatus&&[400,401,403,404,422].includes(sent.errorStatus)?'failed':'unknown';
        await event(worker,job,status,`attempt:${job.claim_token}`,sent.id??null);
        outcomes.push({id:job.id,status});
      }catch{
        // Storage/preflight failure is definitely unsent. Once the provider is called,
        // a timeout or lost acknowledgement is uncertain and must not be replayed.
        const status=sent?.id?'accepted':sendStarted?'unknown':'failed';
        try{await event(worker,claimed,status,`error:${claimed.claim_token}`,sent?.id??null);}catch{}
        outcomes.push({id:claimed.id,status});
      }
    }
    return outcomes;
  }
  async function dispatch(){try{return {outcomes:await drain(),pending:false};}catch{return {outcomes:[],pending:true};}}
  async function release(client:RpcClient,command:string,id:string,hash:string){
    await admin(client);
    const r=await report(client,id);if(r.artifact?.sha256!==hash)throw new Failure('CONSULTATION_REVIEWED_ARTIFACT_REQUIRED',409);
    await stored(r);
    const result=await rpc(client,'release_report',{p_command:command,p_report:id,p_pdf_sha256:hash});
    return {release:result,delivery:await dispatch()};
  }
  async function requestDelivery(client:RpcClient,command:string,id:string,mode:string){
    // RPC permits retries only after definite failure; resends are explicit new intents.
    const result=await rpc(client,'request_delivery',{p_command:command,p_delivery:id,p_mode:mode});
    return {request:result,delivery:await dispatch()};
  }
  async function process(client:RpcClient){await admin(client);return dispatch();}
  async function status(client:RpcClient,id:string){
    const overview=await admin(client);
    const rows=overview.deliveries.filter(x=>x.report_id===id);
    return Promise.all(rows.map(async(row,index)=>{
      if(index>=5||row.status!=='accepted'||!row.provider_id)return row;
      try{return {...row,providerStatus:(await providerResult(row,row.provider_id)).last_event};}catch{return {...row,providerStatus:'unavailable — check again'};}
    }));
  }
  async function providerResult(delivery:Delivery,pid:string){
    const received=await d.email().get(pid);
    if(received.id!==pid||received.to.length!==1||received.to[0].toLowerCase()!==delivery.recipient_email||received.tags?.find(t=>t.name==='consultation_delivery_id')?.value!==delivery.id)throw new Failure('CONSULTATION_PROVIDER_ID_MISMATCH',409);
    return received;
  }
  async function reconcile(client:RpcClient,id:string,providerId?:string){
    const overview=await admin(client),delivery=overview.deliveries.find(x=>x.id===id);
    if(!delivery)throw new Failure('CONSULTATION_DELIVERY_UNAVAILABLE',403);
    const pid=delivery.provider_id||providerId;
    if(!pid)throw new Failure('CONSULTATION_PROVIDER_ID_REQUIRED');
    const received=await providerResult(delivery,pid);
    await reconcileEvent(id,pid,received.last_event,`reconcile:${pid}:${received.last_event}`,received.to);
    return {id,providerStatus:received.last_event};
  }
  async function reconcileEvent(id:string,providerId:string,type:string,key:string,to:string[]){
    const worker=d.worker();let job:Job;
    try{job=await rpc(worker,'worker_input',{p_kind:'delivery',p_id:id}) as Job;}catch(e){if(e instanceof Failure&&e.code==='CONSULTATION_NOT_FOUND')return;throw e;}
    if(to.length!==1||to[0].toLowerCase()!==job.recipient_email||(job.provider_id&&job.provider_id!==providerId))throw new Failure('CONSULTATION_PROVIDER_ID_MISMATCH',409);
    const status=({sent:'accepted',delivered:'delivered',opened:'delivered',clicked:'delivered',delivery_delayed:'deferred',failed:'failed',bounced:'bounced',complained:'complained',suppressed:'bounced'} as Record<string,string>)[type];
    if(!status)return;
    // Existence at the provider proves acceptance even when final delivery fails.
    // The installed RPC intentionally retains accepted against lower states; UI
    // shows the separately retrieved provider outcome and offers explicit resend.
    await event(worker,job,'accepted',`${key}:accepted`,providerId);
    await event(worker,job,status,key,providerId);
  }
  return {prepare,download,release,requestDelivery,process,status,reconcile,reconcileEvent,drain};
}
export type ReportDeliveryService=ReturnType<typeof reportDeliveryService>;
