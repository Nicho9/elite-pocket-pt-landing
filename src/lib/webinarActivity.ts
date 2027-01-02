import "server-only";
import type { Batch } from "./marketing/behaviour";
import { createMarketingClient } from "./marketing/server";
import { requirePostWorkoutRegistration } from "./postWorkoutWebinarAccess";
import { webinarBrowserKey } from "./postWorkoutWebinarSession";

// Called only after the website route verifies opt-in, origin, bearer and schema.
// Use the same identity precedence as the course progress endpoint. Never accept
// a learner, browser key or registration ID from the submitted event data.
export async function saveWebinarActivity(request: Request, session: string, batch: Batch,
  actor: string | null, country: string) {
  const key = webinarBrowserKey(request);
  if (!key) {
    if (!actor) return false;
    const member: { id?: string } = {};
    if (await requirePostWorkoutRegistration(request, member) || member.id !== actor) return false;
  }
  const { error, data } = await createMarketingClient().rpc("post_workout_activity_v1", {
    sid: session, payload: batch, actor, country, learner_key: key,
  }).abortSignal(AbortSignal.timeout(4000));
  if (error) throw Error("Webinar measurement unavailable");
  return data === true;
}
