import { z } from "zod";
import { adminDb,answer } from "@/lib/admin/server";
import { band, destinations, fulfil } from "@/lib/commercial/band";
import { readObject } from "@/lib/newsletterDelivery/service";
import type { BandOrder } from "@/lib/eliteBandPricing";

const version=z.number().int().nonnegative();
const amount=z.number().int().min(0).max(10000000).optional();
const reference={id:z.uuid(),revision:version};
const command=z.discriminatedUnion("op",[
  z.object({op:z.literal("configure"),revision:version,on_hand:z.number().int().min(0).max(10000),
    enabled:z.boolean(),countries:z.array(z.string()).min(1).max(destinations.length)
      .refine(xs=>xs.join(",")==="*" || xs.every(x=>destinations.includes(x)))}).strict(),
  z.object({op:z.literal("dispatch"),...reference,tracking:z.string().trim().max(100).regex(/^[^\r\n]*$/)}).strict(),
  z.object({op:z.literal("costs"),...reference,costs:z.object({hardware:amount,delivery:amount,fee:amount}).strict()}).strict(),
  z.object({op:z.literal("retry"),...reference}).strict(),
]);
export async function GET(r:Request){
  const auth=await adminDb(r);
  if(auth.denied) return auth.denied;
  try {return answer(await band("admin"));} catch {return answer({},503);}
}
export async function POST(r:Request){
  const auth=await adminDb(r);
  if(auth.denied) return auth.denied;
  try {
    const input=command.safeParse(await readObject(r,4096));
    if(!input.success) return answer({},400);
    const {op,...p}=input.data;
    const row=await band<BandOrder & {conflict?:boolean}>(op==="retry"?"read":op,p);
    if(row.conflict) return answer({},409);
    if(op==="dispatch" || op==="retry") await fulfil(row);
    return answer({ok:true});
  } catch {return answer({},503);}
}
