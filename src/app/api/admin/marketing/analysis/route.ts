import { requireNewsletterAdmin } from "../../newsletter/auth";
import { failure, rpc } from "@/lib/analysis/server";
import { json } from "@/lib/newsletterDelivery/service";
export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, { routeName: "marketing-analysis" });
    if ("error" in admin) return admin.error ?? json({}, 403);
    return json({ schema_version: 1, retrieved_at: new Date().toISOString(), data: await rpc("metrics") });
  } catch (e) {
    return failure(e);
  }
}
