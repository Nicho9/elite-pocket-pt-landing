import { z } from "zod";
import { requireNewsletterAdmin } from "../../newsletter/auth";
import { failure, rpc } from "@/lib/analysis/server";
import { json } from "@/lib/newsletterDelivery/service";

export async function GET(request: Request) {
  try {
    const admin = await requireNewsletterAdmin(request, { routeName: "marketing-analysis" });
    if ("error" in admin) return admin.error ?? json({}, 403);

    const params = new URL(request.url).searchParams;
    const result = (data: unknown) => json({ schema_version: 1, retrieved_at: new Date().toISOString(), data });
    if (params.has("id")) {
      const id = z.uuid().safeParse(params.get("id"));
      if (!id.success) return json({}, 400);
      const { participant } = await rpc("participant", { id: id.data });
      return participant ? result(participant) : json({}, 404);
    }
    if (params.has("page")) {
      const page = z.coerce.number().int().min(1).max(100000).safeParse(params.get("page"));
      if (!page.success) return json({}, 400);
      const size = 25;
      const { rows } = await rpc<{ rows: unknown[] }>("participants", { offset: (page.data - 1) * size });
      return result({ rows: rows.slice(0, size), more: rows.length > size });
    }
    return result(await rpc("metrics"));
  } catch (e) {
    return failure(e);
  }
}
