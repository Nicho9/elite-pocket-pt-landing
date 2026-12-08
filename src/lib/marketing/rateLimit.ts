import "server-only";
import { createHmac } from "node:crypto";
import { createMarketingClient } from "./server";

type RateLimitScope = "session_creation" | "touchpoint";

export async function allowMarketingRequest(
  scope: RateLimitScope,
  subject: string
): Promise<boolean> {
  const secret = process.env.MARKETING_SESSION_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Marketing security is not configured.");
  }

  if (!subject || subject.length > 256) {
    return false;
  }

  const subjectKey = createHmac("sha256", secret)
    .update("marketing-rate-limit:" + scope + ":" + subject)
    .digest("hex");

  const client = createMarketingClient();

  const { data, error } = await client.rpc(
    "marketing_rate_limit_v1",
    {
      p_scope: scope,
      p_subject_key: subjectKey,
    }
  );

  if (error) throw error;

  return data === true;
}
