import { describe, expect, it } from "vitest";
import type { Frame } from "@/lib/api/types";
import { FRAMES, filterFrames, frameNeighbours, libraryFrames } from "./catalog";

describe("frame catalog", () => {
  it("matches the Figma library counts: 12 frames, 6 premium, 6 free", () => {
    expect(FRAMES).toHaveLength(12);
    expect(filterFrames("premium")).toHaveLength(6);
    expect(filterFrames("free")).toHaveLength(6);
  });

  it("has unique slugs", () => {
    expect(new Set(FRAMES.map((f) => f.slug)).size).toBe(FRAMES.length);
  });

  it("filters by category", () => {
    expect(filterFrames("celebration").map((f) => f.name)).toEqual(["Prom Night", "Confetti Birthday"]);
    expect(filterFrames("seasonal").map((f) => f.name)).toEqual(["Ketupat Lebaran"]);
  });

  it("navigates within a group and wraps around (1 / 6)", () => {
    expect(frameNeighbours("retro-film")).toEqual({
      index: 0,
      total: 6,
      prev: "polaroid-classic",
      next: "ketupat-lebaran",
    });
    expect(frameNeighbours("mauve")?.next).toBe("curtain-red");
    expect(frameNeighbours("nope")).toBeNull();
  });
});

describe("libraryFrames", () => {
  const api = (over: Partial<Frame>): Frame => ({
    id: "retro-film",
    name: "Retro Film",
    category: "classic",
    tier: "premium",
    layout: "1x4",
    slots: [{ x: 0, y: 0, w: 10, h: 10 }],
    caption: null,
    thumbnailUrl: "",
    ...over,
  });

  it("is the static catalog until the published frames arrive", () => {
    expect(libraryFrames(null)).toBe(FRAMES);
  });

  it("shows only published Premium frames, in their order, then the free colors", () => {
    const list = libraryFrames([api({ id: "prom-night", name: "Prom Night", tag: "new" }), api({})]);
    expect(list.filter((f) => f.group === "premium").map((f) => f.slug)).toEqual(["prom-night", "retro-film"]);
    expect(list.filter((f) => f.group === "free")).toHaveLength(6);
    expect(list[0]).toMatchObject({ badge: "NEW", motif: "sparkle", art: undefined });
  });

  it("frames with art (new or launch) are drawn from the art", () => {
    const [sakura] = libraryFrames([api({ id: "sakura", name: "Sakura", category: "seasonal", thumbnailUrl: "blob:s" })]);
    expect(sakura).toMatchObject({ slug: "sakura", badge: "PRO", poses: 1, details: "Frame art · no caption" });
    expect(sakura.art?.thumbnailUrl).toBe("blob:s");
    expect(frameNeighbours("sakura", libraryFrames([api({ id: "sakura", thumbnailUrl: "x" })]))).toMatchObject({ index: 0, total: 1 });
  });
});

describe("libraryFrames · free frames from the admin panel", () => {
  it("come after the six colors, marked FREE, drawn from their art", () => {
    const art: Frame = {
      id: "batik-pastel",
      name: "Batik Pastel",
      category: "classic",
      tier: "free",
      layout: "1x4",
      slots: [{ x: 0, y: 0, w: 10, h: 10 }],
      caption: null,
      thumbnailUrl: "blob:b",
    };
    const free = libraryFrames([art]).filter((f) => f.group === "free");
    expect(free).toHaveLength(7);
    expect(free[6]).toMatchObject({ slug: "batik-pastel", badge: "FREE", group: "free" });
    expect(free[6].art?.thumbnailUrl).toBe("blob:b");
  });
});
