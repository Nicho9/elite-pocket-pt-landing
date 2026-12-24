export const managementAreas = [
  {
    id: "admin",
    title: "Admin",
    href: "/admin",
    description: "Administration, app users and the complete picture of your business.",
    action: "Open dashboard",
  },
  {
    id: "vip-applications",
    title: "VIP Applications",
    href: "/admin/vip-clients/applications",
    description: "Review applicants, questionnaire answers and available coaching places.",
    action: "View applications",
  },
  {
    id: "vip",
    title: "VIP Clients",
    href: "/admin/vip-clients",
    description: "Personal coaching, individual programmes and client progress.",
    action: "View clients",
  },
  {
    id: "newsletter",
    title: "Newsletter",
    href: "/admin/newsletter",
    description: "Create campaigns, connect with your audience and track engagement.",
    action: "Manage newsletter",
  },
  {
    id: "webinars",
    title: "Webinars",
    href: "/admin/webinars",
    description: "Review your published catalogue. Creation and editing are coming later.",
    action: "View webinars",
  },
  {
    id: "consultations",
    title: "Consultations",
    href: "/admin/consultations",
    description: "Body composition, metabolic assessments and personalised reports.",
    action: "Manage consultations",
  },
  {
    id: "marketing",
    title: "Marketing",
    href: "/admin/marketing?section=overview",
    description: "Campaigns, customer acquisition and marketing performance.",
    action: "Manage marketing",
  },
] as const;

export type ManagementArea = (typeof managementAreas)[number]["id"];

export function activeManagementArea(pathname: string): ManagementArea | "portal" {
  if (pathname === "/admin/portal" || pathname.startsWith("/admin/portal/")) return "portal";
  for (const area of managementAreas.slice(1)) {
    const [path] = area.href.split("?");
    if (pathname === path || pathname.startsWith(`${path}/`)) return area.id;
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
    return continuation ? `/admin/portal?continue=${encodeURIComponent(continuation)}` : "/admin/portal";
  }
  // Preserve the existing non-administrator navigation contract.
  return redirect && redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/account";
}
