// @vitest-environment node
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRow } from "../db/schema";

const frameStore = new Map<string, FrameRow>();
const usedFrameIds = new Set<string>();

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  return {
    ...actual,
    getDb: () => ({}) as import("../db").Database,
  };
});

vi.mock("../db/repositories/frames", () => ({
  listPublishedFrames: vi.fn(
    async (filter: { tier?: string; category?: string } = {}) =>
      Array.from(frameStore.values()).filter(
        (f) =>
          f.published &&
          (!filter.tier || f.tier === filter.tier) &&
          (!filter.category || f.category === filter.category),
      ),
  ),
  listAllFramesAdmin: vi.fn(async () => Array.from(frameStore.values())),
  getFrameBySlug: vi.fn(
    async (slug: string) => Array.from(frameStore.values()).find((f) => f.slug === slug) ?? null,
  ),
  getFrameById: vi.fn(async (id: string) => frameStore.get(id) ?? null),
  getFrameByPublicId: vi.fn(
    async (id: string) =>
      frameStore.get(id) ?? Array.from(frameStore.values()).find((f) => f.slug === id) ?? null,
  ),
  createFrame: vi.fn(async (data: Record<string, unknown>) => {
    const id = randomUUID();
    const row: FrameRow = {
      id,
      slug: data.slug as string,
      name: data.name as string,
      category: data.category as FrameRow["category"],
      tag: (data.tag as FrameRow["tag"]) ?? null,
      tier: data.tier as FrameRow["tier"],
      booth: (data.booth as FrameRow["booth"]) ?? "premium",
      layout: data.layout as string,
      slots: data.slots as FrameRow["slots"],
      captionStyle: (data.captionStyle as FrameRow["captionStyle"]) ?? null,
      description: (data.description as string | null) ?? null,
      overlayPath: (data.overlayPath as string | null) ?? null,
      thumbnailPath: (data.thumbnailPath as string | null) ?? null,
      published: Boolean(data.published),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    frameStore.set(id, row);
    return row;
  }),
  updateFrameById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = frameStore.get(id);
    if (!existing) return null;
    const updated: FrameRow = { ...existing, ...patch } as FrameRow;
    frameStore.set(id, updated);
    return updated;
  }),
  deleteFrameById: vi.fn(async (id: string) => frameStore.delete(id)),
  countSessionsUsingFrame: vi.fn(async (id: string) => (usedFrameIds.has(id) ? 1 : 0)),
}));

import { GET as getAdminFramesRoute, POST as postAdminFramesRoute } from "@/app/api/admin/frames/route";
import { GET as getPublicFramesRoute } from "@/app/api/frames/route";
import { GET as getPublicFrameRoute } from "@/app/api/frames/[slug]/route";
import { ADMIN_COOKIE_NAME, signAdminJwt } from "../auth/admin";
import {
  createAdminFrame,
  deleteAdminFrame,
  getPublicFrameDetail,
  listPublicFrames,
  updateAdminFrame,
  uploadAdminFrameOverlay,
} from "./service";

const TEST_ADMIN_SECRET = "0123456789abcdef0123456789abcdef";
const PNG_HEADER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

const VALID_SLOTS = [
  { x: 48, y: 96, w: 504, h: 336 },
  { x: 48, y: 456, w: 504, h: 336 },
  { x: 48, y: 816, w: 504, h: 336 },
  { x: 48, y: 1176, w: 504, h: 336 },
];

const mockSignUrl = vi.fn(async ({ path }: { path: string }) => ({
  signedUrl: `https://supabase.test/storage/sign/${path}`,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
}));

const mockUpload = vi.fn(async ({ path }: { path: string }) => path);

