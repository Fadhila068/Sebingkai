import { grabFrame } from "./useCamera";

/**
 * "Live" clips for the GIF (owner request, 7 Dec 2026), the web stand-in for an
 * iPhone Live Photo: small frames are kept while the countdown runs, and a few
 * more after the flash. Frames stay on this device like the photos.
 */

export const CLIP_INTERVAL_MS = 100;
/** ~0.8 s before the flash. */
export const CLIP_BEFORE = 8;
/** ~0.6 s after the flash. */
export const CLIP_AFTER = 6;
const CLIP_WIDTH = 320;

/** Keeps the last `max` items. Pure, for tests. */
export function pushRing<T>(ring: T[], item: T, max: number): T[] {
  const next = [...ring, item];
  return next.length > max ? next.slice(next.length - max) : next;
}

export function createClipRecorder(video: HTMLVideoElement) {
  let ring: string[] = [];
  let timer: number | undefined;

  const grab = () => {
    if (video.readyState < 2) return null;
    return grabFrame(video, CLIP_WIDTH).toDataURL("image/jpeg", 0.72);
  };

  return {
    /** Start keeping frames (call when the countdown starts). */
    start() {
      ring = [];
      window.clearInterval(timer);
      timer = window.setInterval(() => {
        const f = grab();
        if (f) ring = pushRing(ring, f, CLIP_BEFORE);
      }, CLIP_INTERVAL_MS);
    },
    /** At the flash: keep recording a little longer, then hand back the whole clip. */
    finish(): Promise<string[]> {
      window.clearInterval(timer);
      const before = ring;
      ring = [];
      return new Promise((resolve) => {
        const after: string[] = [];
        timer = window.setInterval(() => {
          const f = grab();
          if (f) after.push(f);
          if (after.length >= CLIP_AFTER || !f) {
            window.clearInterval(timer);
            resolve([...before, ...after]);
          }
        }, CLIP_INTERVAL_MS);
      });
    },
    stop() {
      window.clearInterval(timer);
      ring = [];
    },
  };
}

/**
 * Playback order for a smooth loop, like a Live Photo that eases back:
 * forward, then backward without repeating the ends (0 1 2 3 2 1).
 */
export function pingPong(length: number): number[] {
  if (length <= 1) return [0];
  const forward = Array.from({ length }, (_, i) => i);
  return [...forward, ...forward.slice(1, -1).reverse()];
}
