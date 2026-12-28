import { requireNewsletterAdmin } from "../../newsletter/auth";
import { serviceClient, json, readObject } from "@/lib/newsletterDelivery/service";

// Read-only POST keeps private lead searches out of request URLs.
export async function POST(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, { routeName: "webinar-registrations" });
    if ("error" in admin) return admin.error;
    const query = await readObject(request, 2048).catch(() => null);
    if (!query || typeof query.search !== "string" || query.search.length > 160 ||
        typeof query.offset !== "number" || !Number.isSafeInteger(query.offset) ||
        query.offset < 0 || query.offset > 1000000) return json({ error: "Invalid filter" }, 400);
    const { data, error } = await serviceClient().rpc("post_workout_report_v1", {
      p: { directory: true, search: query.search.trim(), offset: query.offset },
    }).abortSignal(AbortSignal.any([request.signal, AbortSignal.timeout(8000)]));
    if (!error && Array.isArray(data?.directory?.rows)) return json(data);
  } catch { /* Return no private details on failure. */ }
  return json({ error: "Registration reporting unavailable" }, 503);
}
