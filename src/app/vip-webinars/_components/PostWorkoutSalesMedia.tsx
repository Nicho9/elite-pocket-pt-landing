"use client";

import { useId, useState, type ComponentType, type ReactNode } from "react";
import { coachEpisodeBriefs, testimonialBriefs, isApprovedSalesVideo, isWorkWithUsVideo, type SalesVideo, type SalesTestimonial, type SalesMediaConfig } from "./postWorkoutSalesAssets";

export function ApprovedSalesVideo({ video, introduction = false }: { video?: SalesVideo; introduction?: boolean }) {
  const id = useId();
  const [failed, setFailed] = useState(false);
  if (!isApprovedSalesVideo(video)) return null;
  const Heading = introduction ? "h3" : "h4";
  return <figure data-sales-video data-orientation={video.orientation}>
    <Heading id={`${id}-title`}>{video.title}</Heading>
    <p data-video-duration aria-label={`Video duration: ${Math.round(video.durationSeconds)} seconds`}>{Math.floor(Math.round(video.durationSeconds) / 60)}:{String(Math.round(video.durationSeconds) % 60).padStart(2, "0")}</p>
    {failed ? <div data-sales-video-error role="status"><p>This video is temporarily unavailable. The transcript is available below.</p>
      <button type="button" onClick={() => setFailed(false)}>Retry video</button></div>
      : <video key={video.src} controls playsInline preload="none" crossOrigin={introduction ? "anonymous" : undefined} src={video.src} poster={video.poster}
        aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onError={() => setFailed(true)}>
        <track kind="captions" src={video.captions} srcLang="en" label="English" default />
        Your browser does not support this video. Read the transcript below.
      </video>}
    <figcaption id={`${id}-description`}>{video.description}</figcaption>
    <details><summary>Read transcript: {video.title}</summary><p data-sales-transcript>{video.transcript}</p></details>
  </figure>;
}

export type VideoSlotBrief = {
  id: string; title: string; category: string; targetDuration: string;
  orientation: "landscape" | "portrait"; ordinal: string;
};

/** A non-interactive thumbnail composition, never a pretend player. */
export function SalesVideoSlot({ brief, video }: { brief: VideoSlotBrief; video?: SalesVideo }) {
  if (isApprovedSalesVideo(video) && video.orientation === brief.orientation) return <div data-sales-media-slot={brief.id}><ApprovedSalesVideo video={video} /></div>;
  return <figure data-sales-media-slot={brief.id} data-sales-placeholder data-orientation={brief.orientation}>
    <div data-video-art>
      <div data-video-art-top><span>Elite Pocket PT</span><span>{brief.ordinal}</span></div>
      <span data-video-play-mark aria-hidden="true"><svg width="32" height="32" viewBox="0 0 32 32" fill="none"><path d="m12 8 12 8-12 8V8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg></span>
      <p data-video-art-theme>{brief.orientation === "portrait" ? <>Real people.<br />Real experiences.</> : <>Behind<br />the system.</>}</p>
      <span data-video-pending>VIDEO TO BE ADDED</span>
    </div>
    <figcaption><p data-sales-label>{brief.category}</p><h4>{brief.title}</h4><p data-video-intended>Intended length: {brief.targetDuration}</p></figcaption>
  </figure>;
}

