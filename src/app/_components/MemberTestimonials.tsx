"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./MemberTestimonials.module.css";

const media = "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/";
type Story = {
  slot: string;
  name: string;
  location: string;
  duration: string;
  video: string;
  poster: string;
};

// Published, owner-approved files only. The original films include open captions.
export const memberStories: readonly Story[] = [
  { slot: "01", name: "Sam, 39", location: "Washington, D.C., USA", duration: "0:52",
    video: "EPP_VIP_Testimonial_Sam_Washington_DC_1080x1920.mp4", poster: "EPP_VIP_Testimonial_Sam_Thumbnail.jpg" },
  { slot: "02", name: "Nadia, 36", location: "New York, USA", duration: "0:50",
    video: "EPP_VIP_Testimonial_Nadia_New_York_1080x1920.mp4", poster: "EPP_VIP_Testimonial_Nadia_Thumbnail.jpg" },
  { slot: "03", name: "Matteo, 44", location: "Italy", duration: "0:25",
    video: "Matteo_44_Italy.mp4", poster: "EPPT_Testimonial_Matteo_v02_Thumbnail.jpg" },
  { slot: "04", name: "Mitch, 30", location: "Netherlands", duration: "0:26",
    video: "Mitch_30_Netherlands.mp4", poster: "EPPT_Testimonial_Mitch_Thumbnail.jpg" },
  { slot: "05", name: "Roxy, 36", location: "United Kingdom", duration: "0:43",
    video: "Roxy_36_UK.mp4", poster: "EPPT_Testimonial_Roxy_Thumbnail.jpg" },
];

function StoryCard({ story }: { story: Story }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const label = story.name + " · " + story.location;

  function play() {
    const player = video.current;
    if (!player || !dialog.current) return;
    document.querySelectorAll("video").forEach(other => {
      if (other !== player && !other.paused) other.pause();
    });
    if (!dialog.current.open) dialog.current.showModal();
    if (failed) player.load();
    setFailed(false);
    player.poster = media + story.poster;
    // Invoke play in the click handler so iOS retains the user gesture.
    void player.play().catch(error => {
      if (error.name !== "AbortError" && dialog.current?.open) setFailed(true);
    });
  }

  return <div className={styles.item} data-sales-media-slot={"testimonial-" + story.slot}>
    <button type="button" className={styles.card} aria-haspopup="dialog" onClick={play}
      aria-label={"Play testimonial from " + label + ", " + story.duration}>
      <Image src={media + story.poster} unoptimized loading="lazy" fetchPriority="low" alt="" width={360} height={640} />
      <span className={styles.identity}>
        <strong>{story.name}</strong>
        <span>{story.location}</span>
        <span className={styles.watch}><svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16">
          <path fill="currentColor" d="M3 1.5v13L14 8z" />
        </svg>Watch · {story.duration}</span>
      </span>
    </button>
    <dialog ref={dialog} aria-label={label} className={styles.viewer}
      onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
      onClose={() => { video.current?.pause(); }}>
      <div className={styles.bar}><strong>{label}</strong>
        <button type="button" aria-label="Close video" onClick={() => dialog.current?.close()}>Close ×</button>
      </div>
      <video ref={video} controls playsInline preload="none" width="1080" height="1920"
        aria-label={label + " · Elite Pocket PT testimonial"} src={media + story.video}
        onError={() => setFailed(true)} />
      {failed && <div className={styles.bar} role="status">Playback interrupted.
        <button type="button" onClick={play}>Retry</button>
      </div>}
    </dialog>
  </div>;
}

export function MemberTestimonials({ excluded = [] }: { excluded?: string[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const id = useId();
  const stories = memberStories.filter(story => !excluded.includes(story.slot));
  const [edges, setEdges] = useState({ start: true, end: false });
  useEffect(() => {
    const row = strip.current;
    if (!row) return;
    function updateEdges() {
      if (!row) return;
      const start = row.scrollLeft < 2;
      const end = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
      setEdges(old => old.start === start && old.end === end ? old : { start, end });
    }
    const observer = new ResizeObserver(updateEdges);
    observer.observe(row);
    row.addEventListener("scroll", updateEdges);
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", updateEdges);
    };
  }, [stories.length]);

  function move(direction: number) {
    const row = strip.current;
    if (!row || row.children.length < 2) return;
    const step = row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().left;
    row.scrollBy({ left: direction * step, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }
  if (!stories.length) return null;
  return <div data-sales-testimonials className={styles.collection} role="group" aria-label="Client testimonials">
    <div ref={strip} className={styles.strip} id={id} data-sales-testimonial-grid>
      {stories.map(story => <StoryCard key={story.slot} story={story} />)}
    </div>
    {stories.length > 1 && <div className={styles.controls}>
      <button type="button" aria-label="Previous testimonial" aria-controls={id}
        disabled={edges.start} onClick={() => move(-1)}>←</button>
      <span>{stories.length} client videos</span>
      <button type="button" aria-label="Next testimonial" aria-controls={id}
        disabled={edges.end} onClick={() => move(1)}>→</button>
    </div>}
  </div>;
}

export function ClientResults() {
  return <div className={styles.results}>
    <h2>Client Results</h2>
    <p>Real feedback from people using the Elite Pocket PT system.</p>
    <MemberTestimonials />
  </div>;
}
