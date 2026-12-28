import { loadPublishedPostWorkoutWebinar, postWorkoutJson, requirePostWorkoutRegistration } from "@/lib/postWorkoutWebinarAccess";
import { webinarBrowserKey } from "@/lib/postWorkoutWebinarSession";
import { readObject } from "@/lib/newsletterDelivery/service";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if ((origin && new URL(request.url).origin !== origin) || request.headers.get("sec-fetch-site") === "cross-site")
    return postWorkoutJson({ error: "Invalid origin" }, 403);
  const body = await readObject(request, 4096).catch(() => null);
  const sections = body?.sections;
  if (!Array.isArray(sections) || sections.length > 64 ||
      sections.some(id => typeof id !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))
    return postWorkoutJson({ error: "Invalid progress" }, 400);
  try {
    const member: {id?: string} = {};
    const denied = await requirePostWorkoutRegistration(request, member);
    if (denied) return denied;
    const available = await loadPublishedPostWorkoutWebinar();
    if (available.response) return available.response;
    const key = webinarBrowserKey(request);
    if (!key && !member.id) return postWorkoutJson({ local: true });
    const { data, error } = await available.client.rpc("post_workout_progress_v1", {
      p: { sections, key, member: member.id },
    });
    if (!error && data) return postWorkoutJson({ ...data, member: !!member.id });
    if (error?.message === "invalid_sections") return postWorkoutJson({ error: "Invalid progress" }, 400);
  } catch { /* Allow explicit learner retry. */ }
  return postWorkoutJson({ error: "Progress unavailable" }, 503);
}
