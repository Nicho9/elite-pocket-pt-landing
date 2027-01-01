import { z } from "zod";
import { type Stock } from "@/lib/eliteBandPricing";
import { origin } from "@/lib/vipCoaching/intakeServer";
import { band, cancelBand, openCheckout, ready } from "@/lib/commercial/band";
import { liveMode } from "@/lib/commercial/stripe";
import { json, readObject } from "@/lib/newsletterDelivery/service";

export async function GET(){
  try {
    const {enabled,available,countries}=await band<Stock>("availability");
    return json({enabled,available:available>0,countries,test:!liveMode()});
  } catch { return json({enabled:false,available:false}); }
}
export async function POST(request:Request){
  try {
    if(request.headers.get("origin")!==origin() || !request.headers.get("content-type")?.startsWith("application/json")) return json({},403);
    const input=z.union([
      z.object({sku:z.enum(["member","bundle"])}).strict(),
      z.object({hold:z.uuid(),release:z.string().length(43)}).strict(),
    ]).safeParse(await readObject(request,512));
    if(!input.success) return json({},400);
    if(!ready()) throw Error();
    if("hold" in input.data) return json({released:await cancelBand(input.data.hold,input.data.release)});
    const result=await openCheckout(request,input.data.sku);
    return "error" in result?json({error:result.error},result.status):json(result);
  } catch { return json({error:"Checkout is temporarily unavailable. Please try again."},503); }
}
