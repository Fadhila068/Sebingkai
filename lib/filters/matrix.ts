/**
 * The 8 booth filters as 4×5 color matrices (the `feColorMatrix` format: rows R, G, B, A,
 * each `[r, g, b, a, offset]`, offset in 0–1).
 *
 * The same matrix drives the live camera preview (an SVG `feColorMatrix` with
 * color-interpolation-filters="sRGB") and the final strip (`applyMatrix` on canvas pixels),
 * so what people see is what they keep (IMPLEMENTATION_PLAN.md T1).
 */

export type Matrix = number[]; // 20 values

export const FILTER_IDS = ["original", "warm", "bw", "film", "sepia", "soft-glow", "faded-90s", "cool-blue"] as const;
export type FilterId = (typeof FILTER_IDS)[number];

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

/** a · b: apply b first, then a. */
export function multiply(a: Matrix, b: Matrix): Matrix {
  const out: Matrix = new Array(20).fill(0);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      let sum = col === 4 ? a[row * 5 + 4] : 0;
      for (let k = 0; k < 4; k++) sum += a[row * 5 + k] * b[k * 5 + col];
      out[row * 5 + col] = sum;
    }
  }
  return out;
}

const chain = (...ms: Matrix[]) => ms.reduce((acc, m) => multiply(acc, m), IDENTITY);

const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;

export function saturate(s: number): Matrix {
  const r = (1 - s) * LR;
  const g = (1 - s) * LG;
  const b = (1 - s) * LB;
  return [r + s, g, b, 0, 0, r, g + s, b, 0, 0, r, g, b + s, 0, 0, 0, 0, 0, 1, 0];
}

export function contrast(c: number): Matrix {
  const o = (1 - c) / 2;
  return [c, 0, 0, 0, o, 0, c, 0, 0, o, 0, 0, c, 0, o, 0, 0, 0, 1, 0];
}

export function brightness(b: number): Matrix {
  return [b, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 1, 0];
}

export function tint(r: number, g: number, b: number): Matrix {
  return [1, 0, 0, 0, r, 0, 1, 0, 0, g, 0, 0, 1, 0, b, 0, 0, 0, 1, 0];
}

const SEPIA: Matrix = [0.393, 0.769, 0.189, 0, 0, 0.349, 0.686, 0.168, 0, 0, 0.272, 0.534, 0.131, 0, 0, 0, 0, 0, 1, 0];

export const FILTER_MATRICES: Record<FilterId, Matrix> = {
  original: IDENTITY,
  warm: chain(tint(0.06, 0.02, -0.06), saturate(1.12)),
  bw: chain(contrast(1.12), saturate(0)),
  film: chain(tint(0.03, 0.02, 0), contrast(1.1), saturate(0.78)),
  sepia: chain(contrast(1.05), SEPIA),
  "soft-glow": chain(tint(0.04, 0.03, 0.03), contrast(0.86), brightness(1.08)),
  "faded-90s": chain(tint(0.07, 0.03, 0.08), contrast(0.78), saturate(0.7)),
  "cool-blue": chain(tint(-0.05, 0.01, 0.08), saturate(0.9)),
};

/** Blend the filter with "original": 0 = no effect, 100 = full filter. */
export function filterMatrix(id: FilterId, intensity: number): Matrix {
  const t = Math.min(100, Math.max(0, intensity)) / 100;
  const m = FILTER_MATRICES[id];
  return m.map((v, i) => IDENTITY[i] + (v - IDENTITY[i]) * t);
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Apply a matrix to RGBA pixels in place (canvas ImageData.data). */
export function applyMatrix(data: Uint8ClampedArray, m: Matrix): void {
  const o0 = m[4] * 255;
  const o1 = m[9] * 255;
  const o2 = m[14] * 255;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    data[i] = clamp255(m[0] * r + m[1] * g + m[2] * b + m[3] * a + o0);
    data[i + 1] = clamp255(m[5] * r + m[6] * g + m[7] * b + m[8] * a + o1);
    data[i + 2] = clamp255(m[10] * r + m[11] * g + m[12] * b + m[13] * a + o2);
  }
}

/** `values` attribute for `<feColorMatrix type="matrix">`. */
export const toSvgValues = (m: Matrix) => m.map((v) => +v.toFixed(4)).join(" ");

/* ---------- Glow (owner request, 12 Dec 2026) ---------- */

/**
 * "Glow": the beauty look of phone cameras. Brighter, slightly warm and less
 * contrasty skin, plus a soft-focus layer that smooths skin (see `glowSoften`).
 * Works on top of any filter. `glow` 0–100; 0 = off.
 */
export function glowMatrix(glow: number): Matrix {
  const k = Math.min(100, Math.max(0, glow)) / 100;
  if (k === 0) return IDENTITY;
  return chain(tint(0.035 * k, 0.02 * k, 0.012 * k), brightness(1 + 0.1 * k), contrast(1 - 0.12 * k), saturate(1 - 0.06 * k));
}

/** The whole look of a photo: the filter first, then the glow. */
export function lookMatrix(filter: FilterId, intensity: number, glow = 0): Matrix {
  return multiply(glowMatrix(glow), filterMatrix(filter, intensity));
}

/**
 * Soft focus of the glow: a blurred copy laid over the photo at `opacity`, blur
 * `radius` relative to the photo width (so preview and print match).
 */
export function glowSoften(glow: number): { opacity: number; radius: number } {
  const k = Math.min(100, Math.max(0, glow)) / 100;
  return { opacity: 0.4 * k, radius: 0.012 };
}
