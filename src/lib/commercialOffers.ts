// Public display terms only. Payment, admission and access are checked by their owners.
export const displayRevision = "2026-12-21";
// Original English badges from developer.apple.com and play.google.com.
// Google's supplied PNG includes transparent space around the badge.
export const appStores = [
  {
    store: "apple", label: "Apple App Store", alt: "Download on the App Store",
    href: "https://apps.apple.com/ae/app/elite-pocket-pt/id6761879840",
    badge: "/store-badges/app-store.svg", width: 156, height: 52,
  },
  {
    store: "google", label: "Google Play", alt: "Get it on Google Play",
    href: "https://play.google.com/store/apps/details?id=com.elitepocketpt.app",
    badge: "/store-badges/google-play.png", width: 200, height: 77,
  },
] as const;
export const iosTrialNotice =
  "Eligible new subscribers receive a 3-day free trial automatically when subscribing through the iOS app.";

export const billingOptions = {
  monthly: { label: "Monthly", price: "$29", period: "month" },
  annual: { label: "Annual", price: "$199", period: "year" },
} as const;
export type BillingInterval = keyof typeof billingOptions;
export const offers = {
  membership: {
    name: "App Membership",
    audience: "For independent progress",
    summary: "Our most affordable way to work together. Follow a complete coaching system with structured training and personalised nutrition targets.",
    support: "Weekly coaching feedback in the app",
    commitment: "Monthly or annual membership",
    detailsTitle: "What’s included",
    details: "Track recovery, mobility and progress alongside your training and meals. Review your week, see what to adjust and stay connected with the community.",
    action: "Start Your Membership",
  },
  challenge: {
    name: "6-Week Transformation Challenge",
    audience: "For a focused six-week commitment",
    summary: "Follow a dedicated six-week training programme with individual nutrition targets and full app access throughout the challenge.",
    support: "Weekly feedback and direct support from Coach Mike",
    commitment: "Six weeks · No automatic renewal",
    detailsTitle: "How the six weeks work",
    details: "Work towards a defined goal and track your progress over six weeks. You don’t need an existing membership. After the challenge, you decide whether to continue with coaching.",
    action: "Join the Six-Week Transformation",
    standardCents: 19900,
    promotionCents: 9950,
    code: "INTENT50",
    promo: "Get 50% off your first Six-Week Transformation Challenge with code INTENT50.",
    deadline: "Registration closes 31 December 2026 at 23:59 Dubai time.",
    closesAt: Date.parse("2027-01-01T00:00:00+04:00"),
    startsOn: "2027-01-01",
    endsOn: "2027-02-11",
    detailsPath: "/6-week-transformation",
  },
  vip: {
    name: "VIP Coaching",
    audience: "For individual coaching with Mike",
    summary: "Coach Mike writes your individual training programme and nutrition plan. Full app membership is included.",
    support: "Two private coaching calls each month",
    commitment: "Monthly coaching · Application required",
    detailsTitle: "How personal coaching works",
    details: "Work directly with Mike to plan your training, discuss your nutrition and review your progress. Existing members can apply too when applications open.",
    action: "Apply for VIP Coaching",
    waitingAction: "Join the VIP Waiting List",
    monthlyCents: 19900,
    capacity: 10,
  },
} as const;

export const usd = (cents: number) => "$" + (cents / 100).toFixed(cents % 100 ? 2 : 0);
