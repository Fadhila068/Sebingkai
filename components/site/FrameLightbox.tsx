"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { PREMIUM_NOTE, type CatalogFrame } from "@/lib/frames/catalog";
import { ZoomedFrameStrip } from "./FrameStrip";

const ZOOMS = [2, 4, 6, 8] as const;
const DEFAULT_ZOOM = 4;

interface Props {
  frame: CatalogFrame;
  index: number;
  total: number;
  prev: string;
  next: string;
}

/**
 * Frame Detail lightbox (Figma C3 73:5203): zoom stage on the left, info on the right.
 * "4×" = the strip at its Figma size; zoom in to inspect, the stage scrolls to pan.
 * Browsing only: the only way out is back to the library (K17).
 */
export function FrameLightbox({ frame, index, total, prev, next }: Props) {
  const router = useRouter();
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  const closeRef = useRef<HTMLAnchorElement>(null);
  const premium = frame.group === "premium";

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push("/frames", { scroll: false });
      if (e.key === "ArrowLeft") router.replace(`/frames/${prev}`, { scroll: false });
      if (e.key === "ArrowRight") router.replace(`/frames/${next}`, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
    };
  }, [router, prev, next]);

  const zi = ZOOMS.indexOf(zoom as (typeof ZOOMS)[number]);
  const eyebrow = premium ? `PREMIUM COLLECTION · ${frame.category.toUpperCase()}` : "FREE COLORS · COLOR FRAME";

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center md:p-6">
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-ink/60"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        onClick={() => router.push("/frames", { scroll: false })}
      />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="frame-title"
        className="relative flex max-h-[94svh] w-full max-w-[1040px] flex-col overflow-hidden rounded-t-lg border-2 border-ink bg-cream md:h-[720px] md:flex-row md:rounded-lg"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Zoom stage */}
        <div className="flex h-[52svh] shrink-0 flex-col bg-ink p-4 md:h-auto md:w-1/2 md:p-6">
          <div className="flex justify-between font-mono text-[11px] text-on-dark">
            <span className="font-bold">DETAIL VIEW · {zoom}×</span>
            <span>
              {index + 1} / {total}
            </span>
          </div>
          <div className="my-3 grid flex-1 overflow-auto [scrollbar-color:var(--color-silver-deep)_transparent]">
            <motion.div
              key={frame.slug}
              className="m-auto origin-center"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: zoom / DEFAULT_ZOOM }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              style={{ margin: `${Math.max(0, (zoom / DEFAULT_ZOOM - 1) * 200)}px auto` }}
            >
              <div className="max-md:scale-[0.8]">
                <ZoomedFrameStrip frame={frame} />
              </div>
            </motion.div>
          </div>
          <div className="flex items-center justify-center gap-2.5 text-on-dark">
            <Link
              href={`/frames/${prev}`}
              replace
              scroll={false}
              aria-label="Previous frame"
              className="grid h-10 w-12 place-items-center rounded-full border-[1.5px] border-on-dark hover:bg-on-dark/10"
            >
              <Chevron dir="left" />
            </Link>
            <div className="flex items-center gap-3.5 rounded-full bg-road-asphalt px-3.5 py-2">
              <button type="button" aria-label="Zoom out" disabled={zi <= 0} onClick={() => setZoom(ZOOMS[zi - 1])} className="disabled:opacity-40">
                <ZoomIcon minus />
              </button>
              <span className="w-6 text-center font-mono text-xs font-bold" aria-live="polite">
                {zoom}×
              </span>
              <button type="button" aria-label="Zoom in" disabled={zi >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[zi + 1])} className="disabled:opacity-40">
                <ZoomIcon />
              </button>
            </div>
            <Link
              href={`/frames/${next}`}
              replace
              scroll={false}
              aria-label="Next frame"
              className="grid h-10 w-12 place-items-center rounded-full border-[1.5px] border-on-dark hover:bg-on-dark/10"
            >
              <Chevron dir="right" />
            </Link>
          </div>
        </div>

        {/* Info */}
        <div className="flex flex-col gap-[22px] overflow-y-auto p-6 md:w-1/2 md:p-9">
          <div className="flex items-center justify-between gap-4">
            <p className="flex items-center gap-2.5 font-mono text-[11px] font-bold tracking-[0.1em] text-curtain-red">
              <span aria-hidden className="h-0.5 w-[26px] bg-curtain-red" />
              {eyebrow}
            </p>
            <Link
              ref={closeRef}
              href="/frames"
              scroll={false}
              aria-label="Close"
              className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-(--color-dashed) hover:bg-paper"
            >
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Link>
          </div>
          <div className="flex flex-col gap-2">
            <h2 id="frame-title" className="font-display text-[clamp(36px,4vw,48px)] leading-none italic">
              {frame.name}
            </h2>
            <p className="text-[15px] leading-[23px] text-muted">{frame.description}</p>
          </div>
          <dl className="overflow-hidden rounded-md border-[1.5px] border-line">
            {[
              ["LAYOUT", `${frame.poses ?? 4} poses · 2×6 in strip`],
              ["DETAILS", frame.details],
              ["AVAILABLE ON", premium ? PREMIUM_NOTE : "Every booth · Free"],
            ].map(([term, value], i) => (
              <div key={term} className={`flex items-center justify-between gap-4 px-3.5 py-3 ${i === 1 ? "bg-paper" : ""}`}>
                <dt className="font-mono text-[11px] font-bold text-muted">{term}</dt>
                <dd className="text-right text-sm font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="flex gap-2.5 rounded-md bg-paper-deep p-3.5 text-[13px] leading-[17px]">
            <svg viewBox="0 0 24 24" className="mt-px size-4 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
            {premium
              ? `Browsing only. To shoot with ${frame.name}, start a Premium booth from the homepage — you'll find it on the Customize step.`
              : `Browsing only. To shoot with ${frame.name}, start any booth from the homepage — you'll find it on the Customize step.`}
          </p>
          <Link
            href="/frames"
            scroll={false}
            className="rounded-md border-2 border-curtain-deep bg-curtain-red px-7 py-4 text-center font-mono text-[15px] font-bold text-cream transition-transform duration-150 active:translate-y-px"
          >
            ←&nbsp;&nbsp;BACK TO FRAMES
          </Link>
        </div>
      </motion.div>
    </div>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
      <path d={dir === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

function ZoomIcon({ minus = false }: { minus?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d={minus ? "M21 21l-4.3-4.3M8 11h6" : "M21 21l-4.3-4.3M8 11h6M11 8v6"} />
    </svg>
  );
}
