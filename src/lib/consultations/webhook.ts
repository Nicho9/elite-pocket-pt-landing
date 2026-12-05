import {Resend} from 'resend';
import type {ReportDeliveryService} from './delivery';

/** Raw-body signature verification precedes every consultation lookup. */
export async function consultationWebhook(request:Request,secret:string|undefined,delivery:Pick<ReportDeliveryService,'reconcileEvent'>){
  const reply=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  if(!secret)return reply(503);
  let event;const key=request.headers.get('svix-id')??'';
  try{
    const reader=request.body?.getReader();if(!reader)return reply(400);
    let raw='',size=0;const decoder=new TextDecoder();
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();return reply(413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
    if(key.length>100)return reply(400);
    event=new Resend('signature-verification-only').webhooks.verify({payload:raw,headers:{id:key,timestamp:request.headers.get('svix-timestamp')??'',signature:request.headers.get('svix-signature')??''},webhookSecret:secret});
  }catch{return reply(400);}
  if(!event||typeof event.type!=='string'||!event.data||typeof event.data!=='object')return reply(400);
  if(!event.type.startsWith('email.')||!('email_id' in event.data))return reply(204);
  const data=event.data,id='tags' in data?data.tags?.consultation_delivery_id:undefined;
  if(!id)return reply(204); // Ignore unrelated Resend mail; never touch marketing records.
  if(!/^[a-f0-9-]{36}$/i.test(id)||!data.email_id||!Array.isArray(data.to))return reply(400);
  try{await delivery.reconcileEvent(id,data.email_id,event.type.slice(6),`resend:${key}`,data.to);return reply(204);}catch{return reply(503);}
}
