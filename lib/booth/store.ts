"use client";

import { useSyncExternalStore } from "react";
import { clearLink, getLink } from "./link";
import { clearTogether } from "@/lib/together/link";
import { closeLive } from "@/lib/together/live";
import { clearOrder } from "./payment";
import { clearSessionShots, deleteShot, loadShots, putShot } from "./photoStore";
import { type BoothSettings, DEFAULT_SETTINGS, sanitizeSettings } from "./session";

/**
 * Booth state shared by Step 01–05 and Filter Lab.
 * - settings: sessionStorage (and the backend session, saved from Customize);
 * - shots: IndexedDB on this device, restored after a refresh (`restored`);
 * - retakes + `version` (bumped on every shot change): sessionStorage.
 */

export interface Shot {
  /** Mirrored, unfiltered frame as captured. Filters are applied when the strip is composed. */
  canvas: HTMLCanvasElement;
  /** JPEG data URL of `canvas` for <img>. */
  url: string;
  /** Small frames from ~0.8 s before to ~0.6 s after the flash: the "live" part of the GIF. */
  clip?: string[];
}

export interface BoothState {
  settings: BoothSettings;
  shots: (Shot | null)[];
  /**
   * Together (phase 7b): the other person's photo for each pose, received over the
   * video line. In memory only; a refresh mid-shoot reshoots poses missing a half.
   */
  partners: (Shot | null)[];
  retakes: number[];
  /** Changes whenever the photos change, so Keep knows the strip it uploaded is stale. */
  version: number;
  /** False until saved shots have been read back after a page load. */
  restored: boolean;
}

const STORAGE_KEY = "photobooth.booth.v1";
const PROGRESS_KEY = "photobooth.progress.v1";
const RESTORE_TIMEOUT_MS = 3000;
const SERVER_STATE: BoothState = { settings: DEFAULT_SETTINGS, shots: [], partners: [], retakes: [], version: 0, restored: false };

interface Progress {
  sessionId: string;
  retakes: number[];
  version: number;
}

let state: BoothState | null = null;
const listeners = new Set<() => void>();

function readJson(key: string): unknown {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // Private mode or bad JSON: start fresh.
  }
}

function writeJson(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the session still works in memory.
  }
}

function readProgress(sessionId: string): Progress | null {
  const p = readJson(PROGRESS_KEY) as Partial<Progress> | null;
  if (!p || p.sessionId !== sessionId || !Array.isArray(p.retakes)) return null;
  return {
    sessionId,
    retakes: p.retakes.map((n) => (Number.isInteger(n) && n >= 0 ? n : 0)),
    version: Number.isInteger(p.version) ? (p.version as number) : 0,
  };
}

function load(): BoothState {
  const settings = sanitizeSettings(readJson(STORAGE_KEY) ?? undefined);
  queueMicrotask(restoreShots);
  return { settings, shots: [], partners: [], retakes: [], version: 0, restored: false };
}

function imageToShot(url: string, clip?: string[]): Promise<Shot> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d")!.drawImage(img, 0, 0);
      resolve({ canvas, url, clip });
    };
    img.onerror = () => reject(new Error("Saved shot is unreadable"));
    img.src = url;
  });
}

async function restoreShots() {
  const link = getLink();
  let shots: (Shot | null)[] = [];
  let retakes: number[] = [];
  let version = 0;
  try {
    // Never let a stuck database (blocked by another tab) hold up the booth.
    const urls = await Promise.race([
      loadShots(link?.id ?? null),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("IndexedDB timeout")), RESTORE_TIMEOUT_MS)),
    ]);
    const progress = link ? readProgress(link.id) : null;
    if (link && progress) {
      shots = await Promise.all(Array.from(urls, (u) => (u ? imageToShot(u.url, u.clip).catch(() => null) : null)));
      retakes = progress.retakes;
      version = progress.version;
    }
  } catch {
    // No IndexedDB (old browser, private mode): photos stay in memory only.
  }
  const s = current();
  // Something was shot before the read finished: keep the newer state.
  if (s.version > 0 || s.shots.some(Boolean)) set({ ...s, restored: true });
  else set({ ...s, shots, retakes, version, restored: true });
}