function seedInitialFrames() {
  const pubId = randomUUID();
  frameStore.set(pubId, {
    id: pubId,
    slug: "retro-film",
    name: "Retro Film",
    category: "classic",
    tag: "best-seller",
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: VALID_SLOTS,
    captionStyle: { font: "Fraunces Italic", color: "#f4ebdd", y: 1580 },
    description: "Retro film strip",
    overlayPath: "frames/retro-film/overlay.png",
    thumbnailPath: "frames/retro-film/thumb.png",
    published: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const draftId = randomUUID();
  frameStore.set(draftId, {
    id: draftId,
    slug: "ketupat-lebaran",
    name: "Ketupat Lebaran",
    category: "seasonal",
    tag: null,
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: VALID_SLOTS,
    captionStyle: null,
    description: "Unpublished without assets",
    overlayPath: null,
    thumbnailPath: null,
    published: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  return { pubId, draftId };
}

describe("Public Frame API", () => {
  beforeEach(() => {
    frameStore.clear();
    usedFrameIds.clear();
    mockSignUrl.mockClear();
    seedInitialFrames();
  });

  it("lists only published frames, filters by tier/category, and omits overlayPath", async () => {
    const all = await listPublicFrames({}, { createSignedUrl: mockSignUrl });
    expect(all.ok).toBe(true);
    if (!all.ok) return;
    expect(all.data.frames).toHaveLength(1);
    expect(all.data.frames[0].id).toBe("retro-film");
    expect(all.data.frames[0].thumbnailUrl).toContain("frames/retro-film/thumb.png");
    expect("overlayPath" in all.data.frames[0]).toBe(false);

    const seasonal = await listPublicFrames({ category: "seasonal" }, { createSignedUrl: mockSignUrl });
    expect(seasonal.ok).toBe(true);
    if (seasonal.ok) expect(seasonal.data.frames).toHaveLength(0);
  });

  it("returns published frame detail by slug and hides unpublished frames", async () => {
    const pub = await getPublicFrameDetail("retro-film", { createSignedUrl: mockSignUrl });
    expect(pub.ok).toBe(true);

    const draft = await getPublicFrameDetail("ketupat-lebaran", { createSignedUrl: mockSignUrl });
    expect(draft.ok).toBe(false);
    if (!draft.ok) expect(draft.status).toBe(404);
  });

  it("handles public GET /api/frames and GET /api/frames/[slug] routes", async () => {
    const res = await getPublicFramesRoute(
      new NextRequest("http://localhost:3000/api/frames?tier=invalid"),
    );
    expect(res.status).toBe(400);

    const detailRes = await getPublicFrameRoute(
      new NextRequest("http://localhost:3000/api/frames/ketupat-lebaran"),
      { params: Promise.resolve({ slug: "ketupat-lebaran" }) } as RouteContext<"/api/frames/[slug]">,
    );
    expect(detailRes.status).toBe(404);
  });
});

describe("Admin Frame Management & Authorization", () => {
  beforeEach(() => {
    frameStore.clear();
    usedFrameIds.clear();
    mockUpload.mockClear();
    mockSignUrl.mockClear();
    process.env.ADMIN_JWT_SECRET = TEST_ADMIN_SECRET;
  });

  it("rejects unauthenticated admin requests and invalid Origin headers", async () => {
    const unauth = await getAdminFramesRoute(
      new NextRequest("http://localhost:3000/api/admin/frames"),
    );
    expect(unauth.status).toBe(401);

    const jwt = await signAdminJwt({ id: randomUUID(), email: "admin@sebingkai.id" }, TEST_ADMIN_SECRET);
    const badOrigin = await postAdminFramesRoute(
      new NextRequest("http://localhost:3000/api/admin/frames", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          cookie: `${ADMIN_COOKIE_NAME}=${jwt}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(badOrigin.status).toBe(403);
  });

  it("creates, uploads valid PNG assets, publishes without redeploy, and rejects invalid uploads", async () => {
    // Rejects publishing without overlay asset
    const noOverlay = await createAdminFrame(
      {
        slug: "no-overlay",
        name: "No Overlay",
        category: "classic",
        tier: "premium",
        layout: "1x4",
        slots: VALID_SLOTS,
        published: true,
      },
      {},
      { uploadObject: mockUpload },
    );
    expect(noOverlay.ok).toBe(false);
    if (!noOverlay.ok) expect(noOverlay.code).toBe("OVERLAY_REQUIRED");

    // Rejects spoofed non-PNG overlay file
    const fakePng = new File([new Uint8Array([0x00, 0x01, 0x02, 0x03])], "hack.png", {
      type: "image/png",
    });
    const invalidFile = await createAdminFrame(
      {
        slug: "bad-file",
        name: "Bad File",
        category: "classic",
        tier: "premium",
        layout: "1x4",
        slots: VALID_SLOTS,
        published: true,
      },
      { overlay: fakePng },
      { uploadObject: mockUpload },
    );
    expect(invalidFile.ok).toBe(false);
    if (!invalidFile.ok) expect(invalidFile.code).toBe("INVALID_FILE_TYPE");

    // Valid creation + upload + publish
    const overlayFile = new File([PNG_HEADER], "overlay.png", { type: "image/png" });
    const thumbFile = new File([PNG_HEADER], "thumb.png", { type: "image/png" });
    const created = await createAdminFrame(
      {
        slug: "midnight-roll",
        name: "Midnight Roll",
        category: "classic",
        tag: "new",
        tier: "premium",
        layout: "1x4",
        slots: VALID_SLOTS,
        caption: { font: "Fraunces Italic", color: "#f4ebdd", y: 1580 },
        published: false,
      },
      { overlay: overlayFile, thumbnail: thumbFile },
      { uploadObject: mockUpload },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(mockUpload).toHaveBeenCalledTimes(2);
    expect(created.data.frame.published).toBe(false);

    // Publish via PATCH -> immediately visible in public list
    const published = await updateAdminFrame(
      created.data.frame.id,
      { published: true },
      {},
      { uploadObject: mockUpload },
    );
    expect(published.ok).toBe(true);

    const publicList = await listPublicFrames({}, { createSignedUrl: mockSignUrl });
    expect(publicList.ok).toBe(true);
    if (publicList.ok) {
      expect(publicList.data.frames.map((f) => f.id)).toContain("midnight-roll");
    }
  });

  it("soft-unpublishes a frame in use by existing sessions and hard-deletes unused frames", async () => {
    const { pubId, draftId } = seedInitialFrames();
    usedFrameIds.add(pubId);

    const softDelete = await deleteAdminFrame(pubId);
    expect(softDelete.ok).toBe(true);
    if (softDelete.ok) {
      expect(softDelete.data.deleted).toBe(false);
      expect(softDelete.data.unpublished).toBe(true);
      expect(frameStore.get(pubId)?.published).toBe(false);
    }

    const hardDelete = await deleteAdminFrame(draftId);
    expect(hardDelete.ok).toBe(true);
    if (hardDelete.ok) {
      expect(hardDelete.data.deleted).toBe(true);
      expect(frameStore.has(draftId)).toBe(false);
    }
  });

  it("accepts the contract's AdminFrameBody (kebab-case id) and returns AdminFrame", async () => {
    const created = await createAdminFrame(
      {
        id: "sakura-pink",
        name: "Sakura",
        category: "seasonal",
        tier: "free",
        layout: "1x4",
        slots: VALID_SLOTS,
        caption: null,
        published: false,
      },
      {},
      { uploadObject: mockUpload, createSignedUrl: mockSignUrl },
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.frame).toMatchObject({ id: "sakura-pink", published: false, thumbnailUrl: "" });
    expect(created.data.frame.updatedAt).toEqual(expect.any(String));
    expect("slug" in created.data.frame).toBe(false);

    // Admin routes address the frame by the same id.
    const renamed = await updateAdminFrame("sakura-pink", { name: "Sakura Pink" }, {}, { createSignedUrl: mockSignUrl });
    expect(renamed.ok && renamed.data.frame.name).toBe("Sakura Pink");

    const colorCategory = await createAdminFrame(
      { id: "red", name: "Red", category: "color", tier: "free", layout: "1x4", slots: VALID_SLOTS },
      {},
      { uploadObject: mockUpload },
    );
    expect(colorCategory.ok).toBe(false);
  });

  it("PUT /admin/frames/{id}/overlay stores the PNG art and a thumbnail (Q17)", async () => {
    seedInitialFrames();
    const png = (w: number, h: number) => {
      const buf = Buffer.alloc(33);
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
      buf.writeUInt32BE(13, 8);
      buf.write("IHDR", 12, "ascii");
      buf.writeUInt32BE(w, 16);
      buf.writeUInt32BE(h, 20);
      return buf;
    };
    const deps = {
      uploadObject: mockUpload,
      createSignedUrl: mockSignUrl,
      makeThumbnail: async () => Buffer.from("thumb"),
    };

    const wrongSize = await uploadAdminFrameOverlay("ketupat-lebaran", png(500, 500), "image/png", deps);
    expect(wrongSize.ok).toBe(false);
    if (!wrongSize.ok) expect(wrongSize.code).toBe("INVALID_OVERLAY_SIZE");

    const notPng = await uploadAdminFrameOverlay("ketupat-lebaran", Buffer.from("hello"), "image/png", deps);
    expect(notPng.ok).toBe(false);

    const missing = await uploadAdminFrameOverlay("no-such-frame", png(600, 1800), "image/png", deps);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(404);

    mockUpload.mockClear();
    const ok = await uploadAdminFrameOverlay("ketupat-lebaran", png(1200, 3600), "image/png", deps);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(mockUpload).toHaveBeenCalledTimes(2);
    expect(ok.data.frame.id).toBe("ketupat-lebaran");
    expect(ok.data.frame.thumbnailUrl).toContain("frames/ketupat-lebaran/thumbnail-");
  });
});
