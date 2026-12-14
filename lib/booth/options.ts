import type { FilterId } from "@/lib/filters/matrix";

/** Booth choices on Step 01 (Figma 21:3 and the 4 other "picked" states). */
export type BoothId = "free" | "premium" | "frame" | "together" | "filter";

export interface BoothOption {
  id: BoothId;
  number: string;
  name: string;
  badge: "FREE" | "PRO" | "NEW";
  description: string;
  meta: string;
  /** Step 01 footer, "YOU PICKED". */
  picked: string;
  next: { label: string; href: string } | { label: string; comingSoon: string };
  /** Token used for the illustration tile. */
  tone: string;
}

export const BOOTHS: BoothOption[] = [
  {
    id: "free",
    number: "01",
    name: "Free",
    badge: "FREE",
    description: "The classic strip. Four poses, one flash each, printed in warm tones.",
    meta: "4 POSES · 1 STRIP",
    picked: "Free booth · 4 poses",
    next: { label: "NEXT: CUSTOMIZE", href: "/booth/customize" },
    tone: "bg-step-mustard",
  },
  {
    id: "premium",
    number: "02",
    name: "Premium",
    badge: "PRO",
    // K5 (no watermark on any tier) + K11 (poses = frame slots), decided 1 Dec 2026.
    description: "Sharper shots, up to six poses and exclusive frames.",
    meta: "HD · UP TO 6 POSES",
    picked: "Premium booth · up to 6 poses",
    next: { label: "NEXT: CUSTOMIZE", comingSoon: "Premium opens soon — try Free for now." },
    tone: "bg-curtain-deep",
  },
  {
    id: "frame",
    number: "03",
    name: "Frame",
    badge: "FREE",
    description: "Start from a themed border — birthdays, prom, Lebaran, and more.",
    meta: "20+ THEMED FRAMES",
    picked: "Frame library · browse",
    next: { label: "NEXT: BROWSE FRAMES", href: "/frames" },
    tone: "bg-step-sage",
  },
  {
    id: "together",
    number: "04",
    name: "Together",
    badge: "NEW",
    description: "Two devices, one strip. Made for hearts that live far apart.",
    meta: "2 DEVICES · 1 STRIP",
    picked: "Together · 2 devices",
    next: { label: "NEXT: CUSTOMIZE", comingSoon: "Together opens soon — try Free for now." },
    tone: "bg-step-blue",
  },
  {
    id: "filter",
    number: "05",
    name: "Filter",
    badge: "FREE",
    description: "Pick a mood first: black & white, film grain, or soft sepia.",
    meta: "B&W · FILM · SEPIA",
    picked: "Filter lab · live",
    next: { label: "NEXT: TRY FILTERS", href: "/filters" },
    tone: "bg-step-terracotta",
  },
];

export type FrameColor = "curtain-red" | "ink" | "cream" | "sage" | "mustard" | "mauve";

export interface FrameColorOption {
  id: FrameColor;
  label: string;
  /** CSS color (token variable). */
  fill: string;
  /** Caption/date color on this frame. */
  text: string;
  /** Darker edge for light frames so they read on paper. */
  edge?: string;
}

export const FRAME_COLORS: FrameColorOption[] = [
  { id: "curtain-red", label: "Curtain Red", fill: "var(--color-curtain-red)", text: "var(--color-cream)" },
  { id: "ink", label: "Ink", fill: "var(--color-ink)", text: "var(--color-cream)" },
  { id: "cream", label: "Cream", fill: "var(--color-cream)", text: "var(--color-ink)", edge: "var(--color-line)" },
  { id: "sage", label: "Sage", fill: "var(--color-step-sage)", text: "var(--color-ink)" },
  { id: "mustard", label: "Mustard", fill: "var(--color-step-mustard)", text: "var(--color-ink)" },
  { id: "mauve", label: "Mauve", fill: "var(--color-step-mauve)", text: "var(--color-cream)" },
];

export interface FilterOption {
  id: FilterId;
  label: string;
  /** Chip dot (Figma: Warm mustard, B&W ink, Film blue, Sepia terracotta, Original paper). */
  dot: string;
  mood: string;
  about: string;
}

