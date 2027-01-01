import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { Resend } from "resend";
import { serviceClient } from "@/lib/newsletterDelivery/service";
import { origin, sign } from "@/lib/vipCoaching/intakeServer";
import { bandOptions, type Product, type BandOrder } from "@/lib/eliteBandPricing";
import { checked, configured, enabled, liveMode, provider } from "./stripe";

// Stripe's Checkout shipping destinations, excluding its unknown-region sentinel.
export const destinations="AC AD AE AF AG AI AL AM AO AQ AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CV CW CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VN VU WF WS XK YE YT ZA ZM ZW".split(" ");
const live={"member":{"product":"eppt_elite_band_member_v1","price":"price_1UsxBpLuPG1NFWds5YRVHp6P","cents":10400},"bundle":{"product":"eppt_elite_band_bundle_v1","price":"price_1UsxBsLuPG1NFWdsO12Sg6e3","cents":26900}};
const test={"member":{"product":"eppt_elite_band_member_v1","price":"price_1UsxBaLnxHPzqcwqAVBj9X5m","cents":10400},"bundle":{"product":"eppt_elite_band_bundle_v1","price":"price_1UsxBdLnxHPzqcwqlcNIlTbz","cents":26900}};
const catalog=()=>liveMode()?live:test;
const offer=()=>enabled("vip")?"vip":"challenge";
export function ready(){
  const url=process.env.SB_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  return !!process.env.RESEND_API_KEY && configured(offer()) &&
    (liveMode()?url?.replace(/\/$/,"")==="https://bbxhhjyvzwkddazcioqr.supabase.co":url?.startsWith("http://127.0.0.1:"));
}

export async function band<T=BandOrder>(op:string,p:Record<string,unknown>={}){
  if (!ready()) throw Error("Band service unavailable");
  const {data,error}=await serviceClient().rpc("elite_band_v1",{op,p});
  if (error || !data) throw Error("Band operation failed: "+op);
  return data as T;
}

function match(ok:unknown):asserts ok {
  if (!ok) throw Error("Band receipt mismatch");
}

export async function openCheckout(request:Request,sku:Product){
  let uid:string|undefined,email:string|undefined;
  if (sku==="member"){
    const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return {error:"Sign in with your app account to check membership.",status:401};
    const {data:{user},error}=await serviceClient().auth.getUser(token);
    if (error || !user?.email_confirmed_at || !user.email) return {error:"Sign in again to verify your app membership.",status:401};
    uid=user.id; email=user.email.trim().toLowerCase();
  }
  const stripe=provider(offer(),true);
  const item=catalog()[sku];
  const site=origin()+"/elite-band";
  const source=sign("elite-band:"+(request.headers.get("x-vercel-forwarded-for")||request.headers.get("x-real-ip")||"local").split(",")[0]);
  const id=randomUUID();
  const o=await band<BandOrder & {closed?:boolean;ineligible?:boolean;limit?:boolean}>("reserve",{id,sku,uid,email,source});
  if(o.closed) return {error:"No bands available right now.",status:409};
  if(o.ineligible) return {error:"An active app membership is required for this price. Check your signed-in account or choose the bundle.",status:403};
  if(o.limit) return {error:"Please finish your open checkout or try again in 31 minutes.",status:429};
  match(o.id===id && o.state==="held");
  const countries=o.countries[0]==="*"?destinations:o.countries;
  const metadata={elite_band_order:id,sku};
  let session:Stripe.Checkout.Session|undefined;
  try {
    session=await checked(stripe,()=>stripe.checkout.sessions.create({
      mode:"payment",customer_email:email,phone_number_collection:{enabled:true},
      shipping_address_collection:{allowed_countries:countries as NonNullable<Stripe.Checkout.SessionCreateParams["shipping_address_collection"]>["allowed_countries"]},
      line_items:[{price:item.price,quantity:1}],metadata,payment_intent_data:{metadata},
      adaptive_pricing:{enabled:false},expires_at:Math.floor(Date.now()/1000)+1860,
      success_url:site+"?checkout=returned#buy",cancel_url:site+"?checkout=cancelled&hold="+id+"#buy",
      integration_identifier:"eppt_band_"+id.slice(0,8).replace(/\d/g,d=>"ghijklmnop"[Number(d)]),
    },{idempotencyKey:"band/"+id}));
    match(session.livemode===liveMode() && session.mode==="payment" && session.currency==="usd" &&
      session.amount_total===bandOptions[sku].cents && session.url?.startsWith("https://checkout.stripe.com/"));
    await band("attach",{id,session:session.id});
    return {url:session.url,hold:id,release:sign("band-release:"+id)};
  } catch(error){
    // Never expose a URL until it is attached. Avoid releasing a potentially payable session.
    if (!session) await band("release",{id});
    else await stripe.checkout.sessions.expire(session.id).catch(()=>null);
    throw error;
  }
}

