import { loadPublishedPostWorkoutWebinar, postWorkoutJson } from "@/lib/postWorkoutWebinarAccess";
import { createPostWorkoutWebinarSession, postWorkoutRegistrationResponse, verifyWebinarLink } from "@/lib/postWorkoutWebinarSession";
import { readObject } from "@/lib/newsletterDelivery/service";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if ((origin && new URL(request.url).origin !== origin) || request.headers.get("sec-fetch-site") === "cross-site")
    return postWorkoutJson({ error: "Invalid origin" }, 403);
  const body = await readObject(request, 1024).catch(() => null);
  const key = verifyWebinarLink(body?.token);
  if (!key) return postWorkoutJson({ error: "Invalid or expired link" }, 403);
  const available = await loadPublishedPostWorkoutWebinar();
  if (available.response) return available.response;
  const token = createPostWorkoutWebinarSession(key);
  return token ? postWorkoutRegistrationResponse(token) : postWorkoutJson({ error: "Unavailable" }, 503);
}
