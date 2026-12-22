# How to Work With Us · Section 7 media and offers

The Blueprint uses the existing lesson ID, registration gate, quizzes and progress keys. The website projects the new title for this lesson alone. The default published journey contains six teaching videos and four Section 7 videos. The pre-upload fixture represents an earlier state. For the published state, overlay the seven rows from `tests/fixtures/post-workout-published-videos.json` on the corresponding block IDs in `post-workout-webinar.json`.

## Which source wins

The public base for the relative object names below is `https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/`. Keep the exact case and encoding. The players live in `src/app/vip-webinars/_components/PostWorkoutSalesMedia.tsx`.

| Slot | Published video | Published poster |
|---|---|---|
| Why I Created Elite Pocket PT | Curriculum block 216803af-c70a-4457-984b-6dc6848502be, Video-07-Why-I-Created-Elite-Pocket-PT.mp4 | Video-07-Thumbnail.jpg |
| My Nutrition Philosophy | EPP_Video08_My_Nutrition_Philosophy_1080x1920%20%281%29.mp4 | Video08_Thumbnail_1080x1920.jpg |
| My Training Philosophy | My-Training-Philosophy.mp4 | EPP_Training_Philosophy_Thumbnail_1080x1920.png |
| Testimonial 01 · Sam | EPP_VIP_Testimonial_Sam_Washington_DC_1080x1920.mp4 | EPP_VIP_Testimonial_Sam_Thumbnail.jpg |

1. The founder block requires its original ID, video type and HTTPS media URL. It takes precedence over `coach`. In its absence, a valid approved landscape entry may fill that slot. Otherwise the original non-playable brief is visible. Preserve the existing caption notice and error retry.
2. Nutrition and training always come from the two pinned frontend players, in that order. The typed legacy `philosophy` fields, including longevity, cannot replace them or add a third episode. Production briefs, matching storage filenames and additional database blocks do not activate a recording. Any source or poster change needs separate review.
3. Keep all four testimonial positions. An explicit slot wins over an unnumbered entry at the corresponding array index. Sam appears when 01 is unconfigured. Leave that slot untouched. Slots 02–04 currently show non-playable cards. Any supplied member needs explicit marketing consent, a name, a category, portrait orientation and fully approved media. Invalid entries show only the anonymous slot, with no URL, quote or identity. Preserve the existing 1080 × 1920 portrait briefs and numbered filenames in `testimonialBriefs`.
4. The legacy coach filenames in `coachEpisodeBriefs` are production briefs only. The developer and production builds use the same source rules.

## New recording for Mike

Keep `postWorkoutSalesMedia.workWithUs` absent in `postWorkoutSalesAssets.ts` until review. The separate player follows the testimonials and precedes the comparison. Until fully configured it emits no markup, empty card, player or media request. The quiz and offers are always independent of playback.

Record a 1920 × 1080 landscape (16:9) MP4. Deliver privately for review. After separate publication approval, the destination is the Supabase Storage bucket `vip-webinar-thumbnails`, folder `post-workout-nutrition/`.

- `coach-mike-how-to-work-with-us.mp4`
- `coach-mike-how-to-work-with-us-poster.jpg`
- `coach-mike-how-to-work-with-us.en.vtt`
- `coach-mike-how-to-work-with-us-transcript.txt` for the approved transcript text

Check rights, framing, MIME types, caption timing, anonymous CORS, range playback and the poster on both mobile and desktop. Use the exact three public URLs for the player, title “How to Work With Us”, a description, ID, landscape orientation, positive measured duration in seconds and actual transcript text. Set `approved: true` only after sign-off. Test the hidden and approved states. The URL and metadata gates cannot verify file delivery. No upload is included in this change.

## Images and demonstrations

Keep the original hero and app infographic in `post-workout-nutrition/` under their existing database URLs. Preserve the native diagram, interactive profile and reflection, four explorer tabs, full-size image links, screenshot fallbacks and `src/app/icon.png`. Screens under `public/hero/` are `Home-PageV2.PNG`, `workout-pageV2.png`, `nutrition-main.png` and `health-dashboardV2.png`. The five optional demo keys (walkthrough, exercise, food, health, progress), approved photo slots and optional audience metric stay gated.

## Shared commercial interface

Mount one `OfferComparison` with webinar placement, heading level 3, prefix `pwn-section-7` and the local `onMembership` callback. The quiz can focus `#pwn-options` without selecting an offer. Choosing Membership reveals the two original store links from `POST_WORKOUT_APP_DOWNLOADS` and the accepted website destination `/#get-started`. Same-tab offer navigation is guarded during a save or after a failure. The optional cost example describes an outside provider.

Developer 02 owns the central offer data and resolver. Supply no local capacity, pricing or transaction routes. Developer 03's shared component supplies the current reconciled indicator, refresh and application or waiting-list route. If the indicator is a direct child of the VIP card, the local desktop layout reserves a tenth grid row across all three cards. Retest the layout if the shared markup changes. Developer 05 owns verified challenge enrolment. Until verified, the comparison shows the closed standard-price alternative. Developer 06 should rerun the browser suite after composition and resolve the existing signed-in progress mismatch before release.