// Stripe’s Back link returns to the issuing tab. A URL alone cannot release
// stock. Expire the exact open session before releasing its reservation.
export async function cancelBand(id:string,release:string){
  if(release!==sign("band-release:"+id)) return false;
  const o=await band("read",{id});
  if(o.state==="released") return true;
  if(o.state!=="held" || !o.session_id) return false;
  const stripe=provider(offer(),true);
  const session=await checked(stripe,()=>stripe.checkout.sessions.retrieve(o.session_id));
  match(session.livemode===liveMode() && session.metadata?.elite_band_order===id);
  if(session.payment_status!=="unpaid" || session.status==="complete") return false;
  const result=session.status==="open"?await stripe.checkout.sessions.expire(session.id):session;
  if(result.status!=="expired" || result.payment_status!=="unpaid") return false;
  return (await band("release",{id,session:session.id})).state==="released";
}

type Mail="customer"|"owner"|"dispatch";
const support="mike@elitepocketpt.com";
async function notify(o:BandOrder,kind:Mail){
  if (o.messages[kind]) return;
  match(o.state==="paid" && o.paid_at && (kind!=="dispatch"||o.dispatched_at));
  const owner=kind==="owner", dispatched=kind==="dispatch", ref=o.id.slice(0,8).toUpperCase();
  const item=bandOptions[o.sku].name;
  const text=[
    owner?"A verified Elite Band order is ready for review.":dispatched?"Your Elite Band is on its way.":"Thank you for your order. Your payment is confirmed.",
    "Order "+ref+" · "+item+" · USD "+(o.cents/100).toFixed(2)+" · Delivery included.",
    owner?origin()+"/admin/elite-band":dispatched?(o.tracking?"Tracking reference: "+o.tracking:"Reply if you need help with delivery."):"We’ll email you again when your band is dispatched.",
    kind==="customer" && o.sku==="bundle"?
      "Your prepaid app access is active until "+o.expires_at!.slice(0,10)+" (UTC). This package does not renew. Existing subscriptions are unchanged. Sign in to Elite Pocket PT using this email. If you’re new, visit "+origin()+"/login, enter this email and select Forgot password? to set your password securely. Then open the app and sign in.":null,
    !owner?"Questions? Reply to this email for help.":null,
  ].filter(Boolean).join("\n\n");
  // Sandbox mail is confined to the local test transport.
  if (!liveMode() && (process.env.RESEND_API_KEY!=="re_local_only" || !o.email.endsWith("@example.test"))) throw Error("Test mail blocked");
  const {data,error}=await new Resend(process.env.RESEND_API_KEY).emails.send({
    from:"Elite Pocket PT <hello@elitepocketpt.com>",replyTo:support,to:owner?support:o.email,
    subject:(owner?"Paid Elite Band order":dispatched?"Your Elite Band has shipped":"Your Elite Band order is confirmed")+" · "+ref,text,
  },{idempotencyKey:"band/"+o.id+"/"+kind});
  if(error || !data?.id) throw Error("Band email pending");
  await band("sent",{id:o.id,kind,receipt:data.id});
}

