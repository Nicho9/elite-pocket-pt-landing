"use client";

import { useRef, useState } from "react";

const mediaRoot =
  "https://bbxhhjyvzwkddazcioqr.supabase.co/storage/v1/object/public/vip-webinar-thumbnails/app-tutorials/2027-01-01/silent-v1";

type Clip = {
  file: string;
  title?: string;
  steps: string;
};

export type Tutorial = {
  title: string;
  clips: Clip[];
};

export default function TutorialSection({
  tutorial,
  number,
}: {
  tutorial: Tutorial;
  number: string;
}) {
  const [opened, setOpened] = useState(false);
  const section = useRef<HTMLDetailsElement>(null);
  const multiple = tutorial.clips.length > 1;

  return (
    <details
      ref={section}
      className="group overflow-hidden rounded-xl border border-[#E5E7EB] bg-white"
      onToggle={(event) => {
        if (event.currentTarget.open) setOpened(true);
        else event.currentTarget.querySelectorAll("video").forEach((player) => player.pause());
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 font-semibold hover:bg-[#F8FAFC] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1157D8] [&::-webkit-details-marker]:hidden">
        <span className="w-7 shrink-0 text-sm font-bold text-[#1157D8]">{number}</span>
        <span className="flex-1">
          {tutorial.title}
          {multiple && <span className="ml-2 inline-block text-xs text-[#1157D8]">2 videos</span>}
        </span>
        <span aria-hidden="true" className="shrink-0 text-xl text-[#1157D8] transition-transform group-open:rotate-180">
          ⌄
        </span>
      </summary>
      <div className={`grid gap-7 border-t border-[#E5E7EB] px-2 py-5 sm:px-5 ${multiple ? "md:grid-cols-2" : ""}`}>
        {tutorial.clips.map(({ file, title, steps }) => {
          const label = title ?? tutorial.title;
          const url = `${mediaRoot}/${file}`;
          const description = `steps-${file}`;
          return (
            <figure key={file} className="mx-auto flex w-full min-w-0 max-w-md flex-col items-center gap-3">
              <figcaption className="mb-auto px-2 text-center">
                {title && <h2 className="mb-2 font-semibold text-[#0B1220]">{title}</h2>}
                <p id={description} className="text-sm leading-5 text-[#374151]">{steps}</p>
              </figcaption>
              {opened && (
                <video
                  controls
                  playsInline
                  preload="none"
                  width={880}
                  height={1912}
                  poster={url + ".jpg"}
                  src={url + ".mp4"}
                  aria-label={label}
                  aria-describedby={description}
                  className="aspect-[110/239] h-auto w-full max-w-[min(390px,37svh)] rounded-xl bg-[#0B162C] object-contain"
                  onPlay={(event) => {
                    section.current?.parentElement?.querySelectorAll("video").forEach((player) => {
                      if (player !== event.currentTarget && !player.paused) player.pause();
                    });
                  }}
                />
              )}
              <noscript>
                <a className="text-[#1157D8] underline" href={url + ".mp4"}>Watch {label}</a>
              </noscript>
            </figure>
          );
        })}
      </div>
    </details>
  );
}
