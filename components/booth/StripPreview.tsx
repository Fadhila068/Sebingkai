"use client";

import { motion } from "motion/react";
import { useId } from "react";
import { captionMeasurer } from "@/lib/compose/draw";
import { dateText, fitCaptionSize, MOTIF_PATHS, sprocketYs, type StripDesign } from "@/lib/frames/design";
import { type FilterId, glowSoften, lookMatrix, toSvgValues } from "@/lib/filters/matrix";
import { BoltIcon, POSE_ICONS } from "./icons";

/**
 * SVG color-matrix filter for live camera and preview photos. Returns the CSS `filter` value.
 * color-interpolation-filters=sRGB keeps the math identical to lib/compose (canvas works in sRGB).
 */
export function useFilterCss(filter: FilterId, intensity: number, glow = 0): { css: string; defs: React.ReactNode } {
  const id = `f${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  if ((filter === "original" || intensity <= 0) && glow <= 0) return { css: "none", defs: null };
  const soft = glowSoften(glow);
  return {
    css: `url(#${id})`,
    defs: (
      <svg aria-hidden width="0" height="0" className="absolute">
        {/* Blur in bounding-box units: the same share of the photo width as the printed strip. */}
        <filter id={id} colorInterpolationFilters="sRGB" primitiveUnits="objectBoundingBox">
          <feColorMatrix type="matrix" values={toSvgValues(lookMatrix(filter, intensity, glow))} result="look" />
          {soft.opacity > 0 && (
            <>
              <feGaussianBlur in="look" stdDeviation={`${soft.radius} ${soft.radius * 1.33}`} result="soft" />
              <feComposite in="look" in2="soft" operator="arithmetic" k1="0" k2={1 - soft.opacity} k3={soft.opacity} k4="0" />
            </>
          )}
        </filter>
      </svg>
    ),
  };
}

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/** Warm stand-in photo used before the real shots exist (Figma "Shot 1–4"). */
export const PLACEHOLDER_PHOTO =
  "linear-gradient(160deg, color-mix(in srgb, var(--color-step-mustard) 55%, var(--color-cream)) 0%, color-mix(in srgb, var(--color-step-terracotta) 70%, var(--color-ink)) 100%)";

/**
 * The strip in the DOM, laid out with the same design as the printed PNG (lib/frames/design).
 * - preview: placeholder photos with icons (Customize).
 * - rail: real shots, the pose being shot marked "NOW", empty slots numbered (Capture).
 */