async function activate(o:BandOrder){
  if(o.state!=="paid") return;
  const id=o.id;
  if(o.sku==="bundle" && !o.activated_at){
    let linked=await band<BandOrder & {missing?:boolean}>("activate",{id});
    if(linked.missing){
      // Same inbox-controlled onboarding as VIP. Never change an existing password.
      await serviceClient().auth.admin.createUser({
        email:o.email,password:randomBytes(40).toString("base64url")+"aA7!",email_confirm:true,
        app_metadata:{elite_band_order:id},user_metadata:{full_name:o.delivery.name,skip_automatic_newsletter:true},
      });
      linked=await band("activate",{id});
    }
    match(linked.owner_id && linked.activated_at && linked.expires_at);
    o=linked;
  }
  match(o.owner_id);
  await Promise.all([notify(o,"customer"),o.dispatched_at?notify(o,"dispatch"):null]);
}

export async function fulfil(o:BandOrder){
  if(o.state!=="paid") return;
  // A verified payment needs owner attention even when account linking needs review.
  const results=await Promise.allSettled([notify(o,"owner"),activate(o)]);
  if(results.some(result=>result.status==="rejected")) throw Error("Order follow-up pending");
}

// Only invoked after the existing commercial route authenticates the raw event.
export async function bandEvent(s:Stripe,event:Stripe.Event){
  if(!["checkout.session.completed","checkout.session.async_payment_succeeded",
    "checkout.session.async_payment_failed","checkout.session.expired"].includes(event.type)) return false;
  const object=event.data.object as Stripe.Checkout.Session;
  const id=object.metadata?.elite_band_order;
  if(!id) return false;
  const o=await band("read",{id});
  match(o.session_id===object.id && event.livemode===liveMode());
  const session=await checked(s,()=>s.checkout.sessions.retrieve(object.id,{
    expand:["line_items","payment_intent.latest_charge"],
  }));
  const line=session.line_items?.data[0],item=catalog()[o.sku];
  match(session.mode==="payment" && session.livemode===liveMode() && session.metadata?.elite_band_order===id &&
    session.metadata.sku===o.sku && session.currency==="usd" && session.amount_total===item.cents &&
    !session.total_details?.amount_shipping && !session.total_details?.amount_discount &&
    line?.price?.id===item.price && line.price.product===item.product && line.quantity===1 &&
    session.line_items?.data.length===1 && !session.line_items.has_more);
  if(session.payment_status!=="paid"){
    if(session.status==="expired" || event.type==="checkout.session.async_payment_failed")
      await band("release",{id,session:session.id});
    return true;
  }
  const pi=session.payment_intent, ship=session.collected_information?.shipping_details;
  const customer=session.customer_details;
  match(session.status==="complete" && pi && typeof pi!=="string" && pi.status==="succeeded" &&
    pi.metadata.elite_band_order===id && pi.currency==="usd" && pi.amount_received===item.cents);
  const charge=pi.latest_charge;
  match(charge && typeof charge!=="string" && charge.paid && charge.captured && charge.amount_captured===item.cents &&
    ship?.name && ship.address.line1 && ship.address.country && customer?.phone && customer.email);
  const order=await band("paid",{id,sku:o.sku,session:session.id,payment:pi.id,charge:charge.id,cents:item.cents,
    paid:new Date(charge.created*1000).toISOString(),email:o.sku==="member"?o.email:customer.email,
    delivery:{name:ship.name,phone:customer.phone,address:ship.address}});
  if(charge.disputed || charge.refunded) await band("flag",{id,payment:pi.id,state:charge.disputed?"disputed":"refunded"});
  else await fulfil(order);
  return true;
}
