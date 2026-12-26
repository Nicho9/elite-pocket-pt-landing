"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./CoachingVideo.module.css";

const recordings = {
  founder: { title: "Meet Coach Mike", time: "1:30", file: "coach-mike-founder-story.mp4" },
  longevity: { title: "Functional Longevity", time: "1:30", file: "functional-longevity-explained.mp4" },
  membership: { title: "App Membership", time: "1:00", file: "app-membership-explained.mp4" },
  challenge: { title: "Six-Week Transformation", time: "1:00", file: "six-week-transformation-explained.mp4" },
  vip: { title: "VIP Coaching", time: "1:00", file: "vip-coaching-explained.mp4" },
} as const;

type Placement = keyof typeof recordings;
const directory = "https://4awmadv3kdvaakup.public.blob.vercel-storage.com/";
const files = new Set<string>(
  process.env.EPPT_COACHING_FILES === "review-only"
    ? ["review-only"]
    : Object.values(recordings).map(recording => recording.file)
);
// The site build supplies only filenames. The isolated owner build supplies
// this marker instead. Neither a URL parameter nor browser storage can set it.
const preview = files.has("review-only");

function Player({ id }: { id: Placement }) {
  const recording = recordings[id];
  const placeholder = preview || !files.has(recording.file);
  const player = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"ready" | "started" | "failed">("ready");
  const started = state === "started";
  const captions = recording.file.replace(/\.mp4$/, ".vtt");

  useEffect(() => {
    const video = player.current;
    const details = video?.closest("details");
    if (!video || !details) return;
    function onToggle() {
      if (!details?.open) video?.pause();
    }
    details.addEventListener("toggle", onToggle);
    return () => details.removeEventListener("toggle", onToggle);
  }, []);

  function play() {
    const video = player.current;
    if (!video || placeholder) return;
    // Set the source and call play in the same user gesture, including on iOS.
    video.src = directory + recording.file;
    setState("started");
    requestAnimationFrame(() => {
      if (video.isConnected && !video.closest("details:not([open])")) video.focus({ preventScroll: true });
    });
    void video.play().catch(error => {
      if (error.name !== "AbortError") setState("failed");
    });
  }

  const face = (
    <>
      {placeholder && <span className={styles.label}>Video coming soon</span>}
      {placeholder && <span className={styles.duration}>{recording.time}</span>}
      <span className={styles.play} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path d="M7 4.8a1 1 0 0 1 1.51-.86l12 7.2a1 1 0 0 1 0 1.72l-12 7.2A1 1 0 0 1 7 19.2Z" />
        </svg>
      </span>
      {placeholder && <span className={styles.title}>{recording.title}</span>}
    </>
  );

  return (
    <div className={styles.frame} data-coaching-video={id}>
      {placeholder ? (
        <div className={styles.face} data-placeholder="true">{face}</div>
      ) : (
        <>
          <video
            ref={player} controls playsInline preload="none" aria-label={recording.title}
            tabIndex={started ? 0 : -1} aria-hidden={!started}
            onError={() => setState("failed")}
            onPlay={event => {
              for (const other of document.querySelectorAll<HTMLVideoElement>("[data-coaching-video] video")) {
                if (other !== event.currentTarget && !other.paused) other.pause();
              }
            }}
          >
            {started && files.has(captions) &&
              <track kind="captions" srcLang="en" label="English" src={directory + captions} />}
          </video>
          {!started && (
            <button type="button" className={styles.face} onClick={play}
              style={state !== "failed" ? {
                backgroundImage: `url("${directory + recording.file.replace(/\.mp4$/, ".jpg")}")`,
                backgroundSize: "contain",
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
                backgroundColor: "#0a1426"
              } : undefined}
              aria-label={(state === "failed" ? "Retry " : "Play ") + recording.title + " (" + recording.time + ")"}>
              {state === "failed" ? <span role="alert">Video unavailable. Tap to retry.</span> : face}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function CoachingVideo({ id }: { id: Placement }) {
  return <Player id={id} />;
}
