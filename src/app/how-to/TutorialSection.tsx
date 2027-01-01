"use client";

import { useRef, useState } from "react";
import styles from "./Tutorials.module.css";

const mediaRoot =
  "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/app-tutorials/2027-01-01/silent-v1";

type Clip = {
  file: string;
  category: string;
  duration: string;
  title: string;
  intro: string;
  benefit: string;
  guide: string;
  steps: { title: string; text: string }[];
  tip: string;
};

export default function TutorialSection({
  tutorial,
  number,
}: {
  tutorial: { title: string; clips: Clip[] };
  number: string;
}) {
  const initiallyOpen = number === "01";
  // Mount players on first expansion and keep their position when collapsed.
  const [opened, setOpened] = useState(initiallyOpen);
  const section = useRef<HTMLDetailsElement>(null);

  return (
    <details
      ref={section}
      className={styles.section}
      open={initiallyOpen}
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
        else event.currentTarget.querySelectorAll("video").forEach((player) => player.pause());
      }}
    >
      <summary>
        <b>{number}</b>
        <span>
          {tutorial.title}
          {tutorial.clips.length > 1 && ` · ${tutorial.clips.length} videos`}
        </span>
        <span className={styles.toggle} aria-hidden="true" />
      </summary>
      {tutorial.clips.map((clip) => {
        const id = clip.file.split("_")[0];
        const url = `${mediaRoot}/${clip.file}`;
        const description = `intro-${id}`;
        return (
          <article key={clip.file} data-id={id} aria-labelledby={`title-${id}`}>
            <div className={styles.intro}>
              <small>{clip.category} &nbsp; / &nbsp; {id}</small>
              <h2 id={`title-${id}`}>{clip.title}</h2>
              <p id={description}>{clip.intro}</p>
              <div className={styles.why}>
                <b>Why it helps</b>
                <p>{clip.benefit}</p>
              </div>
            </div>
            <figure>
              <figcaption>Watch the steps <span>{clip.duration}</span></figcaption>
              {opened && (
                <video
                  controls
                  playsInline
                  preload="none"
                  muted
                  width={880}
                  height={1912}
                  poster={url + ".jpg"}
                  src={url + ".mp4"}
                  aria-label={clip.title}
                  aria-describedby={description}
                  onPlay={(event) => {
                    section.current?.parentElement?.querySelectorAll("video").forEach((player) => {
                      if (player !== event.currentTarget && !player.paused) player.pause();
                    });
                  }}
                />
              )}
              <a href={url + ".mp4"} target="_blank" rel="noopener">
                Open video in a new tab <span aria-hidden="true">↗</span>
              </a>
            </figure>
            <div className={styles.guide}>
              <h3>{clip.guide}</h3>
              <ol role="list">
                {clip.steps.map((step) => (
                  <li key={step.title}>
                    <b>{step.title}</b>
                    <p>{step.text}</p>
                  </li>
                ))}
              </ol>
              <aside>
                <strong>Coach Mike’s tip</strong>
                <p>{clip.tip}</p>
              </aside>
            </div>
          </article>
        );
      })}
    </details>
  );
}
