import { describe, expect, it } from "vitest";
import { facePlacement, type FaceBox } from "./face";

const VIDEO = { width: 1280, height: 720 };
const VIEW = { width: 1280, height: 720 }; // same aspect: no crop
/** A box of width `w` (share of 1280) centred at (cx, cy) in raw (unmirrored) video shares. */
const box = (cx: number, cy: number, w = 0.25): FaceBox => ({ x: cx * 1280 - (w * 1280) / 2, y: cy * 720 - (w * 1280) / 2, width: w * 1280, height: w * 1280 });

describe("facePlacement", () => {
  it("no face", () => {
    expect(facePlacement([], VIDEO, VIEW)).toBe("none");
  });

  it("centred, good size → ok", () => {
    expect(facePlacement([box(0.5, 0.5)], VIDEO, VIEW)).toBe("ok");
  });

  it("too small / too big", () => {
    expect(facePlacement([box(0.5, 0.5, 0.08)], VIDEO, VIEW)).toBe("closer");
    expect(facePlacement([box(0.5, 0.5, 0.7)], VIDEO, VIEW)).toBe("back");
  });

  it("mirrors left and right like the stage does", () => {
    // Raw x 0.8 shows on the stage's left side (mirror) → the person moves to their right.
    expect(facePlacement([box(0.8, 0.5)], VIDEO, VIEW)).toBe("right");
    expect(facePlacement([box(0.2, 0.5)], VIDEO, VIEW)).toBe("left");
  });

  it("too low / too high", () => {
    expect(facePlacement([box(0.5, 0.8, 0.2)], VIDEO, VIEW)).toBe("up");
    expect(facePlacement([box(0.5, 0.2, 0.2)], VIDEO, VIEW)).toBe("down");
  });

  it("uses the biggest face", () => {
    expect(facePlacement([box(0.1, 0.5, 0.15), box(0.5, 0.5, 0.3)], VIDEO, VIEW)).toBe("ok");
  });

  it("accounts for object-cover crop on a portrait stage", () => {
    // Portrait 3:4 view of a 16:9 video: only the middle 540 px of width shows.
    const view = { width: 300, height: 400 };
    // Raw x 0.3 is 384 px → 384-370 = 14 px into the visible 540 → far right on the mirrored stage.
    expect(facePlacement([box(0.3, 0.5, 0.15)], VIDEO, view)).toBe("left");
    // Face 0.15 × 1280 = 192 px of 540 visible = 36 % → fine size when centred.
    expect(facePlacement([box(0.5, 0.5, 0.15)], VIDEO, view)).toBe("ok");
  });
});
