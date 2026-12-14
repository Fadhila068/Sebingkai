import { describe, expect, it } from "vitest";
import { applyMatrix, FILTER_IDS, FILTER_MATRICES, filterMatrix, glowMatrix, glowSoften, IDENTITY, lookMatrix, multiply, saturate, toSvgValues } from "./matrix";

const px = (r: number, g: number, b: number) => new Uint8ClampedArray([r, g, b, 255]);

describe("filter matrices", () => {
  it("has a matrix for all 8 filters", () => {
    expect(FILTER_IDS).toHaveLength(8);
    for (const id of FILTER_IDS) expect(FILTER_MATRICES[id]).toHaveLength(20);
  });

  it("intensity 0 is the original photo, 100 is the full filter", () => {
    expect(filterMatrix("warm", 0)).toEqual(IDENTITY);
    expect(filterMatrix("warm", 100)).toEqual(FILTER_MATRICES.warm);
    expect(filterMatrix("warm", 250)).toEqual(FILTER_MATRICES.warm);
  });

  it("intensity 50 lands halfway", () => {
    const half = filterMatrix("bw", 50);
    expect(half[0]).toBeCloseTo((1 + FILTER_MATRICES.bw[0]) / 2);
  });

  it("multiply by identity changes nothing", () => {
    expect(multiply(IDENTITY, saturate(0.5))).toEqual(saturate(0.5));
  });

  it("black & white makes every channel equal", () => {
    const d = px(200, 40, 90);
    applyMatrix(d, FILTER_MATRICES.bw);
    expect(d[0]).toBe(d[1]);
    expect(d[1]).toBe(d[2]);
  });

  it("warm pushes red up and blue down", () => {
    const d = px(128, 128, 128);
    applyMatrix(d, FILTER_MATRICES.warm);
    expect(d[0]).toBeGreaterThan(128);
    expect(d[2]).toBeLessThan(128);
    expect(d[3]).toBe(255);
  });

  it("formats SVG values", () => {
    expect(toSvgValues(IDENTITY)).toBe("1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 1 0");
  });
});

describe("glow", () => {
  it("off = the filter alone", () => {
    expect(glowMatrix(0)).toEqual(IDENTITY);
    expect(lookMatrix("warm", 100, 0)).toEqual(FILTER_MATRICES.warm);
    expect(glowSoften(0).opacity).toBe(0);
  });

  it("brightens and lifts shadows (skin looks brighter, softer)", () => {
    const skin = px(170, 120, 100);
    applyMatrix(skin, glowMatrix(100));
    expect(skin[0]).toBeGreaterThan(170);
    expect(skin[1]).toBeGreaterThan(120);
    const shadow = px(30, 30, 30);
    applyMatrix(shadow, glowMatrix(100));
    expect(shadow[0]).toBeGreaterThan(30);
  });

  it("works on top of black & white without bringing colour back", () => {
    const d = px(200, 40, 90);
    applyMatrix(d, lookMatrix("bw", 100, 100));
    expect(Math.abs(d[0] - d[2])).toBeLessThanOrEqual(8);
  });
});
