"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useState } from "react";
import { filterFrames, type CatalogFrame, type FrameFilter, type FrameGroup } from "@/lib/frames/catalog";
import { MiniFrameStrip } from "./FrameStrip";
import { useLibrary } from "./useLibrary";

const CHIPS: { id: FrameFilter; label: string; counted?: boolean }[] = [
  { id: "all", label: "All", counted: true },
  { id: "premium", label: "Premium", counted: true },
  { id: "free", label: "Free", counted: true },
  { id: "seasonal", label: "Seasonal" },
  { id: "celebration", label: "Celebration" },
  { id: "classic", label: "Classic" },
];

const GROUPS: { id: FrameGroup; title: string; by: string }[] = [
  { id: "premium", title: "Premium Collection", by: "BY PHOTO/BOOTH STUDIO" },
  { id: "free", title: "Free Colors", by: "INCLUDED IN EVERY BOOTH" },
];

/** Frame Library (Figma C2 35:4): filter chips + Premium and Free groups. Browsing only (K17). */
export function FrameLibrary() {
  const [filter, setFilter] = useState<FrameFilter>("all");
  // Published frames from the admin panel replace the static Premium list once loaded.
  const { frames: all } = useLibrary();
  const shown = filterFrames(filter, all);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Filter frames" className="flex flex-wrap items-center gap-2">
          {CHIPS.map((chip, i) => (
            <span key={chip.id} className="contents">
              {i === 3 && <span aria-hidden className="mx-0.5 h-6 w-px bg-line" />}
              <button
                type="button"
                aria-pressed={filter === chip.id}
                onClick={() => setFilter(chip.id)}
                className="flex items-center gap-1.5 rounded-full border-[1.5px] border-(--color-dashed) bg-cream px-3.5 py-2 text-[13px] font-semibold transition-colors duration-200 hover:bg-paper aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-on-dark"
              >
                {chip.label}
                {chip.counted && <span className="font-mono text-xs font-normal opacity-60">{filterFrames(chip.id, all).length}</span>}
              </button>
            </span>
          ))}
        </div>
        <p className="font-mono text-[11px] font-bold tracking-[1.4px] text-muted">NEW FRAMES DROP EVERY MONTH</p>
      </div>

      {GROUPS.map((group) => {
        const frames = shown.filter((f) => f.group === group.id);
        if (frames.length === 0) return null;
        return (
          <section key={group.id} aria-labelledby={`group-${group.id}`} className="mt-8 flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b-[1.5px] border-line pb-3">
              <h2 id={`group-${group.id}`} className="font-display text-[28px] leading-tight">
                {group.title}
              </h2>
              <span className="font-mono text-[11px] font-bold tracking-[0.1em] text-muted">{group.by}</span>
              <span className="ml-auto font-mono text-[11px] font-bold tracking-[0.1em] text-muted">
                {frames.length} FRAMES
              </span>
            </div>
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {frames.map((frame, i) => (
                <motion.li
                  key={frame.slug}
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: i * 0.04, ease: [0.22, 1, 0.36, 1] }}
                >
                  <FrameTile frame={frame} />
                </motion.li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function FrameTile({ frame }: { frame: CatalogFrame }) {
  const category = frame.category === "color" ? "COLOR FRAME" : frame.category.toUpperCase();
  return (
    <Link
      href={`/frames/${frame.slug}`}
      scroll={false}
      className="group flex flex-col overflow-hidden rounded-md border-[1.5px] border-(--color-dashed) bg-cream shadow-[3px_3px_0_var(--color-ink)] transition-[translate,box-shadow] duration-200 ease-[var(--ease-out)] hover:-translate-x-0.5 hover:-translate-y-0.5 hover:shadow-[5px_5px_0_var(--color-ink)]"
    >
      <div className="grid h-[236px] place-items-center bg-paper">
        <div className="transition-transform duration-300 ease-[var(--ease-out)] group-hover:-rotate-2 group-hover:scale-[1.04]">
          <MiniFrameStrip frame={frame} />
        </div>
      </div>
      <div className="flex flex-col gap-[5px] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[9px] font-bold tracking-[1.2px] text-muted">{category}</span>
          <span
            className={`rounded-[3px] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-[1px] ${
              frame.badge === "FREE" || frame.badge === "NEW" ? "bg-paper-deep text-ink" : "bg-ink text-on-dark"
            }`}
          >
            {frame.badge}
          </span>
        </div>
        <h3 className="font-display text-[19px] leading-[23px]">{frame.name}</h3>
        <span className="text-[13px] font-semibold text-curtain-red">View frame&nbsp;&nbsp;→</span>
      </div>
    </Link>
  );
}
