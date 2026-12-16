import type { FrameCaptionStyle, FrameSlot, NewFrameRow } from "./schema";

export interface FrameAssetPaths {
  overlayPath?: string | null;
  thumbnailPath?: string | null;
}

export type FrameAssetMap = Record<string, FrameAssetPaths>;

export interface SeedFrameOptions {
  /** Optional map of frame slug -> real Supabase Storage paths once uploaded. */
  assets?: FrameAssetMap;
  /**
   * By default, frames without an `overlayPath` stay `published: false` so the
   * live Premium booth never serves broken overlays. Set `true` only if testing
   * catalog metadata before PNG assets are uploaded.
   */
  publishWithoutAssets?: boolean;
}

const RETRO_FILM_SLOTS: FrameSlot[] = [
  { x: 48, y: 96, w: 504, h: 336 },
  { x: 48, y: 456, w: 504, h: 336 },
  { x: 48, y: 816, w: 504, h: 336 },
  { x: 48, y: 1176, w: 504, h: 336 },
];

const CLASSIC_PREMIUM_SLOTS: FrameSlot[] = [
  { x: 36, y: 36, w: 528, h: 369 },
  { x: 36, y: 427, w: 528, h: 369 },
  { x: 36, y: 818, w: 528, h: 369 },
  { x: 36, y: 1209, w: 528, h: 369 },
];

const DARK_TEXT_CAPTION: FrameCaptionStyle = {
  font: "Fraunces Italic",
  color: "#2b211c",
  y: 1685,
};

const LIGHT_TEXT_CAPTION: FrameCaptionStyle = {
  font: "Fraunces Italic",
  color: "#f4ebdd",
  y: 1685,
};

const INITIAL_FIGMA_FRAMES: Omit<NewFrameRow, "overlayPath" | "thumbnailPath" | "published">[] = [
  {
    slug: "retro-film",
    name: "Retro Film",
    category: "classic",
    tag: "best-seller",
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: RETRO_FILM_SLOTS,
    captionStyle: { font: "Fraunces Italic", color: "#f4ebdd", y: 1580 },
    description:
      "Sprocket holes, a hand-stamped date and that warm darkroom grain — like a roll you finally got developed.",
  },
  {
    slug: "ketupat-lebaran",
    name: "Ketupat Lebaran",
    category: "seasonal",
    tag: null,
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: CLASSIC_PREMIUM_SLOTS,
    captionStyle: DARK_TEXT_CAPTION,
    description:
      "A soft sage strip with a crescent moon, made for open-house photos with the whole family.",
  },
  {
    slug: "prom-night",
    name: "Prom Night",
    category: "celebration",
    tag: "new",
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: CLASSIC_PREMIUM_SLOTS,
    captionStyle: LIGHT_TEXT_CAPTION,
    description:
      "Mauve and a little sparkle, for the night everyone dressed up and nobody wanted to go home.",
  },
  {
    slug: "confetti-birthday",
    name: "Confetti Birthday",
    category: "celebration",
    tag: null,
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: CLASSIC_PREMIUM_SLOTS,
    captionStyle: DARK_TEXT_CAPTION,
    description:
      "Warm mustard with a party popper, for candles, cake and the friend who always shows up late.",
  },
  {
    slug: "love-letter",
    name: "Love Letter",
    category: "classic",
    tag: null,
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: CLASSIC_PREMIUM_SLOTS,
    captionStyle: LIGHT_TEXT_CAPTION,
    description:
      "Curtain red with a small heart, for two people sharing one frame — even from two cities.",
  },
  {
    slug: "polaroid-classic",
    name: "Polaroid Classic",
    category: "classic",
    tag: null,
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: CLASSIC_PREMIUM_SLOTS,
    captionStyle: DARK_TEXT_CAPTION,
    description:
      "A clean cream border that lets the photos do the talking, like the instant prints on your fridge.",
  },
];

/**
 * Builds the 6 initial Figma Premium frame records.
 * Does not invent placeholder overlay/thumbnail files; accepts real storage paths when provided.
 */
export function buildInitialFramesSeed(options: SeedFrameOptions = {}): NewFrameRow[] {
  const { assets = {}, publishWithoutAssets = false } = options;

  return INITIAL_FIGMA_FRAMES.map((frame) => {
    const asset = assets[frame.slug];
    const overlayPath = asset?.overlayPath ?? null;
    const thumbnailPath = asset?.thumbnailPath ?? null;

    return {
      ...frame,
      overlayPath,
      thumbnailPath,
      published: Boolean(overlayPath) || publishWithoutAssets,
    };
  });
}