/** Filter order follows Filter Lab (73:4958). Only Warm's text is in Figma; the rest are derived from it. */
export const FILTERS: FilterOption[] = [
  {
    id: "original",
    label: "Original",
    dot: "var(--color-paper-deep)",
    mood: "AS THE CAMERA SEES IT",
    about: "No filter at all — true colors, straight from your camera.",
  },
  {
    id: "warm",
    label: "Warm",
    dot: "var(--color-step-mustard)",
    mood: "GOLDEN-HOUR GLOW",
    about: "Softens shadows — flattering on laptop webcams and dim rooms.",
  },
  {
    id: "bw",
    label: "B&W",
    dot: "var(--color-ink)",
    mood: "CLASSIC BOOTH",
    about: "Crisp black & white with a little extra contrast, like the old machines.",
  },
  {
    id: "film",
    label: "Film",
    dot: "var(--color-step-blue)",
    mood: "SNAPSHOT ON 35MM",
    about: "Muted colors and lifted blacks — feels like a roll you just picked up.",
  },
  {
    id: "sepia",
    label: "Sepia",
    dot: "var(--color-step-terracotta)",
    mood: "FOUND IN A SHOEBOX",
    about: "Brown, soft and timeless — every strip looks like a keepsake.",
  },
  {
    id: "soft-glow",
    label: "Soft Glow",
    dot: "var(--color-step-mauve)",
    mood: "DREAMY & BRIGHT",
    about: "Lifts the light and eases contrast — kind to skin and late nights.",
  },
  {
    id: "faded-90s",
    label: "Faded 90s",
    dot: "var(--color-step-sage)",
    mood: "MALL PHOTO STICKER",
    about: "Washed-out colors with a pink haze, straight from a 90s album.",
  },
  {
    id: "cool-blue",
    label: "Cool Blue",
    dot: "var(--color-silver-deep)",
    mood: "BLUE-HOUR CALM",
    about: "Cools the tones down — clean and calm in bright or warm rooms.",
  },
];

export const filterOption = (id: FilterId) => FILTERS.find((f) => f.id === id) ?? FILTERS[0];
export const frameColorOption = (id: FrameColor) => FRAME_COLORS.find((c) => c.id === id) ?? FRAME_COLORS[0];

export type LayoutId = "1x4" | "2x2" | "1x3";

export const LAYOUTS: { id: LayoutId; label: string; grid: string; poses: number }[] = [
  { id: "1x4", label: "Classic strip", grid: "1 × 4", poses: 4 },
  { id: "2x2", label: "Grid", grid: "2 × 2", poses: 4 },
  { id: "1x3", label: "Wide", grid: "1 × 3", poses: 3 },
];

export const layoutOption = (id: LayoutId) => LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0];

/** Pose prompts. 2–4 come from Figma (21:644); pose 1 was decided on 1 Dec 2026. */
export const POSES = [
  { prompt: "Big smile", short: "big smile" },
  { prompt: "Your silliest face", short: "silliest face" },
  { prompt: "Look away & laugh", short: "look away & laugh" },
  { prompt: "Heart hands", short: "heart hands" },
  // 5–6: only for Premium frames with more slots (K11). Derived, not in Figma.
  { prompt: "Strike a pose", short: "strike a pose" },
  { prompt: "Wave goodbye", short: "wave goodbye" },
];

/** Capture: "manual" waits for TAKE PHOTO before each pose, "auto" runs pose after pose (owner request, 7 Dec 2026). */
export const SHUTTER_MODES = [
  { id: "manual", label: "Manual" },
  { id: "auto", label: "Auto" },
] as const;
export type ShutterMode = (typeof SHUTTER_MODES)[number]["id"];

export const COUNTDOWNS = [3, 5, 10] as const;
export type Countdown = (typeof COUNTDOWNS)[number];

export const CAPTION_MAX = 30;
export const MAX_RETAKES = 3;

/** Prompt for pose `i` (any frame size). */
export const posePrompt = (i: number) => POSES[Math.min(i, POSES.length - 1)];
