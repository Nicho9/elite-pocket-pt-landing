/** Public marketing links only. Preserve newsletter's legacy System destination. */
export function publicNavigation(home = false, systemAnchor = "integrated-system") {
  const anchor = (id: string) => (home ? "" : "/") + "#" + id;
  return [
    { key: "ways", label: "Ways to Work With Us", href: anchor("pricing") },
    { key: "webinars", label: "Free Webinars", href: "/vip-webinars" },
    { key: "how", label: "How It Works", href: anchor("how-it-works") },
    { key: "coach", label: "About Mike", href: anchor("coach-mike") },
    { key: "login", label: "Login", href: "/login" },
    { key: "tutorials", label: "App Tutorials", href: "/how-to", more: true },
    { key: "system", label: "System", href: anchor(systemAnchor), more: true },
    { key: "results", label: "Client Results", href: anchor("testimonials"), more: true },
    { key: "consultations", label: "Consultations", href: "/consultations", more: true },
    { key: "corporate", label: "Corporate Packages", href: anchor("corporate"), more: true },
    { key: "newsletter", label: "Newsletter", href: "/newsletter", more: true },
    { key: "band", label: "Elite Band", href: "/elite-band", more: true },
    { key: "support", label: "Support", href: "/support", more: true },
  ];
}