function current(): BoothState {
  if (!state) state = load();
  return state;
}

function set(next: BoothState) {
  const prev = current();
  state = next;
  if (next.settings !== prev.settings) writeJson(STORAGE_KEY, next.settings);
  if (next.version !== prev.version || next.retakes !== prev.retakes) {
    const link = getLink();
    if (link) writeJson(PROGRESS_KEY, { sessionId: link.id, retakes: next.retakes, version: next.version } satisfies Progress);
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Saving to IndexedDB is best effort: the booth works without it. */
function persist(task: (sessionId: string) => Promise<void>) {
  const link = getLink();
  if (link) task(link.id).catch(() => {});
}

export function useBooth(): BoothState {
  return useSyncExternalStore(subscribe, current, () => SERVER_STATE);
}

export const getBooth = current;

export function updateSettings(patch: Partial<BoothSettings>) {
  const s = current();
  set({ ...s, settings: { ...s.settings, ...patch } });
}

export function setShot(pose: number, shot: Shot) {
  const s = current();
  const shots = [...s.shots];
  shots[pose] = shot;
  set({ ...s, shots, version: s.version + 1 });
  persist((id) => putShot(id, pose, shot.url, shot.clip));
}

/** The live clip arrives a moment after the photo. It doesn't change the PNG, so no new version. */
export function setShotClip(pose: number, clip: string[], forUrl?: string) {
  const s = current();
  const shot = s.shots[pose];
  // The pose may have been retaken meanwhile: the clip belongs to the old photo.
  if (!shot || (forUrl && shot.url !== forUrl)) return;
  const shots = [...s.shots];
  shots[pose] = { ...shot, clip };
  set({ ...s, shots });
  persist((id) => putShot(id, pose, shot.url, clip));
}

/** Clears a pose so it is shot again, and counts the retake. */
export function retakePose(pose: number) {
  const s = current();
  const shots = [...s.shots];
  shots[pose] = null;
  const partners = [...s.partners];
  partners[pose] = null;
  const retakes = [...s.retakes];
  retakes[pose] = (retakes[pose] ?? 0) + 1;
  set({ ...s, shots, partners, retakes, version: s.version + 1 });
  persist((id) => deleteShot(id, pose));
}

/**
 * Together: the partner's photo for a pose (a JPEG data URL from the video line).
 * `take` guards against a late photo of a pose that was retaken meanwhile.
 */
export async function setPartnerShot(pose: number, url: string, take: number) {
  const shot = await imageToShot(url);
  const s = current();
  if ((s.retakes[pose] ?? 0) !== take) return;
  const partners = [...s.partners];
  partners[pose] = shot;
  set({ ...s, partners, version: s.version + 1 });
}

/** Together: the partner's live clip, once it arrives (does not change the strip). */
export function setPartnerClip(pose: number, clip: string[], take: number) {
  const s = current();
  const shot = s.partners[pose];
  if (!shot || (s.retakes[pose] ?? 0) !== take) return;
  const partners = [...s.partners];
  partners[pose] = { ...shot, clip };
  set({ ...s, partners });
}

/** Drop photos (e.g. layout changed). Settings and the backend session stay. */
export function clearShots() {
  const s = current();
  if (!s.shots.length && !s.retakes.length && !s.partners.length) return;
  set({ ...s, shots: [], partners: [], retakes: [], version: s.version + 1 });
  persist(clearSessionShots);
}

/**
 * Forget the backend session and its photos ("START A NEW STRIP", or the
 * session expired). Settings stay so the next strip starts from them.
 */
export function endSession() {
  const link = getLink();
  if (link) clearSessionShots(link.id).catch(() => {});
  clearLink();
  clearOrder();
  // A new strip is a new room too (phase 7).
  clearTogether();
  closeLive();
  try {
    sessionStorage.removeItem(PROGRESS_KEY);
  } catch {
    // ignore
  }
  const s = current();
  set({ ...s, shots: [], partners: [], retakes: [], version: 0, restored: true });
}
