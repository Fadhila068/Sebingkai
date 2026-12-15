import { describe, expect, it } from "vitest";
import { pingPong } from "@/lib/camera/clip";
import { GIF_LOOP_MS, liveFrameDelay, PAIR_GAP, pairHalves } from "./draw";

describe("live strip timing", () => {
  it("one loop lasts about 5 s: the 900 ms rest plus the clip frames", () => {
    const frames = pingPong(14).length;
    const total = 900 + frames * liveFrameDelay(frames);
    expect(Math.abs(total - GIF_LOOP_MS)).toBeLessThanOrEqual(150);
  });

  it("delays are whole GIF steps (10 ms) and never too fast", () => {
    expect(liveFrameDelay(26) % 10).toBe(0);
    expect(liveFrameDelay(1000)).toBe(20);
  });
});

describe("Together slot halves", () => {
  it("splits a slot into two equal halves with a 3% gap (like the preview)", () => {
    const [l, r] = pairHalves({ x: 36, y: 36, w: 528, h: 360 });
    expect(l.w).toBeCloseTo(r.w);
    expect(l.x).toBe(36);
    expect(r.x + r.w).toBeCloseTo(36 + 528);
    expect(r.x - (l.x + l.w)).toBeCloseTo(528 * PAIR_GAP);
    expect(l.h).toBe(360);
  });
});
