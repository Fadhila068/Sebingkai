import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FRAME_COLORS, LAYOUTS } from "./options";
import { getFreeOverlayStoragePath } from "./free-overlays";

const mocks = vi.hoisted(() => ({
  createSignedStorageUrl: vi.fn(),
  getFramesBucket: vi.fn(() => "photobooth-frames"),
}));

vi.mock("@/lib/server/storage/supabase", () => ({
  createSignedStorageUrl: mocks.createSignedStorageUrl,
  getFramesBucket: mocks.getFramesBucket,
}));

import { GET } from "@/app/api/free-overlays/route";

describe("Free Booth overlays", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createSignedStorageUrl.mockResolvedValue({
      signedUrl: "https://example.supabase.co/storage/v1/object/sign/photobooth-frames/Sage/overlay(1x4).png?token=sig",
      expiresAt: "2026-12-08T12:00:00.000Z",
    });
  });

  it("maps all 6 Free colors across all 3 layouts to exact storage paths", () => {
    const paths = new Set<string>();
    for (const color of FRAME_COLORS) {
      for (const layout of LAYOUTS) {
        paths.add(getFreeOverlayStoragePath(color.id, layout.id));
      }
    }
    expect(paths.size).toBe(18);
    expect(getFreeOverlayStoragePath("curtain-red", "1x4")).toBe("Curtain-Red/overlay(1x4).png");
    expect(getFreeOverlayStoragePath("sage", "2x2")).toBe("Sage/overlay(2x2).png");
    expect(getFreeOverlayStoragePath("cream", "1x3")).toBe("Cream/overlay(1x3).png");
  });

  it("serves signed Free overlay URLs without payment or Premium overlay endpoint", async () => {
    const req = new NextRequest("http://localhost:3000/api/free-overlays?color=sage&layout=1x4");
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { overlayUrl: string; storagePath: string };
    expect(body.storagePath).toBe("Sage/overlay(1x4).png");
    expect(body.overlayUrl).toContain("Sage/overlay(1x4).png");
    expect(mocks.createSignedStorageUrl).toHaveBeenCalledWith({
      bucket: "photobooth-frames",
      path: "Sage/overlay(1x4).png",
      expiresInSec: 3600,
    });
  });

  it("rejects invalid color or layout query parameters with 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/free-overlays?color=retro-film&layout=1x4");
    const res = await GET(req);
    expect(res.status).toBe(400);
    expect(mocks.createSignedStorageUrl).not.toHaveBeenCalled();
  });
});
