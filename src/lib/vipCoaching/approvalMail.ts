import "server-only";
import { Resend } from "resend";
import { rpc } from "./intakeServer";
import { enabled, inviteUrl, liveMode } from "../commercial/stripe";
import { accountCheck } from "../commercial/vipAccount";
import { acceptanceEmail } from "./acceptanceEmail";

type State = "accepted" | "failed" | "unknown" | "delivered" | "pending";
type Reservation = {actor:string; id:string; deadline:string; revision:number};
type Recipient = {id:string; name:string; email:string; deadline:string; revision:number};
type Status = {state:State; deadline:string; revision:number; retry:boolean};

// The queue remains usable for manual copy if delivery status is temporarily unavailable.
export async function applicationQueue(actor:string) {
  const queue = await rpc<{items:{id:string; deadline?:string}[]}>("list",{actor});
  const mail = await rpc<{items:Record<string,Status>}>("vip_mail_status",{actor}).catch(()=>null);
  return {...queue, items:queue.items.map(item=>{
    const status = mail?.items[item.id];
    return {...item, invitation:status && status.deadline===item.deadline ? status : undefined};
  }), mailUnavailable:!mail};
}

export async function approveAndInvite(actor:string,id:string) {
  const reservation = await rpc<{state:string; deadline:string}>("vip_mail_approve",{actor,id,reviewed:true});
  if (reservation.state!=="approved" || !reservation.deadline) throw Error("Reservation not confirmed");
  // The approval committed separately. Never report a provider or claim error as an approval error.
  const invitation = await sendInvitation({actor,id,deadline:reservation.deadline,revision:0}).catch(()=>"unknown");
  return {...reservation,invitation};
}

export async function sendInvitation(request:Reservation):Promise<State> {
  const recipient = await rpc<Recipient>("vip_mail_claim",request);
  const {id,email,name,deadline,revision} = recipient;
  const receipt = {actor:request.actor,id,deadline,revision};
  let outcome:State = "failed";
  let provider:string|undefined;
  try {
    const apiKey=process.env.RESEND_API_KEY;
    if (!apiKey || !enabled("vip") || id!==request.id || !email || deadline!==request.deadline ||
      (!liveMode() && !email.endsWith("@example.test") && email!==process.env.VIP_INVITATION_TEST_RECIPIENT))
      throw Error("Invitation unavailable");
    await accountCheck(email);
    const current = await rpc<{source:string;email:string}>("vip_reservation",{source:id,deadline});
    if (current.source!==id || current.email!==email || !(Date.parse(deadline)>Date.now()+31*60_000))
      throw Error("Reservation changed");
    const mail=acceptanceEmail(name,deadline,inviteUrl(id,deadline));
    const client=new Resend(apiKey);
    outcome="unknown";
    const {data,error}=await client.emails.send({
      from:"Elite Pocket PT <hello@elitepocketpt.com>",replyTo:"mike@elitepocketpt.com",to:email,...mail,
    },{idempotencyKey:"vip-approval/"+id+"/"+Date.parse(deadline)});
    if (!error && data?.id) {
      provider=data.id;
      outcome="accepted";
    } else if (error?.statusCode && [400,401,403,422,429].includes(error.statusCode)) {
      outcome="failed";
    }
  } catch {
    // Before submission this is a definite failure. After submission the outcome is ambiguous.
    // Never log a provider body, applicant details or a signed URL.
  }
  try {
    const result=await rpc<{state:State}>("vip_mail_finish",{...receipt,outcome,provider});
    return result.state;
  } catch {
    return "unknown";
  }
}

// A delivery claim requires an explicit provider event. Status reads never send mail.
export async function checkInvitation(request:Reservation):Promise<State> {
  const {provider}=await rpc<{provider:string}>("vip_mail_receipt",request);
  const apiKey=process.env.RESEND_API_KEY;
  if (!apiKey || !provider) return "unknown";
  const {data,error}=await new Resend(apiKey).emails.get(provider);
  if (error || !data || data.id!==provider) return "unknown";
  const outcome=data.last_event==="delivered" ? "delivered"
    : ["bounced","failed","canceled"].includes(data.last_event) ? "failed" : null;
  if (!outcome) return "accepted";
  return (await rpc<{state:State}>("vip_mail_receipt",{...request,provider,outcome})).state;
}
