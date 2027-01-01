import { bandEvent } from "@/lib/commercial/band";
import { consume } from "@/lib/commercial/reconcile";
import { liveMode, enabled, configured, provider } from "@/lib/commercial/stripe";

export async function POST(r:Request) {
  const signature=r.headers.get("stripe-signature");
  if (!signature || Number(r.headers.get("content-length"))>1024*1024) return new Response(null,{status:400});
  if (!enabled("vip") && !configured("challenge")) return new Response(null,{status:503});
  const stripe=provider(enabled("vip")?"vip":"challenge",true);
  let event;
  try {
    const raw=await r.text();
    if (raw.length>1024*1024) throw Error();
    event=stripe.webhooks.constructEvent(raw,signature,process.env.COMMERCIAL_WEBHOOK_SECRET!,300);
    if (event.livemode!==liveMode() || event.account) throw Error();
  } catch { return new Response(null,{status:400}); }
  try {
    if (!await bandEvent(stripe,event)) await consume(stripe,event);
    return new Response(null,{status:204});
  } catch { return new Response(null,{status:503}); }
}
