import "server-only";
import { isIP } from "node:net";

export function getMarketingRequestIdentity(
  request: Request
): string | null {
  if (process.env.NODE_ENV === "development") {
    return "local-development";
  }

  if (process.env.VERCEL !== "1") {
    return null;
  }

  const address = request.headers
    .get("x-vercel-forwarded-for")
    ?.trim();

  if (!address || !isIP(address)) {
    return null;
  }

  return address;
}
