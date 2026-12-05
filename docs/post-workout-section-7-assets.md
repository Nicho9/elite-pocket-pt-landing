# Section 7 video slots and app-download destinations

This inventory reflects the owner's latest correction: **seven visible non-playable placeholders**, integrated into Section 7 in development and production builds. There is no development-only media accordion. The former fourth coach episode and fifth/sixth testimonial slots are not rendered.

## Exact video slots

Proposed files live under `public/webinar-sales/`. A filename alone never activates playback.

| Slot | Filename | Orientation | Intended length | Placement / configuration |
|---|---|---|---|---|
| Why I Created Elite Pocket PT | `coach-mike-why-i-created-elite-pocket-pt.mp4` | 1920 × 1080 / 16:9 | 90–120 seconds | Immediately after the opening hero, before the authority showcase; `coach` |
| My Nutrition Philosophy | `coach-mike-nutrition-philosophy.mp4` | 1920 × 1080 / 16:9 | 60–90 seconds | Behind the System, before the interactive app showcase; `philosophy.nutrition` |
| My Training Philosophy | `coach-mike-training-philosophy.mp4` | 1920 × 1080 / 16:9 | 60–90 seconds | Alongside nutrition; `philosophy.training` |
| Client Testimonial 01 | `elite-pocket-pt-testimonial-01.mp4` | 1080 × 1920 / 9:16 | 30–60 seconds | Immediately after the product explorer; `testimonials` entry with `slot: "01"` |
| Client Testimonial 02 | `elite-pocket-pt-testimonial-02.mp4` | 1080 × 1920 / 9:16 | 30–60 seconds | Same section, `slot: "02"` |
| Client Testimonial 03 | `elite-pocket-pt-testimonial-03.mp4` | 1080 × 1920 / 9:16 | 30–60 seconds | Same section, `slot: "03"` |
| Client Testimonial 04 | `elite-pocket-pt-testimonial-04.mp4` | 1080 × 1920 / 9:16 | 30–60 seconds | Same section, `slot: "04"` |

All seven recordings remain unavailable. The cards contain branded CSS artwork, a decorative play symbol, a title, category, intended duration and **VIDEO TO BE ADDED**. No photograph, client identity, quotation, rating or result is invented. Cards have no play button, click handler, video element or keyboard tab stop. Intended duration is explicitly a production brief, never a claim about an existing recording.

Coach cards stack on mobile and form two columns from 768px. All four testimonials are visible: four columns from 1024px and two columns below that. There is no hidden fifth or sixth card or carousel dependency.

## Activating genuine media

The typed configuration remains in `src/app/vip-webinars/_components/postWorkoutSalesAssets.ts`.

For each recording, supply:

- Genuine owner-approved MP4 or approved HTTPS video URL.
- Matching approved `<basename>-poster.jpg` in the same orientation.
- Accurate `<basename>.en.vtt` captions.
- Approved `<basename>-transcript.txt`, entered as transcript text in the configuration.
- Measured positive `durationSeconds`, title and description, and `approved: true` only after approval.
- For testimonials, the approved actual name and category, explicit `marketingConsentConfirmed: true`, portrait orientation, and optional approved quotation.

The approved player replaces its corresponding placeholder in place; no extra player is added. Explicit testimonial slot numbers support recordings supplied out of order. Existing array entries without slot numbers retain their positional mapping. Unapproved or incomplete entries never leak names, quotes or media URLs; their generic numbered placeholder remains visible. Missing caption, transcript, poster, runtime or approval prevents playback. Videos remain optional, use native controls and `preload="none"`, have no autoplay, and provide transcripts and an error retry.

The pre-existing optional genuine app demonstration configuration (`demos.walkthrough`, `exercise`, `food`, `health`, `progress`) is retained and remains hidden until approved files are supplied. No extra placeholders have been introduced for it. The unused legacy longevity configuration key is retained for compatibility but is not rendered in this seven-slot journey.

## Existing assets preserved

- Approved Section 7 hero: `vip-webinar-thumbnails/post-workout-nutrition/post-workout-section-7-coach-mike-hero.png`.
- Product infographic: `vip-webinar-thumbnails/post-workout-nutrition/post-workout-section-7-app-infographic.png`.
- Genuine screenshots: `public/hero/Home-PageV2.PNG`, `public/hero/workout-pageV2.png`, `public/hero/nutrition-main.png`, `public/hero/health-dashboardV2.png`.
- Official logo: `src/app/icon.png`.
- Native coaching philosophy diagram and both structured accordions remain unchanged.

No existing landing-page promotional footage or testimonial photographs are substituted for missing recordings. Professional sporting photos remain approval-dependent, and the 10,000+ metric remains disabled.

## Verified existing store URLs

These are the exact listing URLs already present in the landing website, not invented destinations:

- Apple: `https://apps.apple.com/ae/app/elite-pocket-pt/id6761879840` — `iosAppStoreHref` in `src/app/page.tsx`; also `appStoreUrl` in `src/lib/newsletterHtml.ts`.
- Google: `https://play.google.com/store/apps/details?id=com.elitepocketpt.app` — Google Play download card in `src/app/page.tsx`; also `googlePlayUrl` in `src/lib/newsletterHtml.ts`.

Section 7 now shows both direct download buttons after the testimonial cards and in the final conversion card. Buttons open the corresponding listing in a new tab with accessible labels and `noopener noreferrer`. The visible $29 USD/month membership price remains. The FAQ, final note and original expanded membership invitation now instruct visitors to download the app and choose membership through the available in-app subscription process. Only the obsolete purchase instruction is replaced; original coaching information, standard-price qualifications and other invitation content remain.

The buttons use branded, badge-like typography and a generic download icon; they are not presented as downloaded official store badge artwork. No website checkout, offer code, product identifier or billing integration is added or modified. Other website CTAs remain untouched.