export function StripPreview({
  design: d,
  caption,
  date,
  filterCss,
  shots,
  activeIndex = -1,
  variant = "preview",
  className = "",
  style,
  onSlotClick,
  pair,
  pairShots,
}: {
  design: StripDesign;
  caption: string;
  date: string;
  filterCss: string;
  shots?: (string | null)[];
  activeIndex?: number;
  variant?: "preview" | "rail";
  className?: string;
  style?: React.CSSProperties;
  /** Together: every slot is split, host on the left, guest on the right, with name tags (Figma 73:3057). */
  pair?: { host: string; guest: string };
  /** Together rail: [host, guest] photo URLs per slot, as they arrive. */
  pairShots?: ([string | null, string | null] | null)[];
  /** Capture: tap a taken photo to see it up close (and retake it from there). */
  onSlotClick?: (pose: number) => void;
}) {
  const cq = (px: number) => `${(px / d.width) * 100}cqw`;
  // Long captions shrink to fit, exactly like the printed PNG (lib/compose/draw).
  const captionSize = caption
    ? fitCaptionSize(d, typeof document === "undefined" ? (px) => caption.length * px * 0.5 : captionMeasurer(caption))
    : d.caption.size;
  const box = (x: number, y: number, w: number, h: number) => ({
    left: pct(x, d.width),
    top: pct(y, d.height),
    width: pct(w, d.width),
    height: pct(h, d.height),
  });

  return (
    <div
      className={`relative rounded-xs shadow-[0_10px_24px_rgb(0_0_0/0.4)] [container-type:inline-size] ${className}`}
      style={{
        ...style,
        aspectRatio: `${d.width} / ${d.height}`,
        background: d.fill,
        boxShadow: d.edge ? `inset 0 0 0 1px ${d.edge}, 0 10px 24px rgb(0 0 0 / 0.4)` : undefined,
      }}
      role={onSlotClick ? "group" : "img"}
      aria-label={`${d.label} preview${caption ? `, caption “${caption}”` : ""}`}
    >
      {d.title && (
        <p
          className="absolute inset-x-0 text-center font-mono leading-none font-bold whitespace-nowrap"
          style={{ top: pct(d.title.y, d.height), translate: "0 -82%", fontSize: cq(d.title.size), color: d.title.color }}
        >
          {d.title.text}
        </p>
      )}
      {d.sprockets &&
        sprocketYs(d.sprockets).flatMap((y) =>
          d.sprockets!.xs.map((x) => (
            <span
              key={`${x}-${y}`}
              aria-hidden
              className="absolute"
              style={{ ...box(x, y, d.sprockets!.w, d.sprockets!.h), background: d.sprockets!.color, borderRadius: cq(d.sprockets!.r) }}
            />
          )),
        )}
      {d.slots.map((s, i) => {
        const halves = pair && pairShots?.[i];
        if (pair && halves && (halves[0] || halves[1])) {
          const inner = (
            <>
              {halves.map((src, half) => (
                <div key={half} className="relative flex-1 overflow-hidden" style={{ background: `color-mix(in srgb, ${d.fill} 72%, var(--color-ink))` }}>
                  {src ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local data URL
                    <img src={src} alt="" className="size-full object-cover" style={{ filter: filterCss }} />
                  ) : (
                    <span className="absolute inset-0 grid place-items-center font-mono text-[9px] text-cream/70">…</span>
                  )}
                  <span
                    className={`absolute top-[6%] left-[6%] max-w-[88%] truncate rounded-[2px] px-[0.5em] py-[0.15em] font-mono leading-none font-bold tracking-[0.08em] uppercase ${half === 0 ? "bg-ink text-cream" : "bg-cream text-ink"}`}
                    style={{ fontSize: cq(18) }}
                  >
                    {half === 0 ? pair.host : pair.guest}
                  </span>
                </div>
              ))}
            </>
          );
          return onSlotClick && halves[0] && halves[1] ? (
            <button
              key={`${i}:${halves[0]}`}
              type="button"
              onClick={() => onSlotClick(i)}
              aria-label={`See photo ${i + 1}`}
              className="absolute flex gap-[3%] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-step-mustard"
              style={box(s.x, s.y, s.w, s.h)}
            >
              {inner}
            </button>
          ) : (
            <div key={`${i}:${halves[0]}:${halves[1]}`} className="absolute flex gap-[3%]" style={box(s.x, s.y, s.w, s.h)}>
              {inner}
            </div>
          );
        }
        const shot = shots?.[i];
        const Icon = POSE_ICONS[i % POSE_ICONS.length];
        const style = box(s.x, s.y, s.w, s.h);
        if (shot && onSlotClick) {
          return (
            <button
              key={`${i}:${shot}`}
              type="button"
              onClick={() => onSlotClick(i)}
              aria-label={`See photo ${i + 1}`}
              className="group/slot absolute overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-step-mustard"
              style={style}
            >
              <motion.img
                src={shot}
                alt=""
                initial={{ opacity: 0, y: "-30%", scale: 1.08 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 26 }}
                className="size-full object-cover"
                style={{ filter: filterCss }}
              />
              <span className="absolute inset-0 grid place-items-center bg-ink/55 text-[11px] font-bold text-cream opacity-0 transition-opacity group-hover/slot:opacity-100 group-focus-visible/slot:opacity-100">
                ↺
              </span>
            </button>
          );
        }
        if (shot) {
          return (
            <motion.img
              // Slot + photo: a new photo in the slot replays the drop, and two identical frames can't clash.
              key={`${i}:${shot}`}
              src={shot}
              alt=""
              initial={{ opacity: 0, y: "-30%", scale: 1.08 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 26 }}
              className="absolute object-cover"
              style={{ ...style, filter: filterCss }}
            />
          );
        }
        if (variant === "rail") {
          const active = i === activeIndex;
          return (
            <div
              key={i}
              className={`absolute grid place-items-center ${active ? "border-[1.5px] border-dashed border-step-mustard bg-ink text-step-terracotta" : ""}`}
              style={{ ...style, background: active ? undefined : `color-mix(in srgb, ${d.fill} 72%, var(--color-ink))` }}
            >
              {active ? (
                <span className="flex flex-col items-center gap-1 font-mono text-[9px] font-bold tracking-[0.16em] text-cream">
                  <BoltIcon className="size-4 text-step-terracotta" />
                  NOW
                </span>
              ) : (
                <span className="font-display text-[22px] italic" style={{ color: d.caption.color, opacity: 0.55 }}>
                  {i + 1}
                </span>
              )}
            </div>
          );
        }
        if (pair) {
          return (
            <div key={i} className="absolute flex gap-[3%]" style={style}>
              {([
                [pair.host, "bg-ink text-cream"],
                [pair.guest, "bg-cream text-ink"],
              ] as const).map(([name, tag], half) => (
                <div key={half} className="relative grid flex-1 place-items-center" style={{ background: PLACEHOLDER_PHOTO, filter: filterCss }}>
                  <Icon className="w-[30%] max-w-6 text-cream/85" />
                  <span
                    className={`absolute top-[6%] left-[6%] max-w-[88%] truncate rounded-[2px] px-[0.5em] py-[0.15em] font-mono leading-none font-bold tracking-[0.08em] uppercase ${tag}`}
                    style={{ fontSize: cq(18) }}
                  >
                    {name}
                  </span>
                </div>
              ))}
            </div>
          );
        }
        return (
          <div key={i} className="absolute grid place-items-center" style={{ ...style, background: PLACEHOLDER_PHOTO, filter: filterCss }}>
            <Icon className="w-[22%] max-w-8 text-cream/85" />
          </div>
        );
      })}
      {d.overlay && (
        // Frame art over the photos (transparent at the slots); taps go through to the slots.
        // eslint-disable-next-line @next/next/no-img-element -- frame art from storage / blob URL
        <img src={d.overlay} alt="" aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      )}
      {d.motif && (
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke={d.motif.color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="absolute"
          style={box(d.width / 2 - d.motif.size / 2, d.motif.y - d.motif.size / 2, d.motif.size, d.motif.size)}
        >
          <path d={MOTIF_PATHS[d.motif.motif]} />
        </svg>
      )}
      {caption && !d.textless && (
        <p
          className="absolute inset-x-0 text-center font-display leading-none whitespace-nowrap italic"
          style={{ top: pct(d.caption.y, d.height), translate: "0 -82%", fontSize: cq(captionSize), color: d.caption.color }}
        >
          {caption}
        </p>
      )}
      {!d.textless && (
        <p
          className="absolute inset-x-0 text-center font-mono leading-none whitespace-nowrap"
          style={{ top: pct(d.date.y, d.height), translate: "0 -82%", fontSize: cq(d.date.size), color: d.date.color, opacity: d.date.opacity }}
        >
          {dateText(d, date)}
        </p>
      )}
    </div>
  );
}
