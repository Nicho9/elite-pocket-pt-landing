// Website-only editorial configuration. Populate only after media, wording and
// usage rights are approved. Empty video slots render labelled, non-playable art.
export type SalesVideo = {
  id: string;
  title: string;
  description: string;
  approved: boolean;
  src: string;
  poster: string;
  captions: string;
  transcript: string;
  /** Measured duration of the approved file, never the production brief's target. */
  durationSeconds: number;
  orientation: "landscape" | "portrait";
};

export type SalesTestimonial = {
  slot?: "01" | "02" | "03" | "04";
  memberName: string;
  category: string;
  marketingConsentConfirmed: boolean;
  quote?: string;
  video: SalesVideo;
};

export type SalesPhoto = { src: string; alt: string; width: number; height: number; approved: boolean };
export type SalesMediaConfig = {
  coach?: SalesVideo;
  /** Independent of the three published coach episodes. Absent until approved. */
  workWithUs?: SalesVideo;
  /** Legacy editorial input only. Published philosophy sources always take precedence. */
  philosophy?: Partial<Record<"nutrition" | "training" | "longevity", SalesVideo>>;
  demos: Partial<Record<"walkthrough" | "exercise" | "food" | "health" | "progress", SalesVideo>>;
  testimonials: SalesTestimonial[];
  experiencePhotos: Partial<Record<"olympic" | "football" | "ufc" | "crossfit", SalesPhoto>>;
  problemPhotos: Partial<Record<"training" | "nutrition" | "recovery" | "connected" | "cost", SalesPhoto>>;
  peopleWorkedWith?: { label: string; approved: boolean };
};

export const postWorkoutSalesMedia: SalesMediaConfig = {
  demos: {},
  testimonials: [],
  experiencePhotos: {},
  problemPhotos: {},
};

// Exact listing URLs already used in src/app/page.tsx and src/lib/newsletterHtml.ts.
// Website presentation only; no change to store products or billing configuration.
export const POST_WORKOUT_APP_DOWNLOADS = [
  { store: "apple", label: "Apple App Store", href: "https://apps.apple.com/ae/app/elite-pocket-pt/id6761879840" },
  { store: "google", label: "Google Play Store", href: "https://play.google.com/store/apps/details?id=com.elitepocketpt.app" },
] as const;

// Production briefs, not available media. Filenames alone never enable a player.
export const coachEpisodeBriefs = [
  { key: "founder", title: "Why I Created Elite Pocket PT", filename: "coach-mike-why-i-created-elite-pocket-pt.mp4", targetDuration: "90–120 seconds" },
  { key: "nutrition", title: "My Nutrition Philosophy", filename: "coach-mike-nutrition-philosophy.mp4", targetDuration: "60–90 seconds" },
  { key: "training", title: "My Training Philosophy", filename: "coach-mike-training-philosophy.mp4", targetDuration: "60–90 seconds" },
] as const;
export const testimonialBriefs = Array.from({ length: 4 }, (_, index) => ({
  slot: String(index + 1).padStart(2, "0"),
  filename: `elite-pocket-pt-testimonial-${String(index + 1).padStart(2, "0")}.mp4`,
}));

function safeAsset(value: string) {
  return /^\/(?!\/)/.test(value) || /^https:\/\//.test(value);
}

export function isApprovedSalesVideo(video?: SalesVideo): video is SalesVideo {
  return !!video && video.approved === true && !!video.title?.trim() && !!video.transcript?.trim() &&
    Number.isFinite(video.durationSeconds) && video.durationSeconds > 0 &&
    [video.src, video.poster, video.captions].every(safeAsset);
}

// The dedicated video is never inferred from a storage object or a demo.
// Require the reviewed three-file package in addition to all editorial gates.
const workWithUsBase = "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/post-workout-nutrition/coach-mike-how-to-work-with-us";
export function isWorkWithUsVideo(video?: SalesVideo): video is SalesVideo {
  return isApprovedSalesVideo(video) && video.title === "How to Work With Us" &&
    video.orientation === "landscape" && !!video.description?.trim() &&
    video.src === workWithUsBase + ".mp4" && video.poster === workWithUsBase + "-poster.jpg" &&
    video.captions === workWithUsBase + ".en.vtt";
}

export function isApprovedSalesPhoto(photo?: SalesPhoto): photo is SalesPhoto {
  return !!photo && photo.approved === true && safeAsset(photo.src) && !!photo.alt.trim() && photo.width > 0 && photo.height > 0;
}
