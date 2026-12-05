import {consultationRpc,type RpcClient} from './server';
import type {Client} from './database';
export type NewsletterStatus={state:'declined'|'existing_active'|'existing_inactive'|'pending_connection';message:string};
/**
 * Owner-approved deferred enrollment: consultation consent is durable, but the
 * existing audience remains read-only. Its bool_or(COALESCE(is_active, true))
 * aggregation means a new active duplicate can undo an unsubscribe. The allowed
 * kick_start_consultation source alone is not a suppression/concurrency contract.
 * Do not add an insert/upsert or a runtime enrollment toggle here until that
 * contract is verified. Never reactivate or rewrite an existing subscriber.
 */
export async function consultationNewsletterStatus(client:RpcClient,lookup:(verifiedEmail:string)=>Promise<{newsletter_active:boolean|null}[]>):Promise<NewsletterStatus>{
  const own=await consultationRpc(client,'me') as Client|null;
  if(own?.consents?.find(c=>c.purpose==='marketing')?.granted!==true)return {state:'declined',message:'Your consultation newsletter choice is declined. No marketing enrollment is made. Any existing newsletter subscription keeps its own unsubscribe controls.'};
  try{
    const rows=await lookup(own.verified_email);
    if(rows.length===1&&rows[0].newsletter_active===true)return {state:'existing_active',message:'Your explicit choice is saved. The existing newsletter audience already shows an active subscription; its records and unsubscribe controls are unchanged.'};
    if(rows.some(r=>r.newsletter_active!==true))return {state:'existing_inactive',message:'Your preference is saved. An existing inactive or suppressed newsletter record has not been reactivated.'};
  }catch{}
  return {state:'pending_connection',message:'Your newsletter preference is saved. Automatic newsletter enrolment is deferred; no new subscription has been created. This does not affect your consultation registration, appointment or report delivery.'};
}
