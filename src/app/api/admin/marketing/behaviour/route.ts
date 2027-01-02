import { z } from "zod";
import { requireNewsletterAdmin } from "../../newsletter/auth";
import { behaviourEnabled } from "@/lib/marketing/behaviourServer";
import { createMarketingClient } from "@/lib/marketing/server";
import { websiteReport, type Source } from "@/lib/marketing/behaviourReport";
import { pageNames } from "@/lib/marketing/behaviour";
import { verifiedFacts } from "@/lib/marketing/websiteOutcomes";

// First production promotion of the consented website collector (dpl_F6rk5Uw79J5WYzLH1mZiBvsPvwyA).
// The earliest event can move or disappear after exclusions, revocation or expiry.
const activatedAt = Date.parse("2027-01-02T05:15:37.139Z");
const retentionMs = 30 * 86400000; // marketing_attribution.website_report

const filter = z.string().regex(/^[a-zA-Z0-9_-]{0,200}$/).default("");
const schema = z.strictObject({
  from:z.iso.date(), to:z.iso.date(), page:z.enum(Object.keys(pageNames) as (keyof typeof pageNames)[]),
  device:z.enum(["mobile","desktop",""]).default(""), country:z.string().regex(/^([A-Z]{2})?$/).default(""),
  campaign:filter, source:filter, ad:filter,
});
function reply(body: unknown,status = 200) {
  return Response.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Authorization, Cookie"}});
}
export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request,{routeName:"marketing-website-behaviour"});
    if ("error" in admin) return reply({},admin.error?.status ?? 503);
    const query = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return reply({},400);
    const {from,to,...filters} = query.data;
    const lo = Date.parse(from+"T00:00:00+04:00");
    const hi = Date.parse(to+"T00:00:00+04:00")+86400000;
    const now = Date.now();
    if (hi<=lo || hi-lo>366*86400000 || lo>now) return reply({},400);
    const respond = (data:unknown) => reply({schema_version:1,data,retrieved_at:new Date().toISOString()});
    if (!behaviourEnabled()) return respond({state:"disabled"});
    const {data,error} = await createMarketingClient().rpc("marketing_website_report_v1",{
      lo:new Date(lo).toISOString(),hi:new Date(hi).toISOString(),
    }).abortSignal(AbortSignal.any([request.signal,AbortSignal.timeout(10000)]));
    if (error || !Array.isArray(data?.facts) || !Array.isArray(data?.batches)) throw Error();
    const source: Source = data;
    const start = Math.max(activatedAt, now-retentionMs);
    const coverageFrom = new Date(start).toISOString();
    if (hi<=start) return respond({state:"history",coverageFrom});
    if (source.batches.length>20000) return respond({state:"limit"});
    const daily = await createMarketingClient().rpc("marketing_website_totals_v1",{
      lo:from,hi:to,selected:filters.page,
    }).abortSignal(AbortSignal.any([request.signal,AbortSignal.timeout(10000)]));
    if (daily.error || !Array.isArray(daily.data)) throw Error();
    if (daily.data.length>20000) return respond({state:"limit"});
    const verified = await verifiedFacts(source.facts,hi);
    return respond({state:"ok",coverageFrom,partial:lo<start,
      report:websiteReport({...source,facts:verified.facts},filters,verified.unavailable,daily.data)});
  } catch { return reply({error:"Website behaviour unavailable"},503); }
}
