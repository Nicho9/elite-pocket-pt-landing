"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import s from "./analysis.module.css";

const portraits = [
  {
    src: "/hero/48-hour-weekly-coaching.png",
    alt: "Sunday Coaching report with training progress and nutrition charts",
    width: 905,
    height: 7286,
  },
  {
    src: "/hero/coach-mike-outside-gym.jpg",
    alt: "Coach Mike standing outside the gym holding two kettlebells",
    width: 1685,
    height: 2247,
  },
  {
    src: "/hero/48-hour-example-report.png",
    alt: "Example two-day report with nutritional totals and coaching recommendations",
    width: 1035,
    height: 7963,
  },
];

export default function HeroCarousel() {
  const [{ active, direction }, setFrame] = useState({ active: 1, direction: 0 });
  const offsetOf = (index: number) => (index - active + 4) % 3 - 1;
  const stage = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const selected = portraits[active];
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const move = useCallback((step: number) => {
    setFrame(({ active }) => ({
      active: (active + step + portraits.length) % portraits.length,
      direction: step,
    }));
  }, []);

  useEffect(() => {
    const element = stage.current!;
    let distance = 0;
    let last = -Infinity;
    let moved = false;

    function scroll(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) return;
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const delta = horizontal ? event.deltaX : event.deltaY;
      if (!delta) return;

      // Advance once per gesture. Let sustained vertical scrolling resume down the page.
      if (event.timeStamp - last > 160 || delta * distance < 0) {
        moved = false;
        distance = 0;
      }
      last = event.timeStamp;
      if (horizontal || !moved) event.preventDefault();
      if (moved) return;
      distance += delta * (event.deltaMode === 0 ? 1 : 32);
      if (Math.abs(distance) >= 28) {
        move(Math.sign(distance));
        moved = true;
      }
    }

    element.addEventListener("wheel", scroll, { passive: false });
    return () => element.removeEventListener("wheel", scroll);
  }, [move]);

  return (
    <figure className={s.portraits} aria-roledescription="carousel" aria-label="Coaching and analysis"
      onKeyDown={(event) => {
        if (viewer.current?.open) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <div
        ref={stage}
        className={s.stage}
        data-screen={active !== 1}
        onPointerDown={(event) => {
          swiped.current = false;
          if (event.isPrimary) start.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerCancel={() => { start.current = null; }}
        onPointerUp={(event) => {
          if (!event.isPrimary || !start.current) return;
          const dx = event.clientX - start.current.x;
          const dy = event.clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) {
            swiped.current = true;
            move(dx < 0 ? 1 : -1);
          }
        }}
        onClickCapture={(event) => {
          if (swiped.current && event.detail) event.stopPropagation();
        }}
      >
        {portraits.map((item, index) => {
          const offset = offsetOf(index);
          return (
            <button
              key={item.src}
              type="button"
              className={s.slide}
              data-position={offset}
              data-wrap={direction !== 0 && offset === direction}
              aria-label={(offset ? "Show " : "Open full-size preview of ") + item.alt}
              aria-haspopup={offset ? undefined : "dialog"}
              aria-current={offset === 0}
              tabIndex={offset ? -1 : 0}
              onClick={() => {
                if (offset) return move(offset);
                viewer.current!.showModal();
                canvas.current!.scrollTo(0, 0);
              }}
            >
              <Image
                src={item.src}
                alt={item.alt}
                fill
                unoptimized={index !== 1}
                draggable={false}
                loading="eager"
                fetchPriority={index === 1 ? "high" : "auto"}
                sizes="(max-width: 800px) 70vw, (max-width: 1440px) 35vw, 450px"
              />
              {offset === 0 && (
                <span className={s.expand} aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6" />
                  </svg>
                </span>
              )}
            </button>
          );
        })}
        <div className={s.controls}>
          <button type="button" className={s.arrow} aria-label="Previous image" onClick={() => move(-1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
          </button>
          <div className={s.dots}>
            {portraits.map((item, index) => (
              <button key={item.src} type="button" aria-label={"Show " + item.alt}
                aria-current={index === active}
                onClick={() => { if (index !== active) move(offsetOf(index)); }}
              />
            ))}
          </div>
          <button type="button" className={s.arrow} aria-label="Next image" onClick={() => move(1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" /></svg>
          </button>
        </div>
      </div>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {active + 1} of {portraits.length}. {portraits[active].alt}
      </span>
      <figcaption>
        <strong>Coach Mike Nicholson</strong>
        <br />Founder and creator of Elite Pocket PT
      </figcaption>
      <dialog
        ref={viewer}
        aria-label={selected.alt}
        className={s.viewer}
        data-photo={active === 1}
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}
        onClose={() => setZoomed(false)}
      >
        <div className={s.viewerBar}>
          <button type="button" onClick={() => {
            const view = canvas.current!;
            const fraction = view.scrollTop / view.scrollHeight;
            setZoomed(!zoomed);
            requestAnimationFrame(() => view.scrollTo(0, fraction * view.scrollHeight));
          }}>
            {zoomed ? "Fit width" : "Actual size"}
          </button>
          <button type="button" onClick={() => viewer.current!.close()}>Close &nbsp;×</button>
        </div>
        <div ref={canvas} className={s.canvas} key={selected.src} data-zoomed={zoomed}>
          <Image src={selected.src} alt={selected.alt} width={selected.width} height={selected.height} unoptimized />
        </div>
      </dialog>
    </figure>
  );
}
