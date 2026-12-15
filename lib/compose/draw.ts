"use client";

import { applyMatrix, type FilterId, glowSoften, IDENTITY, lookMatrix } from "@/lib/filters/matrix";
import { dateText, fitCaptionSize, MOTIF_PATHS, sprocketYs, type StripDesign } from "@/lib/frames/design";
import { coverCrop } from "./layout";

/** `var(--color-x)` → the computed color, so canvas paints the same token as CSS. */
export function resolveColor(value: string): string {
  const name = /var\((--[\w-]+)\)/.exec(value)?.[1];
  if (!name) return value;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#000";
}

function fontFamily(variable: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return v ? `${v}, ${fallback}` : fallback;
}

let measureCtx: CanvasRenderingContext2D | null = null;

/** Width of `text` in the caption font (Fraunces italic) at a given size, for fitCaptionSize. */
export function captionMeasurer(text: string): (px: number) => number {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  const serif = fontFamily("--font-fraunces", "Georgia, serif");
  return (px) => {
    if (!measureCtx) return text.length * px * 0.5;
    measureCtx.font = `italic ${px}px ${serif}`;
    return measureCtx.measureText(text).width;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Draw `src` into the rect, cover-cropped, with the filter and glow applied to those pixels. */
function drawFiltered(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  rect: { x: number; y: number; w: number; h: number },
  filter: FilterId,
  intensity: number,
  glow = 0,
) {
  const x = Math.round(rect.x);
  const y = Math.round(rect.y);
  const w = Math.round(rect.w);
  const h = Math.round(rect.h);
  const crop = coverCrop(src.width, src.height, { w, h });
  ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, x, y, w, h);
  const m = lookMatrix(filter, intensity, glow);
  if (m.some((v, i) => v !== IDENTITY[i])) {
    const img = ctx.getImageData(x, y, w, h);
    applyMatrix(img.data, m);
    ctx.putImageData(img, x, y);
  }
  soften(ctx, x, y, w, h, glow);
}

/**
 * Glow's soft focus: a blurred copy of the photo over itself. Canvas `filter` where
 * the browser has it; otherwise a scale-down/scale-up blur (older Safari).
 */
function soften(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, glow: number) {
  const { opacity, radius } = glowSoften(glow);
  if (opacity <= 0) return;
  const r = Math.max(1, radius * w);
  const tmp = canvas(w, h);
  const t = tmp.getContext("2d")!;
  t.filter = `blur(${r}px)`;
  if (typeof t.filter === "string" && t.filter.startsWith("blur")) {
    t.drawImage(ctx.canvas, x, y, w, h, 0, 0, w, h);
  } else {
    const small = canvas(Math.max(1, Math.round(w / (r * 1.5))), Math.max(1, Math.round(h / (r * 1.5))));
    small.getContext("2d")!.drawImage(ctx.canvas, x, y, w, h, 0, 0, small.width, small.height);
    t.imageSmoothingQuality = "high";
    t.drawImage(small, 0, 0, w, h);
  }
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.drawImage(tmp, x, y);
  ctx.restore();
}

/** One photo with the strip's look (Keep's photo viewer), at its own size. */
export function renderShot(shot: HTMLCanvasElement, filter: FilterId, intensity: number, glow = 0): HTMLCanvasElement {
  const out = canvas(shot.width, shot.height);
  drawFiltered(out.getContext("2d", { willReadFrequently: true })!, shot, { x: 0, y: 0, w: shot.width, h: shot.height }, filter, intensity, glow);
  return out;
}

export interface StripInput {
  shots: HTMLCanvasElement[];
  design: StripDesign;
  filter: FilterId;
  filterIntensity: number;
  /** Glow strength 0–100 (0 = off). */
  glow?: number;
  caption: string;
  date: string;
  /**
   * Together (phase 7b, Figma 73:4524): every slot is split — `shots` on the left (host),
   * `right` on the right (guest) — with the two names tagged on top, like the preview.
   */
  pair?: { right: (HTMLCanvasElement | undefined)[]; names: { host: string; guest: string } };
}

/** Share of a slot's width between the two halves of a Together photo (= StripPreview's gap-[3%]). */
export const PAIR_GAP = 0.03;

/** Left and right halves of a Together slot. */
export function pairHalves(rect: { x: number; y: number; w: number; h: number }) {
  const gap = rect.w * PAIR_GAP;
  const w = (rect.w - gap) / 2;
  return [
    { x: rect.x, y: rect.y, w, h: rect.h },
    { x: rect.x + w + gap, y: rect.y, w, h: rect.h },
  ];
}

/** A name tag in the corner of a half (MIRA on ink, DIO on cream), sized in base px × scale. */
function nameTag(ctx: CanvasRenderingContext2D, text: string, half: { x: number; y: number; w: number; h: number }, scale: number, dark: boolean) {
  const mono = fontFamily("--font-space-mono", "ui-monospace, monospace");
  const size = 18 * scale;
  ctx.save();
  ctx.font = `bold ${size}px ${mono}`;
  const label = text.toUpperCase();
  const padX = size * 0.5;
  const padY = size * 0.18;
  const w = Math.min(ctx.measureText(label).width + padX * 2, half.w * 0.88);
  const h = size + padY * 2;
  const x = half.x + half.w * 0.06;
  const y = half.y + half.h * 0.06;
  ctx.fillStyle = resolveColor(dark ? "var(--color-ink)" : "var(--color-cream)");
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = resolveColor(dark ? "var(--color-cream)" : "var(--color-ink)");
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + padX, y + h / 2 + size * 0.05, w - padX * 2);
  ctx.restore();
}

