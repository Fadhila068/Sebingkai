import { api } from "@/lib/api";
import type { WallItem } from "@/lib/api/types";
import { composeWall } from "./rotation";

/** Polaroid slots on the Homepage Memory Wall (Figma 3:107 has 11). */
export const WALL_SLOTS = 11;
/** Same page size as `GET /wall?limit=12`: 11 on the wall + 1 waiting in the booth. */
export const WALL_LIMIT = 12;

/**
 * Static samples from the Figma Homepage (captions of Polaroid 1–11 and the
 * booth screen strip "@community"). Newest first, like the API.
 */
const captions = [
  "@mira",
  "dio + ayu",
  "ldr night",
  "besties",
  "@kenzo",
  "first strip",
  "with mom",
  "@lina",
  "dua kota",
  "bff run",
  "prom",
  "@community",
];

export const SAMPLE_WALL: WallItem[] = captions.map((caption, i) => ({
  id: `sample-${String(i + 1).padStart(2, "0")}`,
  imageUrl: `/wall/sample-${String(i + 1).padStart(2, "0")}.svg`,
  caption,
  handle: caption.startsWith("@") ? caption : undefined,
  // One day apart, newest first.
  approvedAt: new Date(Date.UTC(2026, 10, 26 - i, 10)).toISOString(),
}));

/** Our own sample strips (always shown with consent: they are ours). */
export const isSampleItem = (item: WallItem) => item.id.startsWith("sample-");

/**
 * What the page renders first: the samples. Approved strips arrive from
 * `GET /wall` in the browser (`fetchApproved`) and are printed onto the wall by
 * the booth (phase 5), so the page itself stays static and fast.
 */
export async function getWallItems(): Promise<WallItem[]> {
  return composeWall([], SAMPLE_WALL, WALL_LIMIT);
}

/** Approved strips (newest first). The wall keeps its samples if this fails. */
export async function fetchApproved(limit = WALL_LIMIT): Promise<WallItem[]> {
  try {
    return (await api.getWall(limit)).items;
  } catch {
    return [];
  }
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * Text under a strip on the wall: the name the owner typed in Keep, else the
 * strip's caption, else the day it went up ("10 dec").
 */
export function wallLabel(item: WallItem): string {
  if (item.handle?.trim()) return item.handle.trim();
  if (item.caption.trim()) return item.caption.trim();
  const d = new Date(item.approvedAt);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