export function FounderVideo({ media, block }: {
  media: SalesMediaConfig;
  block?: { id: string; type: string; mediaUrl: string };
}) {
  const id = useId();
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const brief = coachEpisodeBriefs[0];
  // This existing curriculum block has a real video, but no supplied captions,
  // transcript or sales-approval record. Keep that separate from approved media.
  if (block?.id === "216803af-c70a-4457-984b-6dc6848502be" && block.type === "video" && /^https:\/\//.test(block.mediaUrl)) {
    const title = "Why I Created Elite Pocket PT";
    const durationSeconds = 82.4; // Measured runtime of Video 07, not the brief's target.
    return <div data-sales-block="2" data-sales-founder><div data-sales-media-slot="founder">
      <figure data-sales-video data-sales-source={block.id} data-orientation="landscape">
        <h4 id={`${id}-title`}>{title}</h4>
        <p data-video-duration aria-label={`Video duration: ${durationSeconds} seconds`}>1:22</p>
        {failedSource === block.mediaUrl ? <div data-sales-video-error role="status">
          <p>This video is temporarily unavailable.</p>
          <button type="button" onClick={() => setFailedSource(null)}>Retry video</button>
        </div> : <video key={block.mediaUrl} controls playsInline preload="none" src={block.mediaUrl}
          poster="https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/Video-07-Thumbnail.jpg"
          aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onError={() => setFailedSource(block.mediaUrl)}>
          Your browser does not support this video.
        </video>}
        <figcaption id={`${id}-description`}>
          Captions and a transcript are not currently available.
        </figcaption>
        
      </figure>
    </div></div>;
  }
  return <div data-sales-block="2" data-sales-founder><SalesVideoSlot brief={{ id: "founder", title: brief.title, category: "A personal message from Coach Mike", targetDuration: brief.targetDuration, orientation: "landscape", ordinal: "01" }} video={media.coach} /></div>;
}


// The guided finale presents these same approved players in dialogs. Other
// consumers keep the original inline videos and captions.
export type ClipProps = { title: string; poster?: string; duration?: string; children: ReactNode };
type Presentation = { Card?: ComponentType<ClipProps> };

function PublishedSamTestimonial({ Card }: Presentation) {
  const poster = "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/EPP_VIP_Testimonial_Sam_Thumbnail.jpg";
  const content = <>
    <video
      controls
      playsInline
      preload={Card ? "none" : "metadata"}
      aria-label="Sam — Elite Pocket PT VIP client testimonial"
      poster={poster}
      src="https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/EPP_VIP_Testimonial_Sam_Washington_DC_1080x1920.mp4"
      className="aspect-[9/16] w-full rounded-xl bg-black object-contain"
    />
    <figcaption className="mt-3 text-center">
      <strong>Sam, 39</strong>
      <p>VIP Client · Washington, D.C., USA</p>
    </figcaption>
  </>;
  return (
    <figure data-sales-media-slot="testimonial-01" data-orientation="portrait">
      {Card ? <Card title="Sam, 39" poster={poster}>{content}</Card> : content}
    </figure>
  );
}

function PublishedNadiaTestimonial({ Card }: Presentation) {
  const poster = "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/EPP_VIP_Testimonial_Nadia_Thumbnail.jpg";
  const content = <>
    <video
      controls
      playsInline
      preload={Card ? "none" : "metadata"}
      aria-label="Nadia — Elite Pocket PT VIP client testimonial"
      poster={poster}
      src="https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/EPP_VIP_Testimonial_Nadia_New_York_1080x1920.mp4"
      className="aspect-[9/16] w-full rounded-xl bg-black object-contain"
    />
    <figcaption className="mt-3 text-center">
      <strong>Nadia, 36</strong>
      <p>VIP Client · New York, USA</p>
    </figcaption>
  </>;
  return (
    <figure data-sales-media-slot="testimonial-02" data-orientation="portrait">
      {Card ? <Card title="Nadia, 36" poster={poster}>{content}</Card> : content}
    </figure>
  );
}

