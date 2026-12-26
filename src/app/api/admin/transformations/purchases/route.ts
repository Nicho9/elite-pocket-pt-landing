import { requireNewsletterAdmin } from "../../newsletter/auth";
import { handle, rpc } from "@/lib/vipCoaching/intakeServer";

export const dynamic = "force-dynamic";
export async function GET(request:Request) {
  const admin=await requireNewsletterAdmin(request,{routeName:"transformations",requireServiceRole:false});
  if ("error" in admin) return admin.error;
  return handle(()=>rpc("challenge_purchases",{actor:admin.adminUserId}),"Could not load six-week purchases.");
}
