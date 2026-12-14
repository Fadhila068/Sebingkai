import type { Frame } from "@/lib/api/types";
import { frameColorOption, type FrameColor, type LayoutId } from "@/lib/booth/options";
import { type Rect, stripGeometry } from "@/lib/compose/layout";
import { type CatalogFrame, frameBySlug, type FrameMotif } from "./catalog";

/**
 * Everything needed to draw a strip, in base pixels (600 px = 2 in at 300 dpi).
 * The live preview (DOM), the Capture rail and the final PNG all read this,
 * so what people pick is what they get. Colors are CSS values (tokens).
 */
export interface StripDesign {
  /** Changes when the look changes (for crossfades). */
  key: string;
  width: number;
  height: number;
  inches: { w: number; h: number };
  slots: Rect[];
  fill: string;
  /** Thin outline for light strips (cream). */
  edge?: string;
  /** For screen readers: "Curtain Red strip", "Retro Film frame". */
  label: string;
  caption: { y: number; size: number; color: string };
  /** "stamp" = 02 · 12 · 2026; "edge" = film edge code with the date. */
  date: { y: number; size: number; color: string; opacity: number; style: "stamp" | "edge" };
  title?: { text: string; y: number; size: number; color: string };
  sprockets?: { color: string; xs: number[]; w: number; h: number; r: number; pitch: number; from: number; to: number };
  motif?: { motif: FrameMotif; y: number; size: number; color: string };
  /**
   * Overlay art from the admin panel (phase 6): a PNG the size of the strip, drawn
   * over the photos, transparent where the slots are. Preview uses the public
   * thumbnail; Keep swaps in the full-resolution overlay of a paid session.
   */
  overlay?: string;
  /** The frame prints no caption and no date (its art owns that space). */
  textless?: boolean;
}

export function freeDesign(layout: LayoutId, frameColor: FrameColor): StripDesign {
  const g = stripGeometry(layout);
  const color = frameColorOption(frameColor);
  return {
    key: `free-${layout}-${frameColor}`,
    width: g.width,
    height: g.height,
    inches: g.inches,
    slots: g.slots,
    fill: color.fill,
    edge: color.edge,
    label: `${layout === "2x2" ? "Grid" : "Strip"} in ${color.label}`,
    caption: { ...g.caption, color: color.text },
    date: { ...g.date, color: color.text, opacity: 0.85, style: "stamp" },
  };
}

const token = (c: CatalogFrame["color"]) => `var(--color-${c})`;

/**
 * A Premium frame. A frame with overlay art (uploaded in the admin panel; its
 * `thumbnailUrl` is set) is drawn from that art. The six launch frames have no art
 * yet (dev note 27:1423 expects a PNG per frame), so they are drawn from their
 * catalog look: Retro Film as a film strip (Figma 27:1357), the others as a colored
 * strip with their motif.
 */
export function premiumDesign(frame: Frame): StripDesign {
  if (frame.thumbnailUrl) return overlayDesign(frame);
  const look = frameBySlug(frame.id);
  const film = look?.style === "film";
  const fill = look ? token(look.color) : "var(--color-ink)";
  const text = look?.color === "cream" ? "var(--color-ink)" : film ? "var(--color-paper)" : "var(--color-cream)";
  const captionColor = frame.caption?.color ?? text;
  const lastSlot = frame.slots.reduce((m, s) => Math.max(m, s.y + s.h), 0);

  const base = {
    key: `premium-${frame.id}`,
    width: 600,
    height: 1800,
    inches: { w: 2, h: 6 },
    slots: frame.slots,
    fill,
    edge: look?.color === "cream" ? "var(--color-line)" : undefined,
    label: `${frame.name} frame`,
  };

  if (film) {
    return {
      ...base,
      title: { text: `★  ${frame.name.toUpperCase()}  ★`, y: 64, size: 30, color: "var(--color-road-dash)" },
      sprockets: { color: "var(--color-paper)", xs: [12, 570], w: 18, h: 24, r: 4.5, pitch: 52, from: frame.slots[0]?.y ?? 96, to: lastSlot },
      caption: { y: frame.caption?.y ?? lastSlot + 70, size: 42, color: captionColor },
      date: { y: (frame.caption?.y ?? lastSlot + 70) + 70, size: 22, color: text, opacity: 0.7, style: "edge" },
    };
  }

  const captionY = frame.caption?.y ?? lastSlot + 160;
  return {
    ...base,
    motif: look ? { motif: look.motif, y: lastSlot + 70, size: 64, color: text } : undefined,
    caption: { y: captionY, size: 46, color: captionColor },
    date: { y: captionY + 55, size: 24, color: text, opacity: 0.85, style: "stamp" },
  };
}

/** Default caption color on overlay frames without one (ink reads on most art). */
const OVERLAY_TEXT = "var(--color-ink)";

/** A frame drawn from its overlay PNG: photos, the art on top, then caption and date. */
export function overlayDesign(frame: Frame): StripDesign {
  const lastSlot = frame.slots.reduce((m, s) => Math.max(m, s.y + s.h), 0);
  const color = frame.caption?.color ?? OVERLAY_TEXT;
  const captionY = frame.caption?.y ?? lastSlot + 160;
  return {
    key: `overlay-${frame.id}-${frame.thumbnailUrl}`,
    width: 600,
    height: 1800,
    inches: { w: 2, h: 6 },
    slots: frame.slots,
    fill: "var(--color-cream)",
    label: `${frame.name} frame`,
    overlay: frame.thumbnailUrl,
    textless: frame.caption === null ? true : undefined,
    caption: { y: captionY, size: 46, color },
    date: { y: captionY + 55, size: 24, color, opacity: 0.85, style: "stamp" },
  };
}

/** "02 · 12 · 2026" → the text printed on this design. */
export function dateText(design: StripDesign, stamp: string): string {
  if (design.date.style === "stamp") return stamp;
  const [d, m, y] = stamp.split("·").map((p) => p.trim());
  return `ROLL 07  ·  ${d}.${m}.${(y ?? "").slice(-2)}  ·  ▸ 1A`;
}

/** Sprocket hole positions (y) along the film. */
export function sprocketYs(s: NonNullable<StripDesign["sprockets"]>): number[] {
  const ys: number[] = [];
  for (let y = s.from + (s.pitch - s.h) / 2; y + s.h <= s.to; y += s.pitch) ys.push(y);
  return ys;
}

/** SVG path data (24×24 viewBox) for each motif, shared by the DOM and the canvas. */
export const MOTIF_PATHS: Record<FrameMotif, string> = {
  film: "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4",
  moon: "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  party: "M4 20l5-13 8 8zM14 4l1 2M19 9l2-1M17 4l-1 3M20 12l-3 1",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM15.5 13a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0z",
};

/** Space kept free on each side of the caption, in base px. */
export const CAPTION_SIDE = 30;

/**
 * Caption font size that fits the strip width (owner report, 7 Dec 2026: long
 * captions ran off the side). `measure(px)` = text width at that size. Never
 * below half the design size; 30 characters always fit well above that.
 */
export function fitCaptionSize(d: StripDesign, measure: (px: number) => number): number {
  const room = d.width - CAPTION_SIDE * 2;
  const width = measure(d.caption.size);
  if (width <= room) return d.caption.size;
  return Math.max(d.caption.size / 2, Math.floor((d.caption.size * room) / width));
}
