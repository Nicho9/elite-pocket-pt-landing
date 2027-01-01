import { upgradeWebSocket } from "@vercel/functions";
import type { NextRequest } from "next/server";
import { failure, origin, owner, Problem, sign } from "@/lib/analysis/server";
import { relay } from "@/lib/analysis/live";

export const runtime = "nodejs";
export const maxDuration = 90;

export async function GET(request: NextRequest) {
  try {
    if (request.headers.get("origin") !== origin() ||
      request.headers.get("sec-fetch-site") === "cross-site") {
      throw new Problem("Open your diary on the EPPT website.", 403);
    }
    const { id } = await owner(request);
    const scope = sign("scope/" + id);
    return await upgradeWebSocket(client => relay(client, id, scope), { maxPayload: 2400 });
  } catch (error) {
    return failure(error);
  }
}
