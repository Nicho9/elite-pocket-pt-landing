import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {createClient} from '@supabase/supabase-js';
import {Resend} from 'resend';
import {Failure,type ServerDependencies} from './server';
import {reportBucket,reportDeliveryService,type EmailPort} from './delivery';
import {generateApprovedPdf,type PdfAssets} from './pdf';
import {consultationNewsletterStatus} from './newsletter';
import {renderInvitationEmail} from './email';

let assets:Promise<PdfAssets>|undefined;
function pdfAssets(){
  // Keep both filesystem paths literal: a cross-module value here makes Next's
  // production tracer conservatively package the whole public directory.
  if(!assets)assets=Promise.all([readFile(path.join(process.cwd(),'public/fonts/Geist-Regular.ttf')),readFile(path.join(process.cwd(),'public/elite-pocket-pt-hero-overlay-cropped.png'))]).then(([font,logo])=>({fontBase64:font.toString('base64'),logoDataUrl:`data:image/png;base64,${logo.toString('base64')}`})).catch(e=>{assets=undefined;throw e;});
  return assets;
}
async function bounded<T>(operation:Promise<T>):Promise<T>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([operation,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Provider response unknown')),12000);})]);}finally{clearTimeout(timer);}
}
export function emailProvider():EmailPort{
  if(!process.env.RESEND_API_KEY)throw new Failure('CONSULTATION_EMAIL_UNAVAILABLE',503);
  const resend=new Resend(process.env.RESEND_API_KEY);
  return {
    async send({deliveryId,...message}){
      const {data,error}=await bounded(resend.emails.send({...message,from:'Elite Pocket PT <hello@elitepocketpt.com>',tags:[{name:'consultation_delivery_id',value:deliveryId}]},{idempotencyKey:`consultation/${deliveryId}`}));
      return error?{errorStatus:error.statusCode}:{id:data!.id};
    },
    async get(id){const {data,error}=await bounded(resend.emails.get(id));if(error||!data)throw new Failure('CONSULTATION_EMAIL_UNAVAILABLE',503);return data;},
  };
}
export function consultationRuntime():ServerDependencies&{delivery:ReturnType<typeof reportDeliveryService>}{
  const url=process.env.SB_URL||process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.SB_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
  function worker(){const key=process.env.SB_SERVICE_ROLE_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!key||!url)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE',503);return createClient(url,key,options);}
  const bucket=()=>worker().storage.from(reportBucket);
  const storage={
    async privateBucket(){const {data,error}=await worker().storage.getBucket(reportBucket);if(error||!data||data.public!==false)throw new Failure('CONSULTATION_STORAGE_UNAVAILABLE',503);},
    async read(key:string){const {data,error}=await bucket().download(key);if(error){if(['404','400'].includes(String((error as {statusCode?:string}).statusCode))&&/not found|does not exist/i.test(error.message))return null;throw new Failure('CONSULTATION_STORAGE_UNAVAILABLE',503);}return new Uint8Array(await data.arrayBuffer());},
    async putOnce(key:string,bytes:Uint8Array){const {error}=await bucket().upload(key,bytes,{contentType:'application/pdf',cacheControl:'0',upsert:false});if(error&&String((error as {statusCode?:string}).statusCode)!=='409')throw new Failure('CONSULTATION_STORAGE_UNAVAILABLE',503);},
  };
  return {
    async verify(token){if(!url||!anon)throw new Failure('CONSULTATION_SERVICE_UNAVAILABLE',503);const {data,error}=await createClient(url,anon,options).auth.getUser(token);if(error){if(error.status&&error.status>=400&&error.status<500&&error.status!==429)return null;throw new Failure('CONSULTATION_UNAVAILABLE',503);}return data.user;},
    user(token){return createClient(url!,anon!,{...options,global:{headers:{Authorization:`Bearer ${token}`}}});},worker,
    newsletter:client=>consultationNewsletterStatus(client,async email=>{const {data,error}=await worker().from('newsletter_audience_v1').select('newsletter_active').ilike('email',email.replace(/[\\%_]/g,'\\$&')).limit(2);if(error)throw error;return data??[];}),
    async invitationEmail(input){
      if(!process.env.RESEND_API_KEY)return {status:'not_sent'};

      const mail=renderInvitationEmail(input);
      const resend=new Resend(process.env.RESEND_API_KEY);

      const {data,error}=await bounded(resend.emails.send({
        ...mail,
        from:'Elite Pocket PT <hello@elitepocketpt.com>',
        to:input.email,
        tags:[{
          name:'consultation_invitation_id',
          value:input.invitationId
        }]
      },{
        idempotencyKey:`consultation-invitation/${input.command}`
      }));

      if(error)return {
        status:[400,401,403,404,422,429].includes(
          error.statusCode??0
        )?'failed':'unknown'
      };

      return data?.id?
        {status:'accepted',providerId:data.id}:
        {status:'unknown'};
    },
    delivery:reportDeliveryService({worker,storage,render:async(r,hash)=>generateApprovedPdf(r,await pdfAssets(),hash),email:emailProvider,siteOrigin:()=>process.env.CONSULTATION_SITE_ORIGIN||'https://www.elitepocketpt.com'}),
  };
}
