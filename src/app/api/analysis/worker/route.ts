import { json, workerAuthorized } from "@/lib/newsletterDelivery/service";
import { deliver } from "@/lib/analysis/mail";
import { failure, rpc } from "@/lib/analysis/server";
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!workerAuthorized(request, process.env.ANALYSIS48_WORKER_SECRET ?? "")) return json({}, 401);
  try {
    await rpc("cleanup");
    const until = Date.now() + 32000;
    let sent = 0;
    while (sent < 10 && Date.now() < until && await deliver()) sent++;
    return json({ sent });
  } catch (e) {
    return failure(e);
  }
}
