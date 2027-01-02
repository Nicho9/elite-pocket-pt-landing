// Public vocabulary shared by the collector, API validator and aggregate report.
export const pages = {
  "/": "Homepage",
  "/vip-coaching/apply": "VIP application",
  "/vip-coaching/waitlist": "VIP waitlist",
  "/vip-coaching/invite": "VIP invitation",
  "/commercial/confirmation": "VIP confirmation",
  "/6-week-transformation": "Six-Week Transformation",
  "/6-week-transformation/confirmation": "Six-week confirmation",
  "/6-week-transformation/setup": "Six-week setup",
  "/48-hour-analysis": "48-Hour Analysis",
  "/48-hour-analysis/diary": "Analysis diary",
  "/vip-webinars": "Webinar catalogue",
  "/vip-webinars/post-workout-nutrition/register": "Masterclass registration",
  "/vip-webinars/post-workout-nutrition/access": "Masterclass access",
  "/vip-webinars/post-workout-nutrition": "Post-Workout Nutrition Masterclass",
  "/checkout/success": "Membership return",
  "/checkout/cancelled": "Membership cancellation",
} as const;
export type Page = keyof typeof pages;
export const webinar = "/vip-webinars/post-workout-nutrition";
export const pageNames = { ...pages, pricing: "Homepage · pricing" };
export const sectionNames = [
  "page","header","hero","coach-mike","pricing","membership-options","checkout","testimonials",
  "integrated-system","free-analysis","readiness","live-nutrition-score","how-it-works","system",
  "coaching","resources","corporate","newsletter","footer","registration","benefits","offers",
  "application","confirmation","access","steps","diary","lesson-1","lesson-2","lesson-3",
  "lesson-4","lesson-5","lesson-6","lesson-7","lessons","quiz",
] as const;
export const controls = [
  "button","link","summary","pricing","membership","web-checkout","apple","google","stripe",
  "vip","challenge","analysis","webinar","apply","register","open-diary","submit-diary",
  "confirm-diary","exit-diary","hero-play","hero-sound","play","continue","retry","close",
  "lesson-quiz","quiz-submit","quiz-review","video","founder","longevity","lesson-video",
  "testimonial","menu","support","login","privacy","terms","home","tutorials","newsletter",
  "consultations","elite-band","contact","integrated-system","next","previous",
] as const;
export const journeys = ["membership","vip","challenge","analysis","webinar","invitation"] as const;
export type Journey = typeof journeys[number];
export const videoKinds = ["manual","autoplay","quarter","half","threeQuarters","complete","error"] as const;
export const lessonKinds = ["opened","quizOpen","submitted","passed","completed"] as const;
export type Section = typeof sectionNames[number];
export type Control = typeof controls[number];
export type Signal = {
  ago?: number;
  score?: { correct: number; total: number };
  kind: "view" | "section" | "exit" | "depth" | "click" | "start" | "pricingEntry"
    | typeof videoKinds[number] | typeof lessonKinds[number];
  section: Section;
  control?: Control;
  slot?: number;
  journey?: Journey;
  x?: number;
  y?: number;
  depth?: number;
};
export type Device = "mobile" | "desktop";
export type Batch = {
  visit: string;
  page: Page;
  device: Device;
  touch: string | null;
  test: boolean;
  seq: number;
  events: Signal[];
};
export function pageJourney(page: Page): Journey | undefined {
  if (page === "/" || page.startsWith("/checkout")) return "membership";
  if (page.startsWith("/vip-webinars")) return "webinar";
  if (page.startsWith("/48-hour")) return "analysis";
  if (page.startsWith("/6-week")) return "challenge";
  if (page === "/vip-coaching/invite" || page === "/commercial/confirmation") return "invitation";
  if (page === "/vip-coaching/apply") return "vip";
}
export function lessonSection(n: number): Section {
  return n >= 1 && n <= 7 && Number.isInteger(n) ? ("lesson-" + n) as Section : "page";
}
