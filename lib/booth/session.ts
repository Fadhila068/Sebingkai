import { FILTER_IDS, type FilterId } from "@/lib/filters/matrix";
import {
  BOOTHS,
  CAPTION_MAX,
  COUNTDOWNS,
  type BoothId,
  type Countdown,
  FRAME_COLORS,
  type FrameColor,
  LAYOUTS,
  type LayoutId,
  MAX_RETAKES,
  SHUTTER_MODES,
  type ShutterMode,
} from "./options";

/** Together (phase 7): which booth the pair shares, and the names on the strip. */
export interface TogetherSettings {
  tier: "free" | "premium";
  /** Host's name, under their half of every photo (≤ 20). */
  hostName: string;
  /** Who is invited; pre-fills the guest's "Join as" (≤ 20, optional). */
  partnerName: string;
  /** Short note on the guest's Join screen (≤ 80, optional). */
  message: string;
}

export const TOGETHER_NAME_MAX = 20;
export const TOGETHER_MESSAGE_MAX = 80;

/** Everything the person picks before the flash. Shapes follow `Session.settings` in docs/API_CONTRACT.md. */
export interface BoothSettings {
  booth: BoothId | null;
  frameColor: FrameColor;
  /** Premium: the frame picked in the Frame Collection (decides layout, poses and look). */
  frameId: string | null;
  filter: FilterId;
  filterIntensity: number;
  /** Glow (beauty) strength 0–100 on top of the filter; 0 = off (owner request, 12 Dec 2026). */
  glow: number;
  layout: LayoutId;
  caption: string;
  email: string;
  countdown: Countdown;
  shutterSound: boolean;
  shutterMode: ShutterMode;
  together: TogetherSettings;
}

export const DEFAULT_SETTINGS: BoothSettings = {
  booth: null,
  frameColor: "curtain-red",
  frameId: null,
  filter: "warm",
  filterIntensity: 100, // N1
  glow: 0,
  layout: "1x4",
  caption: "",
  email: "",
  countdown: 3,
  shutterSound: true,
  shutterMode: "manual",
  together: { tier: "free", hostName: "", partnerName: "", message: "" },
};

/** Premium look and payment: the Premium booth, or a Together booth on Premium (host pays, K8). */
export const isPremium = (s: Pick<BoothSettings, "booth" | "together">) =>
  s.booth === "premium" || (s.booth === "together" && s.together.tier === "premium");

export const isTogether = (s: Pick<BoothSettings, "booth">) => s.booth === "together";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const v = email.trim();
  if (!v) return "Add an email so we can send your strip.";
  if (!EMAIL_RE.test(v)) return "That email doesn't look right.";
  return null;
}

export const clampCaption = (caption: string) => caption.slice(0, CAPTION_MAX);

/** Accepts anything (e.g. old sessionStorage) and returns valid settings. */
export function sanitizeSettings(raw: unknown): BoothSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof BoothSettings, unknown>>;
  const pick = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  const intensity = Number(r.filterIntensity);
  const glow = Number(r.glow);
  return {
    booth: pick<BoothId | null>(r.booth, [null, ...BOOTHS.map((b) => b.id)], DEFAULT_SETTINGS.booth),
    frameColor: pick(r.frameColor, FRAME_COLORS.map((c) => c.id), DEFAULT_SETTINGS.frameColor),
    frameId: typeof r.frameId === "string" && /^[a-z0-9-]{1,64}$/.test(r.frameId) ? r.frameId : null,
    filter: pick(r.filter, FILTER_IDS, DEFAULT_SETTINGS.filter),
    filterIntensity: Number.isFinite(intensity) ? Math.round(Math.min(100, Math.max(0, intensity))) : 100,
    glow: Number.isFinite(glow) ? Math.round(Math.min(100, Math.max(0, glow))) : 0,
    layout: pick(r.layout, LAYOUTS.map((l) => l.id), DEFAULT_SETTINGS.layout),
    caption: typeof r.caption === "string" ? clampCaption(r.caption) : "",
    email: typeof r.email === "string" ? r.email.slice(0, 254) : "",
    countdown: pick(r.countdown, COUNTDOWNS, DEFAULT_SETTINGS.countdown),
    shutterSound: typeof r.shutterSound === "boolean" ? r.shutterSound : true,
    shutterMode: pick(r.shutterMode, SHUTTER_MODES.map((m) => m.id), DEFAULT_SETTINGS.shutterMode),
    together: sanitizeTogether(r.together),
  };
}

function sanitizeTogether(raw: unknown): TogetherSettings {
  const t = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof TogetherSettings, unknown>>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  return {
    tier: t.tier === "premium" ? "premium" : "free",
    hostName: text(t.hostName, TOGETHER_NAME_MAX),
    partnerName: text(t.partnerName, TOGETHER_NAME_MAX),
    message: text(t.message, TOGETHER_MESSAGE_MAX),
  };
}

/* ---------- Shots and retakes (K9: max 3 retakes per pose) ---------- */

export const retakesLeft = (retakes: readonly number[], pose: number) => MAX_RETAKES - (retakes[pose] ?? 0);
export const canRetake = (retakes: readonly number[], pose: number) => retakesLeft(retakes, pose) > 0;

/** First pose without a photo, or -1 when the strip is full. */
export function nextPose<T>(shots: readonly (T | null)[], poses: number): number {
  for (let i = 0; i < poses; i++) if (!shots[i]) return i;
  return -1;
}

export const isComplete = <T>(shots: readonly (T | null)[], poses: number) => nextPose(shots, poses) === -1;

/** "26 · 11 · 2026", the date printed on the strip. */
export function stripDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())} · ${p(d.getMonth() + 1)} · ${d.getFullYear()}`;
}