/**
 * The final strip at print size: 600×1800 for the classic strip (PRD), and
 * `scale` 2 for Premium HD (1200×3600, K6). Draws everything the design has:
 * photos, film sprockets, title, motif, caption and date.
 */
export async function composeStrip(input: StripInput, scale = 1): Promise<HTMLCanvasElement> {
  const d = input.design;
  const out = canvas(d.width * scale, d.height * scale);
  const ctx = out.getContext("2d", { willReadFrequently: true })!;

  ctx.fillStyle = resolveColor(d.fill);
  ctx.fillRect(0, 0, out.width, out.height);
  d.slots.forEach((slot, i) => {
    const shot = input.shots[i];
    const rect = { x: slot.x * scale, y: slot.y * scale, w: slot.w * scale, h: slot.h * scale };
    if (input.pair) {
      const [left, right] = pairHalves(rect);
      const other = input.pair.right[i];
      if (shot) drawFiltered(ctx, shot, left, input.filter, input.filterIntensity, input.glow);
      if (other) drawFiltered(ctx, other, right, input.filter, input.filterIntensity, input.glow);
      nameTag(ctx, input.pair.names.host, left, scale, true);
      nameTag(ctx, input.pair.names.guest, right, scale, false);
    } else if (shot) drawFiltered(ctx, shot, rect, input.filter, input.filterIntensity, input.glow);
  });
  if (d.overlay) ctx.drawImage(await loadImage(d.overlay), 0, 0, out.width, out.height);
  ctx.scale(scale, scale);

  if (d.sprockets) {
    const sp = d.sprockets;
    ctx.fillStyle = resolveColor(sp.color);
    for (const y of sprocketYs(sp))
      for (const x of sp.xs) {
        ctx.beginPath();
        ctx.roundRect(x, y, sp.w, sp.h, sp.r);
        ctx.fill();
      }
  }

  const serif = fontFamily("--font-fraunces", "Georgia, serif");
  const mono = fontFamily("--font-space-mono", "ui-monospace, monospace");
  await Promise.all([
    document.fonts.load(`italic ${d.caption.size}px ${serif}`),
    document.fonts.load(`${d.date.size}px ${mono}`),
    d.title && document.fonts.load(`bold ${d.title.size}px ${mono}`),
  ]).catch(() => undefined);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  if (d.title) {
    ctx.fillStyle = resolveColor(d.title.color);
    ctx.font = `bold ${d.title.size}px ${mono}`;
    ctx.fillText(d.title.text, d.width / 2, d.title.y, d.width - 40);
  }
  if (d.motif) {
    const m = d.motif;
    ctx.save();
    ctx.translate(d.width / 2 - m.size / 2, m.y - m.size / 2);
    ctx.scale(m.size / 24, m.size / 24);
    ctx.strokeStyle = resolveColor(m.color);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(new Path2D(MOTIF_PATHS[m.motif]));
    ctx.restore();
  }
  if (d.textless) return out;
  const caption = input.caption.trim();
  if (caption) {
    ctx.fillStyle = resolveColor(d.caption.color);
    ctx.font = `italic ${fitCaptionSize(d, captionMeasurer(caption))}px ${serif}`;
    ctx.fillText(caption, d.width / 2, d.caption.y, d.width - 60);
  }
  ctx.fillStyle = resolveColor(d.date.color);
  ctx.font = `${d.date.size}px ${mono}`;
  ctx.globalAlpha = d.date.opacity;
  ctx.fillText(dateText(d, input.date), d.width / 2, d.date.y);
  ctx.globalAlpha = 1;
  return out;
}

