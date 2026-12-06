/** Public marketing navigation. Account and learner flows retain their own controls. */
export function publicNavigation(home = false, systemAnchor = "integrated-system") {
  const anchor = (id: string) => `${home ? "" : "/"}#${id}`;
  return [
    { label: "How It Works", href: anchor("how-it-works") },
    { label: "App Tutorials", href: "/how-to" },
    { label: "System", href: anchor(systemAnchor) },
    { label: "Pricing", href: anchor("pricing") },
    { label: "VIP Webinars", href: "/vip-webinars" },
    { label: "Consultations", href: "/consultations" },
    { label: "Newsletter", href: "/newsletter" },
    { label: "Login", href: "/login" },
    { label: "Get Started", href: anchor("get-started") },
  ];
}
