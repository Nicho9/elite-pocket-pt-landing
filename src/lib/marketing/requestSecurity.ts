import "server-only";

export function isTrustedMarketingOrigin(
  request: Request
): boolean {
  const origin = request.headers.get("origin");

  if (!origin) return false;

  const allowedOrigins = new Set([
    "https://www.elitepocketpt.com",
    "https://elitepocketpt.com",
  ]);

  if (process.env.NODE_ENV === "development") {
    allowedOrigins.add("http://localhost:3000");
    allowedOrigins.add("http://127.0.0.1:3000");
  }

  const fetchSite = request.headers.get("sec-fetch-site");

  if (fetchSite && fetchSite !== "same-origin") {
    return false;
  }

  return (
    allowedOrigins.has(origin) &&
    origin === new URL(request.url).origin
  );
}
