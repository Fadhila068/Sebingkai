"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { primaryButton, primaryDisabled } from "@/components/ui/Button";
import { posePrompt } from "@/lib/booth/options";
import { renderShot } from "@/lib/compose/draw";
import type { FilterId } from "@/lib/filters/matrix";

export interface ViewerShot {
  /** Pose index in the strip (0-based). */
  pose: number;
  canvas: HTMLCanvasElement;
}

/**
 * Capture · a taken photo up close (owner request, 12 Dec 2026: moved here from Keep;
 * derived screen in the style of the Frame Detail lightbox). Each shot is shown big with
 * the strip's look (filter + glow), with ←/→, thumbnails, Esc, and RETAKE THIS PHOTO
 * (3 retakes per pose, K9).
 */
export function PhotoViewer({
  shots,
  start,
  filter,
  intensity,
  glow,
  onClose,
  retakesLeft,
  onRetake,
}: {
  shots: ViewerShot[];
  /** Pose to open on. */
  start: number;
  filter: FilterId;
  intensity: number;
  glow: number;
  onClose: () => void;
  retakesLeft?: (pose: number) => number;
  onRetake?: (pose: number) => void;
}) {
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(() => Math.max(0, shots.findIndex((s) => s.pose === start)));
  const closeRef = useRef<HTMLButtonElement>(null);
  // The same look as the printed strip, rendered once per opening.
  const photos = useMemo(
    () => shots.map((s) => renderShot(s.canvas, filter, intensity, glow).toDataURL("image/jpeg", 0.92)),
    [shots, filter, intensity, glow],
  );
  const count = photos.length;
  const pose = shots[index]?.pose ?? 0;
  const left = retakesLeft?.(pose) ?? 0;
  const go = (d: number) => setIndex((i) => (i + d + count) % count);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + count) % count);
      if (e.key === "ArrowRight") setIndex((i) => (i + 1) % count);
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
      opener?.focus();
    };
  }, [onClose, count]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-8" role="dialog" aria-modal="true" aria-label="Your photos">
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-ink/85"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.div
        className="relative flex max-h-full w-full max-w-[920px] flex-col gap-3"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="flex items-center justify-between gap-3 text-on-dark">
          <p className="font-mono text-[11px] font-bold tracking-[0.14em]">
            PHOTO {pose + 1}
            <span className="ml-3 font-display text-base font-normal tracking-normal text-step-mustard italic">{posePrompt(pose).prompt}</span>
          </p>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full border-[1.5px] border-on-dark/70 text-xl leading-none hover:bg-on-dark/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark"
          >
            ×
          </button>
        </div>

        <div className="relative grid min-h-0 place-items-center">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.img
              key={index}
              src={photos[index]}
              alt={`Photo ${pose + 1}: ${posePrompt(pose).prompt}`}
              className="max-h-[68svh] w-auto max-w-full rounded-xs bg-ink object-contain shadow-[0_14px_30px_rgb(0_0_0/0.5)]"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            />
          </AnimatePresence>
          {count > 1 && (
            <>
              <Arrow dir="left" onClick={() => go(-1)} />
              <Arrow dir="right" onClick={() => go(1)} />
            </>
          )}
        </div>

        {onRetake && (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => onRetake(pose)}
              disabled={left <= 0}
              className={`${primaryButton} ${primaryDisabled} min-h-12 px-6 text-sm tracking-[0.12em]`}
            >
              <span aria-hidden className="text-base">↺</span> RETAKE THIS PHOTO
            </button>
            <p className="font-mono text-[10px] tracking-[0.14em] text-on-dark/70" aria-live="polite">
              {left > 0 ? `${left} RETAKE${left === 1 ? "" : "S"} LEFT FOR THIS POSE` : "NO RETAKES LEFT FOR THIS POSE"}
            </p>
          </div>
        )}

        {count > 1 && (
          <ol className="flex justify-center gap-2" aria-label="All photos">
            {photos.map((src, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Photo ${shots[i].pose + 1}`}
                  aria-current={i === index ? "true" : undefined}
                  className={`block overflow-hidden rounded-xs border-2 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark ${
                    i === index ? "border-step-mustard" : "border-transparent opacity-60 hover:opacity-100"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- data URL thumbnail */}
                  <img src={src} alt="" className="h-12 w-16 object-cover md:h-14 md:w-20" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </motion.div>
    </div>
  );
}

function Arrow({ dir, onClick }: { dir: "left" | "right"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir === "left" ? "Previous photo" : "Next photo"}
      className={`absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border-[1.5px] border-on-dark/70 bg-ink/60 text-on-dark backdrop-blur-sm hover:bg-ink/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-dark ${
        dir === "left" ? "left-1 md:-left-14" : "right-1 md:-right-14"
      }`}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
        <path d={dir === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
      </svg>
    </button>
  );
}