export function ApprovedMemberTestimonials({ members, Card }: Presentation & { members: SalesTestimonial[] }) {
  return <div data-sales-testimonials><div data-sales-testimonial-grid>{testimonialBriefs.map((brief, index) => {
    // Explicit slot numbers support out-of-order delivery. Legacy array entries
    // keep their position; missing approval never shifts another person's slot.
    const member = members.find(item => item.slot === brief.slot) ?? (members[index]?.slot ? undefined : members[index]);
    const approved = member?.marketingConsentConfirmed === true && member.memberName.trim() && member.category.trim() &&
      member.video.orientation === "portrait" && isApprovedSalesVideo(member.video);
    if (approved) {
      const content = <Member member={member} />;
      return <div key={brief.slot} data-sales-media-slot={`testimonial-${brief.slot}`}>
        {Card ? <Card title={member.memberName} poster={member.video.poster}>{content}</Card> : content}
      </div>;
    }
    return brief.slot === "01" && !member
      ? <PublishedSamTestimonial Card={Card} key={brief.slot} />
      : brief.slot === "02" && !member
      ? <PublishedNadiaTestimonial Card={Card} key={brief.slot} />
      : <SalesVideoSlot key={brief.slot} brief={{ id: `testimonial-${brief.slot}`, title: `Client Testimonial ${brief.slot}`, category: "Client experience", targetDuration: "30–60 seconds", orientation: "portrait", ordinal: brief.slot }} />;
  })}</div></div>;
}


function PublishedTrainingPhilosophy({ Card }: Presentation) {
  const poster = "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/EPP_Training_Philosophy_Thumbnail_1080x1920.png";
  const content = <>
    <video
      controls
      playsInline
      preload={Card ? "none" : "metadata"}
      aria-label="My Training Philosophy — Coach Mike"
      poster={poster}
      className="aspect-[9/16] w-full rounded-xl bg-black object-contain"
      src="https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/My-Training-Philosophy.mp4"
    />
    <figcaption className="mt-3 text-center font-semibold">
      My Training Philosophy
    </figcaption>
  </>;
  return (
    <figure data-sales-media-slot="training" className="w-full">
      {Card ? <Card title="My Training Philosophy" poster={poster} duration="0:58">{content}</Card> : content}
    </figure>
  );
}


function PublishedNutritionPhilosophy({ Card }: Presentation) {
  const poster = "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/Video08_Thumbnail_1080x1920.jpg";
  const content = <>
    <video
      controls
      playsInline
      preload={Card ? "none" : "metadata"}
      aria-label="My Nutrition Philosophy — Coach Mike"
      poster={poster}
      className="aspect-[9/16] w-full rounded-xl bg-black object-contain"
      src="https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/EPP_Video08_My_Nutrition_Philosophy_1080x1920%20%281%29.mp4"
    />
    <figcaption className="mt-3 text-center font-semibold">
      My Nutrition Philosophy
    </figcaption>
  </>;
  return (
    <figure data-sales-media-slot="nutrition" className="w-full">
      {Card ? <Card title="My Nutrition Philosophy" poster={poster} duration="0:57">{content}</Card> : content}
    </figure>
  );
}

// The two published recordings are pinned, including their poster URLs.
// The legacy philosophy configuration cannot override them or add an episode.
export function CoachPhilosophySeries({ Card }: Presentation) {
  return <section data-sales-coach-series><header><p data-sales-label>Behind the System — with Coach Mike</p><h3>The thinking behind your coaching system.</h3><p>Explore the principles and purpose behind Elite Pocket PT. All viewing is optional.</p></header>
    <div data-sales-video-grid>
      <PublishedNutritionPhilosophy Card={Card} />
      <PublishedTrainingPhilosophy Card={Card} />
    </div>
  </section>;
}

export function WorkWithUsVideo({ video }: { video?: SalesVideo }) {
  if (!isWorkWithUsVideo(video)) return null;
  return <div data-sales-media-slot="work-with-us">
    <ApprovedSalesVideo video={video} introduction />
  </div>;
}

function Member({ member }: { member: SalesTestimonial }) {
  return <article data-sales-member><p data-sales-label>{member.category}</p><p><strong>{member.memberName}</strong></p>
    <ApprovedSalesVideo video={member.video} />{member.quote && <blockquote>{member.quote}</blockquote>}
  </article>;
}
