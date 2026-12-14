import { FRAME_CANVAS } from "@/lib/frames/schema";

export type Slot = { x: number; y: number; w: number; h: number };

/** Below this alpha a pixel of the frame art counts as a window for a photo. */
const CLEAR = 32;
/** Windows smaller than this share of the strip are specks, not slots. */
const MIN_AREA = 0.015;

/**
 * Photo windows in a frame's overlay art: the transparent areas fully inside the
 * art (a transparent margin touching the edge is not a slot). Works on a grid of
 * `step` px for speed; returns slots in base px (600 × 1800), top to bottom, left
 * to right. `alpha` is one byte per pixel, `width × height`, any scale.
 */
export function detectSlots(alpha: Uint8Array | Uint8ClampedArray, width: number, height: number, step = 4): Slot[] {
  const gw = Math.floor(width / step);
  const gh = Math.floor(height / step);
  const clear = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) clear[gy * gw + gx] = alpha[gy * step * width + gx * step] < CLEAR ? 1 : 0;

  const seen = new Uint8Array(gw * gh);
  const found: Slot[] = [];
  const queue = new Int32Array(gw * gh);
  for (let start = 0; start < clear.length; start++) {
    if (!clear[start] || seen[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    let minX = gw, minY = gh, maxX = 0, maxY = 0, count = 0, edge = false;
    while (head < tail) {
      const i = queue[head++];
      const x = i % gw;
      const y = (i - x) / gw;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (x === 0 || y === 0 || x === gw - 1 || y === gh - 1) edge = true;
      for (const n of [i - 1, i + 1, i - gw, i + gw]) {
        if (n < 0 || n >= clear.length || seen[n] || !clear[n]) continue;
        if ((n === i - 1 && x === 0) || (n === i + 1 && x === gw - 1)) continue;
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
    if (edge || count < MIN_AREA * gw * gh) continue;
    const sx = FRAME_CANVAS.width / width;
    const sy = FRAME_CANVAS.height / height;
    found.push({
      x: Math.round(minX * step * sx),
      y: Math.round(minY * step * sy),
      w: Math.round((maxX - minX + 1) * step * sx),
      h: Math.round((maxY - minY + 1) * step * sy),
    });
  }
  return sortSlots(found);
}

/** Reading order: rows top to bottom (within half a slot height), then left to right. */
export function sortSlots(slots: Slot[]): Slot[] {
  return [...slots].sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y));
}

/** "1x4", "2x2"…: columns = slots sharing the first row, rows = the rest. */
export function guessLayout(slots: Slot[]): string {
  if (slots.length === 0) return "1x1";
  const sorted = sortSlots(slots);
  const first = sorted[0];
  const cols = sorted.filter((s) => Math.abs(s.y - first.y) < Math.min(s.h, first.h) / 2).length;
  return `${cols}x${Math.ceil(slots.length / cols)}`;
}

/** Keeps a slot on the strip, at least 40 px each way, in whole pixels. */
export function clampSlot(s: Slot): Slot {
  const w = Math.round(Math.min(Math.max(40, s.w), FRAME_CANVAS.width));
  const h = Math.round(Math.min(Math.max(40, s.h), FRAME_CANVAS.height));
  return {
    x: Math.round(Math.min(Math.max(0, s.x), FRAME_CANVAS.width - w)),
    y: Math.round(Math.min(Math.max(0, s.y), FRAME_CANVAS.height - h)),
    w,
    h,
  };
}

/** Frame ids are kebab-case (frame.json): "Sakura Spring!" → "sakura-spring". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
