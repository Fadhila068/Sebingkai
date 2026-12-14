/**
 * Frame Library catalog (Figma C2 35:4 and C3 73:5203). Browsing only (K17).
 *
 * The static list is the first paint; the Premium group is then replaced by the
 * published frames from `GET /frames` (admin panel, phase 6) via `libraryFrames`.
 * Only Retro Film has detail copy in Figma. The description/details of the other
 * eleven frames are derived from it and still need the owner's approval.
 */

import type { Frame } from "@/lib/api/types";

export type FrameMotif = "film" | "moon" | "sparkle" | "party" | "heart" | "camera";
export type FrameGroup = "premium" | "free";
export type FrameCategory = "classic" | "seasonal" | "celebration" | "color";

export interface CatalogFrame {
  slug: string;
  name: string;
  group: FrameGroup;
  category: FrameCategory;
  badge: "BEST SELLER" | "PRO" | "NEW" | "FREE";
  /** Strip body color: a token name from app/globals.css. */
  color: "ink" | "step-sage" | "step-mauve" | "step-mustard" | "curtain-red" | "cream";
  motif: FrameMotif;
  description: string;
  details: string;
  /** "film" = sprocket strip (Retro Film); "plain" = color strip with four slots. */
  style: "film" | "plain";
  /** Number of poses (slots). */
  poses?: number;
  /** The published frame from `GET /frames` when it has overlay art (phase 6): drawn from the art. */
  art?: Frame;
}



export const FRAMES: CatalogFrame[] = [
  {
    slug: "retro-film",
    name: "Retro Film",
    group: "premium",
    category: "classic",
    badge: "BEST SELLER",
    color: "ink",
    motif: "film",
    style: "film",
    description:
      "Sprocket holes, a hand-stamped date and that warm darkroom grain — like a roll you finally got developed.",
    details: "Film sprockets · date stamp · caption",
  },
  {
    slug: "ketupat-lebaran",
    name: "Ketupat Lebaran",
    group: "premium",
    category: "seasonal",
    badge: "PRO",
    color: "step-sage",
    motif: "moon",
    style: "plain",
    description: "A soft sage strip with a crescent moon, made for open-house photos with the whole family.",
    details: "Crescent motif · date stamp · caption",
  },
  {
    slug: "prom-night",
    name: "Prom Night",
    group: "premium",
    category: "celebration",
    badge: "NEW",
    color: "step-mauve",
    motif: "sparkle",
    style: "plain",
    description: "Mauve and a little sparkle, for the night everyone dressed up and nobody wanted to go home.",
    details: "Sparkle motif · date stamp · caption",
  },
  {
    slug: "confetti-birthday",
    name: "Confetti Birthday",
    group: "premium",
    category: "celebration",
    badge: "PRO",
    color: "step-mustard",
    motif: "party",
    style: "plain",
    description: "Warm mustard with a party popper, for candles, cake and the friend who always shows up late.",
    details: "Party motif · date stamp · caption",
  },
  {
    slug: "love-letter",
    name: "Love Letter",
    group: "premium",
    category: "classic",
    badge: "PRO",
    color: "curtain-red",
    motif: "heart",
    style: "plain",
    description: "Curtain red with a small heart, for two people sharing one frame — even from two cities.",
    details: "Heart motif · date stamp · caption",
  },
  {
    slug: "polaroid-classic",
    name: "Polaroid Classic",
    group: "premium",
    category: "classic",
    badge: "PRO",
    color: "cream",
    motif: "camera",
    style: "plain",
    description: "A clean cream border that lets the photos do the talking, like the instant prints on your fridge.",
    details: "Cream border · date stamp · caption",
  },
  ...(
    [
      ["curtain-red", "Curtain Red", "curtain-red"],
      ["ink", "Ink", "ink"],
      ["cream", "Cream", "cream"],
      ["sage", "Sage", "step-sage"],
      ["mustard", "Mustard", "step-mustard"],
      ["mauve", "Mauve", "step-mauve"],
    ] as const
  ).map(
    ([slug, name, color]): CatalogFrame => ({
      slug,
      name,
      group: "free",
      category: "color",
      badge: "FREE",
      color,
      motif: "camera",
      style: "plain",
      description: `A plain ${name.toLowerCase()} strip that goes with any outfit. Included in every booth at no cost.`,
      details: "Solid color · date stamp · caption",
    }),
  ),
];

export const PREMIUM_NOTE = "Premium · Rp15.000 / session";

export const frameBySlug = (slug: string) => FRAMES.find((f) => f.slug === slug);

export const framesInGroup = (group: FrameGroup, list: CatalogFrame[] = FRAMES) => list.filter((f) => f.group === group);

export type FrameFilter = "all" | "premium" | "free" | "seasonal" | "celebration" | "classic";

export function filterFrames(filter: FrameFilter, list: CatalogFrame[] = FRAMES): CatalogFrame[] {
  switch (filter) {
    case "all":
      return list;
    case "premium":
    case "free":
      return framesInGroup(filter, list);
    default:
      return list.filter((f) => f.category === filter);
  }
}

/** Neighbours inside the same group, for the detail view's 1 / 6 navigation. */
export function frameNeighbours(slug: string, list: CatalogFrame[] = FRAMES) {
  const frame = list.find((f) => f.slug === slug);
  if (!frame) return null;
  const group = framesInGroup(frame.group, list);
  const index = group.findIndex((f) => f.slug === slug);
  return {
    index,
    total: group.length,
    prev: group[(index - 1 + group.length) % group.length].slug,
    next: group[(index + 1) % group.length].slug,
  };
}

const BADGE: Record<NonNullable<Frame["tag"]>, CatalogFrame["badge"]> = {
  "best-seller": "BEST SELLER",
  new: "NEW",
};

/**
 * The library with the published Premium frames from `GET /frames` (in their order),
 * then the six free colors and the free frames made in the admin panel (12 Dec 2026).
 * Launch frames keep their catalog look and copy unless the admin gave them art;
 * frames created in the admin panel are drawn from their art.
 * `null` (still loading, or the request failed) = the static catalog.
 */
export function libraryFrames(published: Frame[] | null): CatalogFrame[] {
  if (!published) return FRAMES;
  const toEntry = (f: Frame): CatalogFrame => {
      const base = frameBySlug(f.id);
      const free = f.tier === "free";
      return {
        slug: f.id,
        name: f.name,
        group: free ? "free" : "premium",
        category: f.category,
        badge: free ? "FREE" : f.tag ? BADGE[f.tag] : "PRO",
        color: base?.color ?? "ink",
        motif: base?.motif ?? "camera",
        style: base?.style ?? "plain",
        description: f.description ?? base?.description ?? "",
        details: base && !f.thumbnailUrl ? base.details : `Frame art · ${f.caption ? "date stamp · caption" : "no caption"}`,
        poses: f.slots.length,
        art: f.thumbnailUrl ? f : undefined,
      };
  };
  const premium = published.filter((f) => f.tier === "premium").map(toEntry);
  const freeFrames = published.filter((f) => f.tier === "free").map(toEntry);
  return [...premium, ...framesInGroup("free"), ...freeFrames];
}