export const toBlob = (c: HTMLCanvasElement, type = "image/png", quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))), type, quality),
  );

/** GIF size relative to the strip: half, so the "live" strip stays light (300×900 for 1×4). */
export const GIF_SCALE = 0.5;
/** One loop of the live strip lasts 5 s (owner request, 12 Dec 2026): a rest on the real photos, then the clips. */
export const GIF_LOOP_MS = 5000;
const LIVE_REST_MS = 900;

/** Delay of each clip frame so `frames` of them fill the rest of the loop (GIF delays are in 10 ms steps). */
export function liveFrameDelay(frames: number): number {
  return Math.max(20, Math.round((GIF_LOOP_MS - LIVE_REST_MS) / Math.max(1, frames) / 10) * 10);
}

/** Frame overlay art. CORS-enabled so the strip canvas can still be exported. */
const overlays = new Map<string, Promise<HTMLImageElement>>();
function loadImage(url: string): Promise<HTMLImageElement> {
  let p = overlays.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("The frame art couldn't be loaded"));
      img.src = url;
    });
    // A failed load may succeed next time (network, fresh signed URL).
    p.catch(() => overlays.delete(url));
    overlays.set(url, p);
  }
  return p;
}

function loadCanvas(url: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = canvas(img.naturalWidth, img.naturalHeight);
      c.getContext("2d")!.drawImage(img, 0, 0);
      resolve(c);
    };
    img.onerror = () => reject(new Error("Clip frame is unreadable"));
    img.src = url;
  });
}

/**
 * "Live" strip GIF (owner request, 7 Dec 2026): the same frame and layout as the
 * strip (1×4, 2×2 or the Premium frame), and every slot plays its own short clip
 * from around the flash, forward then back, like an iPhone Live Photo. It rests
 * on the real photos once per loop. Slots without a clip (e.g. older shots) stay still.
 */
export async function composeGif(
  input: StripInput & { clips?: (string[] | undefined)[]; pairClips?: (string[] | undefined)[] },
): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const { pingPong } = await import("@/lib/camera/clip");
  const framesOf = async (shot: HTMLCanvasElement | undefined, urls: string[] | undefined) => {
    if (!urls?.length || !shot) return shot ? [shot] : [];
    const frames = await Promise.all(urls.map((u) => loadCanvas(u).catch(() => null)));
    const ok = frames.filter((c): c is HTMLCanvasElement => !!c);
    return ok.length ? ok : [shot];
  };
  const slots = await Promise.all(input.shots.map((shot, i) => framesOf(shot, input.clips?.[i])));
  // Together: the right half plays its own clip.
  const rights = input.pair ? await Promise.all(input.pair.right.map((shot, i) => framesOf(shot, input.pairClips?.[i]))) : null;
  const longest = Math.max(1, ...slots.map((f) => f.length), ...(rights ?? []).map((f) => f.length));
  const pick = (frames: HTMLCanvasElement[], t: number) =>
    frames[longest > 1 ? Math.round((t * (frames.length - 1)) / (longest - 1)) : 0];

  const gif = GIFEncoder();
  const write = (c: HTMLCanvasElement, delay: number) => {
    const { data } = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), c.width, c.height, { palette, delay });
  };

  // Rest on the photos as printed, then play the clips.
  write(await composeStrip(input, GIF_SCALE), LIVE_REST_MS);
  if (longest > 1) {
    const order = pingPong(longest);
    const delay = liveFrameDelay(order.length);
    for (const t of order) {
      const frame: StripInput = { ...input, shots: slots.map((f) => pick(f, t)) };
      if (input.pair && rights) frame.pair = { ...input.pair, right: rights.map((f) => (f.length ? pick(f, t) : undefined)) };
      write(await composeStrip(frame, GIF_SCALE), delay);
    }
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: "image/gif" });
}

/** Print-ready PDF at the strip's real size (300 dpi). */
export async function composePdf(strip: HTMLCanvasElement, inches: { w: number; h: number }): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "portrait", unit: "in", format: [inches.w, inches.h] });
  doc.addImage(strip, "PNG", 0, 0, inches.w, inches.h);
  return doc.output("blob");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
