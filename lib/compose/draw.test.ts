import { afterEach, describe, expect, it, vi } from "vitest";
import { freeDesign } from "@/lib/frames/design";
import { composeStrip } from "./draw";

interface DrawCall {
  op: string;
  args: unknown[];
}

function createFakeCanvas(width = 640, height = 480) {
  const calls: DrawCall[] = [];
  const ctx = {
    canvas: null as unknown,
    fillStyle: "",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    scale: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    beginPath: () => undefined,
    roundRect: () => undefined,
    fill: () => undefined,
    fillRect: (...args: unknown[]) => calls.push({ op: "fillRect", args }),
    drawImage: (...args: unknown[]) => calls.push({ op: "drawImage", args }),
    fillText: (...args: unknown[]) => calls.push({ op: "fillText", args }),
    measureText: (text: string) => ({ width: text.length * 10 }),
    getImageData: () => ({ data: new Uint8ClampedArray(4) }),
    putImageData: () => undefined,
  };
  const c = {
    width,
    height,
    calls,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement & { calls: DrawCall[] };
  ctx.canvas = c;
  return c;
}

describe("composeStrip overlay integration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders 4 slots and draws overlay when design.overlay is provided", async () => {
    const createdCanvases: ReturnType<typeof createFakeCanvas>[] = [];
    const fakeOverlayImg = { width: 600, height: 1800 };

    vi.stubGlobal("document", {
      documentElement: {},
      fonts: { load: vi.fn().mockResolvedValue([]) },
      createElement: (tag: string) => {
        if (tag === "canvas") {
          const c = createFakeCanvas(0, 0);
          createdCanvases.push(c);
          return c;
        }
        return {};
      },
    });
    vi.stubGlobal("getComputedStyle", () => ({
      getPropertyValue: () => "",
    }));
    vi.stubGlobal(
      "Image",
      class {
        crossOrigin = "";
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_v: string) {
          queueMicrotask(() => this.onload?.());
        }
        width = fakeOverlayImg.width;
        height = fakeOverlayImg.height;
      },
    );

    const shots = [
      createFakeCanvas(640, 480),
      createFakeCanvas(640, 480),
      createFakeCanvas(640, 480),
      createFakeCanvas(640, 480),
    ];
    const baseDesign = freeDesign("1x4", "cream");
    const result = await composeStrip({
      shots,
      design: { ...baseDesign, overlay: "https://example.supabase.co/overlay(1x4).png" },
      filter: "original",
      filterIntensity: 100,
      caption: "Retro Night",
      date: "08.12.26",
    });

    expect(result.width).toBe(600);
    expect(result.height).toBe(1800);

    const stripCanvas = createdCanvases[0];
    const drawImages = stripCanvas.calls.filter((c) => c.op === "drawImage");
    expect(drawImages).toHaveLength(5);
    expect(drawImages[4].args.slice(1)).toEqual([0, 0, 600, 1800]);
  });
});
