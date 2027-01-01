export const managementAreas = [
  {id: "admin", title: "Users", href: "/admin"},
  {id: "vip", title: "VIP", href: "/admin/vip-clients"},
  {id: "newsletter", title: "Newsletter", href: "/admin/newsletter"},
  {id: "marketing", title: "Marketing", href: "/admin/marketing?section=overview"},
  {id: "leads", title: "Lead Magnets", href: "/admin/lead-magnets"},
  {id: "finance", title: "Revenue & Costs", href: "/admin/finance"},
] as const;
export type ManagementArea = (typeof managementAreas)[number]["id"];
export function activeManagementArea(pathname: string): ManagementArea {
  if (/^\/admin\/(webinars|consultations|transformations)(\/|$)/.test(pathname)) return "leads";
  if (pathname === "/admin/elite-band") return "finance";
  for (const area of managementAreas.slice(1)) {
    const [path] = area.href.split("?");
    if (pathname === path || pathname.startsWith(path + "/")) return area.id;
  }
  return "admin";
}

// Validate again when rendering Continue: the portal URL can be edited directly.
// API routes are excluded because even GET tracking endpoints can perform writes.
export function getAdminContinuation(value: string | null | undefined): string | null {
  if (!value || value.length > 2048 || value.trim() !== value || !value.startsWith("/") || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  const base = "https://management.invalid";
  try {
    const url = new URL(value, base);
    if (url.origin !== base) return null;
    let decoded = url.pathname;
    for (let depth = 0; depth < 8; depth += 1) {
      if (/[\\\u0000-\u001f\u007f]/.test(decoded) || decoded.startsWith("//")) return null;
      const decodedUrl = new URL(decoded, base);
      if (decodedUrl.origin !== base) return null;
      const path = decodedUrl.pathname.toLowerCase().replace(/\/+$/, "");
      if (["/api", "/login", "/reset-password", "/admin/portal"].some(
        (blocked) => path === blocked || path.startsWith(`${blocked}/`),
      )) return null;
      const next = decodeURIComponent(decoded);
      if (next === decoded) return `${url.pathname}${url.search}${url.hash}`;
      decoded = next;
    }
  } catch {
    return null;
  }
  return null;
}

export function getPostLoginDestination(role: string | null | undefined, redirect: string | null): string {
  if (role === "admin") {
    const continuation = getAdminContinuation(redirect);
    return continuation ? `/admin/portal?continue=${encodeURIComponent(continuation)}` : "/admin";
  }
  // Preserve the existing non-administrator navigation contract.
  return redirect && redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/account";
}
