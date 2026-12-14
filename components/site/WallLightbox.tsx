"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import type { WallItem } from "@/lib/api/types";
import { isSampleItem, wallLabel } from "@/lib/wall/source";

/**
 * A wall strip up close (derived, 10 Dec 2026): strips on the wall are small, so a
 * tap opens the whole strip big enough to see every pose. Same dark overlay and
 * cream card as the Frame Detail lightbox; Esc, × or a click outside closes it.
 */
export function WallLightbox({ item, onClose }: { item: WallItem | null; onClose: () => void }) {
  return <AnimatePresence>{item && <Box key={item.id} item={item} onClose={onClose} />}</AnimatePresence>;
}

function Box({ item, onClose }: { item: WallItem; onClose: () => void }) {
  const reduce = useReducedMotion();
  const closeRef = useRef<HTMLButtonElement>(null);
  const label = wallLabel(item);
  const caption = item.handle?.trim() && item.caption.trim() ? item.caption.trim() : null;
  const sample = isSampleItem(item);
  const since = new Date(item.approvedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={`Strip: ${label}`}>
      <motion.div
        aria-hidden
        className="absolute inset-0 bg-ink/70"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <motion.figure
        className="relative flex max-h-full flex-col items-center gap-3 rounded-md border-[1.5px] border-(--color-dashed) bg-cream p-4 pb-5 shadow-[5px_5px_0_var(--color-ink)]"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute -top-3 -right-3 grid size-9 place-items-center rounded-full border-2 border-ink bg-cream text-lg leading-none shadow-[2px_2px_0_var(--color-ink)] transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          ×
        </button>
        {/* Natural size: strips are 1×4, 2×2 or a Premium frame, all different shapes. */}
        {/* eslint-disable-next-line @next/next/no-img-element -- storage / blob URL at its own aspect */}
        <img
          src={item.imageUrl}
          alt={`Strip by ${label}`}
          className={`block bg-paper-deep object-contain ${sample ? "w-[min(72vw,360px)]" : "max-h-[min(72vh,640px)] w-auto max-w-[80vw]"}`}
        />
        <figcaption className="flex flex-col items-center gap-0.5 text-center">
          <span className="font-hand text-3xl leading-none font-bold">{label}</span>
          {caption && <span className="font-display text-base text-muted italic">{caption}</span>}
          <span className="mt-1 font-mono text-[10px] tracking-[0.12em] text-muted">ON THE WALL SINCE {since.toUpperCase()}</span>
        </figcaption>
      </motion.figure>
    </div>
  );
}
