import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRow, PhotoRow, RoomRow, SessionRow, ShareRow, TransactionRow } from "../db/schema";

const sessionStore = new Map<string, SessionRow>();
const frameStore = new Map<string, FrameRow>();
const txStore = new Map<string, TransactionRow>();
const photoStore = new Map<string, PhotoRow>();
const roomStore = new Map<string, RoomRow>();
const shareStore = new Map<string, ShareRow>();

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  return {
    ...actual,
    getDb: () => ({}) as import("../db").Database,
  };
});

vi.mock("../db/repositories/sessions", () => ({
  createSession: vi.fn(async (data: Record<string, unknown>) => {
    const id = randomUUID();
    const row: SessionRow = {
      id,
      transactionId: (data.transactionId as string | null) ?? null,
      tier: data.tier as SessionRow["tier"],
      mode: data.mode as SessionRow["mode"],
      booth: data.booth as SessionRow["booth"],
      frameId: (data.frameId as string | null) ?? null,
      frameColor: (data.frameColor as string | null) ?? null,
      filter: (data.filter as string) ?? "warm",
      filterIntensity: (data.filterIntensity as number) ?? 100,
      layout: (data.layout as string) ?? "1x4",
      caption: (data.caption as string) ?? "",
      countdown: (data.countdown as number) ?? 3,
      shutterSound: (data.shutterSound as boolean) ?? true,
      retakes: (data.retakes as number[]) ?? [],
      email: data.email as string,
      privacyConsentAt: data.privacyConsentAt as Date,
      sessionTokenHash: data.sessionTokenHash as string,
      emailStatus: null,
      emailSentAt: null,
      emailAttempts: 0,
      status: (data.status as SessionRow["status"]) ?? "draft",
      createdAt: new Date(),
    };
    sessionStore.set(id, row);
    return row;
  }),
  getSessionById: vi.fn(async (id: string) => sessionStore.get(id) ?? null),
  updateSessionById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = sessionStore.get(id);
    if (!existing) return null;
    const updated: SessionRow = { ...existing, ...patch } as SessionRow;
    sessionStore.set(id, updated);
    return updated;
  }),
}));

vi.mock("../db/repositories/frames", () => ({
  getFrameById: vi.fn(async (id: string) => frameStore.get(id) ?? null),
}));

vi.mock("../db/repositories/transactions", () => ({
  getTransactionsBySessionId: vi.fn(async (sessionId: string) =>
    Array.from(txStore.values()).filter((t) => t.sessionId === sessionId),
  ),
}));

vi.mock("../db/repositories/photos", () => ({
  getPhotoById: vi.fn(async (id: string) => photoStore.get(id) ?? null),
  listPhotosBySessionId: vi.fn(async (sessionId: string) =>
    Array.from(photoStore.values()).filter((p) => p.sessionId === sessionId),
  ),
}));

vi.mock("../db/repositories/rooms", () => ({
  getRoomByHostSessionId: vi.fn(
    async (hostSessionId: string) =>
      Array.from(roomStore.values()).find((r) => r.hostSessionId === hostSessionId) ?? null,
  ),
}));

vi.mock("../db/repositories/shares", () => ({
  createShare: vi.fn(async (data: Record<string, unknown>) => {
    const id = randomUUID();
    const row: ShareRow = {
      id,
      slug: data.slug as string,
      photoId: data.photoId as string,
      tokenHash: (data.tokenHash as string | null) ?? null,
      expiresAt: (data.expiresAt as Date | null) ?? null,
      revokedAt: (data.revokedAt as Date | null) ?? null,
      onWall: Boolean(data.onWall),
      wallStatus: (data.wallStatus as ShareRow["wallStatus"]) ?? "pending",
      displayName: (data.displayName as string | null) ?? null,
      hostConsent: Boolean(data.hostConsent),
      guestConsent: Boolean(data.guestConsent),
      approvedAt: (data.approvedAt as Date | null) ?? null,
      createdAt: new Date(),
    };
    shareStore.set(id, row);
    return row;
  }),
  getShareBySlug: vi.fn(
    async (slug: string) => Array.from(shareStore.values()).find((s) => s.slug === slug) ?? null,
  ),
  getShareByPhotoId: vi.fn(
    async (photoId: string) =>
      Array.from(shareStore.values()).find((s) => s.photoId === photoId) ?? null,
  ),
  updateShareById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = shareStore.get(id);
    if (!existing) return null;
    const updated: ShareRow = { ...existing, ...patch } as ShareRow;
    shareStore.set(id, updated);
    return updated;
  }),
  listApprovedWallRecords: vi.fn(async (limit = 12, now = new Date()) => {
    const results: { share: ShareRow; photo: PhotoRow; session: SessionRow }[] = [];
    for (const share of shareStore.values()) {
      if (!share.onWall || share.wallStatus !== "approved" || share.revokedAt !== null) continue;
      if (share.expiresAt && share.expiresAt <= now) continue;
      const photo = photoStore.get(share.photoId);
      if (!photo || !photo.uploadedAt || photo.expiresAt <= now) continue;
      const session = sessionStore.get(photo.sessionId);
      if (!session) continue;
      if (session.mode === "together" && (!share.hostConsent || !share.guestConsent)) continue;
      results.push({ share, photo, session });
    }
    return results.slice(0, limit);
  }),
}));

import { GET as getPublicShareRoute } from "@/app/api/shares/[slug]/route";
import { GET as getWallRoute } from "@/app/api/wall/route";
import { generateSessionToken, hashSessionToken } from "../auth/session-token";
import { getShareBySlug } from "../db/repositories/shares";
import { createBoothSession } from "../sessions/service";
import {
  createSessionShare,
  getPublicShareBySlug,
  listPublicWallItems,
  revokeSessionShare,
  updateSessionWallConsent,
} from "./service";

const mockSignedDownload = vi.fn(async ({ path }: { path: string }) => ({
  signedUrl: `https://supabase.test/storage/sign/${path}?token=signed`,
  expiresAt: new Date(Date.now() + 120 * 1000).toISOString(),
}));

async function createSessionWithStrip(mode: "single" | "together" = "single", caption = "dua kota") {
  const frameId = "11111111-1111-4111-8111-111111111111";
  if (mode === "together" && !frameStore.has(frameId)) {
    frameStore.set(frameId, {
      id: frameId,
      slug: "retro-film",
      name: "Retro Film",
      category: "classic",
      tag: "best-seller",
      tier: "premium",
      booth: "premium",
      layout: "1x4",
      slots: [
        { x: 48, y: 96, w: 504, h: 336 },
        { x: 48, y: 456, w: 504, h: 336 },
        { x: 48, y: 816, w: 504, h: 336 },
        { x: 48, y: 1176, w: 504, h: 336 },
      ],
      captionStyle: null,
      description: null,
      overlayPath: "frames/retro-film/overlay.png",
      thumbnailPath: "frames/retro-film/thumb.png",
      published: true,
      createdAt: new Date(),
    });
  }

  const res = await createBoothSession(
    {
      booth: mode === "together" ? "together" : "free",
      tier: mode === "together" ? "premium" : "free",
      mode,
      settings: {
        ...(mode === "together" ? { frameId } : { frameColor: "curtain-red" }),
        filter: "warm",
        filterIntensity: 100,
        layout: "1x4",
        caption,
        countdown: 3,
        shutterSound: true,
      },
      email: "host@example.com",
      privacyConsent: true,
    },
    "203.0.113.80",
  );
  if (!res.ok) throw new Error("Failed to create session");

  if (mode === "together") {
    const txId = randomUUID();
    txStore.set(txId, {
      id: txId,
      orderId: `PB-${txId.slice(0, 8)}`,
      sessionId: res.data.session.id,
      amount: 15000,
      status: "paid",
      qrisUrl: null,
      qrisString: "MOCK",
      qrisExpiredAt: new Date(Date.now() + 60_000),
      paidAt: new Date(),
      rawWebhook: null,
      createdAt: new Date(),
    });
    sessionStore.set(res.data.session.id, {
      ...sessionStore.get(res.data.session.id)!,
      status: "active",
      transactionId: txId,
    });
  }

  const photoId = randomUUID();
  const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  photoStore.set(photoId, {
    id: photoId,
    sessionId: res.data.session.id,
    kind: "strip_png",
    storagePath: `sessions/${res.data.session.id}/strip_png-abc.png`,
    mimeType: "image/png",
    sizeBytes: 2048,
    uploadedAt: new Date(),
    emailedAt: null,
    expiresAt: future,
    createdAt: new Date(),
  });

  let guestToken: string | null = null;
  if (mode === "together") {
    guestToken = generateSessionToken();
    const roomId = randomUUID();
    roomStore.set(roomId, {
      id: roomId,
      code: `RM${roomId.slice(0, 4).toUpperCase()}`,
      hostSessionId: res.data.session.id,
      guestName: "Budi",
      guestTokenHash: hashSessionToken(guestToken),
      hostMessage: null,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      status: "active",
      createdAt: new Date(),
    });
  }

  return { ...res.data, photoId, guestToken };
}

describe("Share Link Security & Lifecycle", () => {
  beforeEach(() => {
    sessionStore.clear();
    photoStore.clear();
    roomStore.clear();
    shareStore.clear();
    mockSignedDownload.mockClear();
  });

  it("creates share link with hashed token, validates valid token, and rejects invalid/missing tokens", async () => {
    const { session, sessionToken } = await createSessionWithStrip("single");

    const created = await createSessionShare(session.id, sessionToken);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const storedShare = Array.from(shareStore.values()).find((s) => s.slug === created.data.slug);
    expect(storedShare?.tokenHash).toBeTruthy();
    expect(storedShare?.tokenHash).not.toBe(created.data.shareToken);

    const missingToken = await getPublicShareBySlug(created.data.slug, null, {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(missingToken.ok).toBe(false);
    if (!missingToken.ok) expect(missingToken.status).toBe(401);

    const invalidToken = await getPublicShareBySlug(created.data.slug, "wrong-token", {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(invalidToken.ok).toBe(false);
    if (!invalidToken.ok) expect(invalidToken.status).toBe(403);

    const valid = await getPublicShareBySlug(created.data.slug, created.data.shareToken, {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.imageUrl).toContain(session.id);
      expect(valid.data.caption).toBe("dua kota");
      expect("sessionId" in valid.data).toBe(false);
    }
  });

  it("rejects expired and revoked share tokens and blocks cross-session IDOR", async () => {
    const owner = await createSessionWithStrip("single");
    const other = await createSessionWithStrip("single");

    // Cross-session share creation / revocation blocked
    const idorCreate = await createSessionShare(owner.session.id, other.sessionToken);
    expect(idorCreate.ok).toBe(false);
    if (!idorCreate.ok) expect(idorCreate.status).toBe(403);

    const created = await createSessionShare(owner.session.id, owner.sessionToken);
    if (!created.ok) throw new Error("share creation failed");

    // Expired share rejected
    const futureNow = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
    const expired = await getPublicShareBySlug(created.data.slug, created.data.shareToken, {
      now: futureNow,
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.status).toBe(410);

    // Revoked share rejected
    const idorRevoke = await revokeSessionShare(owner.session.id, other.sessionToken);
    expect(idorRevoke.ok).toBe(false);
    if (!idorRevoke.ok) expect(idorRevoke.status).toBe(403);

    const revoked = await revokeSessionShare(owner.session.id, owner.sessionToken);
    expect(revoked.ok).toBe(true);

    const afterRevoke = await getPublicShareBySlug(created.data.slug, created.data.shareToken, {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(afterRevoke.ok).toBe(false);
    if (!afterRevoke.ok) expect(afterRevoke.code).toBe("SHARE_REVOKED");
  });
});

describe("Memory Wall Dual-Consent & Moderation", () => {
  beforeEach(() => {
    sessionStore.clear();
    photoStore.clear();
    roomStore.clear();
    shareStore.clear();
    mockSignedDownload.mockClear();
  });

  it("requires both host and guest consent for Together mode and hides on consent revocation", async () => {
    const together = await createSessionWithStrip("together", "ldr night");
    const otherRoom = await createSessionWithStrip("together", "other room");

    const created = await createSessionShare(together.session.id, together.sessionToken);
    if (!created.ok) throw new Error("share creation failed");

    // Default: neither consented
    const shareRow = Array.from(shareStore.values())[0];
    expect(shareRow.onWall).toBe(false);

    // Simulate admin approval before dual consent — must STILL not appear on Wall
    shareStore.set(shareRow.id, { ...shareRow, wallStatus: "approved", approvedAt: new Date() });

    // Only host consents -> onWall stays false, wall remains empty
    const hostOnly = await updateSessionWallConsent(
      together.session.id,
      together.sessionToken,
      { onWall: true, displayName: "dio + ayu" },
    );
    expect(hostOnly.ok).toBe(true);
    if (hostOnly.ok) {
      expect(hostOnly.data.hostConsent).toBe(true);
      expect(hostOnly.data.guestConsent).toBe(false);
      expect(hostOnly.data.onWall).toBe(false);
    }

    const wallBeforeGuest = await listPublicWallItems(12, {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(wallBeforeGuest.ok).toBe(true);
    if (wallBeforeGuest.ok) expect(wallBeforeGuest.data.items).toHaveLength(0);

    // Guest from another room cannot consent to this session
    const wrongGuest = await updateSessionWallConsent(
      together.session.id,
      otherRoom.guestToken!,
      { onWall: true },
    );
    expect(wrongGuest.ok).toBe(false);
    if (!wrongGuest.ok) expect(wrongGuest.status).toBe(403);

    // Valid guest consents -> both consented -> appears on Wall
    const bothConsented = await updateSessionWallConsent(
      together.session.id,
      together.guestToken!,
      { onWall: true },
    );
    expect(bothConsented.ok).toBe(true);
    if (bothConsented.ok) {
      expect(bothConsented.data.onWall).toBe(true);
      expect(bothConsented.data.hostConsent).toBe(true);
      expect(bothConsented.data.guestConsent).toBe(true);
    }

    const wallAfterBoth = await listPublicWallItems(12, {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(wallAfterBoth.ok).toBe(true);
    if (wallAfterBoth.ok) {
      expect(wallAfterBoth.data.items).toHaveLength(1);
      expect(wallAfterBoth.data.items[0].handle).toBe("dio + ayu");
    }

    // Guest revokes consent -> immediately removed from Wall
    const guestRevoked = await updateSessionWallConsent(
      together.session.id,
      together.guestToken!,
      { onWall: false },
    );
    expect(guestRevoked.ok).toBe(true);
    if (guestRevoked.ok) expect(guestRevoked.data.onWall).toBe(false);

    const wallAfterRevoke = await listPublicWallItems(12, {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(wallAfterRevoke.ok).toBe(true);
    if (wallAfterRevoke.ok) expect(wallAfterRevoke.data.items).toHaveLength(0);
  });
});

describe("Failure Handling (DB, Storage, Missing Session)", () => {
  beforeEach(() => {
    sessionStore.clear();
    photoStore.clear();
    roomStore.clear();
    shareStore.clear();
  });

  it("handles missing session, storage failure, and DB errors safely", async () => {
    const missingSession = await createSessionShare(randomUUID(), "some-token");
    expect(missingSession.ok).toBe(false);
    if (!missingSession.ok) expect(missingSession.status).toBe(404);

    // Storage signing failure on GET /api/shares/[slug]
    const owner = await createSessionWithStrip("single");
    const created = await createSessionShare(owner.session.id, owner.sessionToken);
    if (!created.ok) throw new Error("share creation failed");

    const storageFail = await getPublicShareBySlug(created.data.slug, created.data.shareToken, {
      createSignedDownloadUrl: async () => {
        throw new Error("Supabase Storage 500");
      },
    });
    expect(storageFail.ok).toBe(false);
    if (!storageFail.ok) {
      expect(storageFail.status).toBe(503);
      expect(storageFail.code).toBe("STORAGE_UNAVAILABLE");
    }

    // DB failure through Route Handler returns 500 without leaking secrets
    vi.mocked(getShareBySlug).mockRejectedValueOnce(new Error("DB connection lost"));
    const dbErrorRes = await getPublicShareRoute(
      new NextRequest(`http://localhost:3000/api/shares/${created.data.slug}?t=${created.data.shareToken}`),
      { params: Promise.resolve({ slug: created.data.slug }) } as RouteContext<"/api/shares/[slug]">,
    );
    expect(dbErrorRes.status).toBe(500);

    // Invalid limit on GET /api/wall returns 400
    const badLimit = await getWallRoute(
      new NextRequest("http://localhost:3000/api/wall?limit=999"),
    );
    expect(badLimit.status).toBe(400);
  });
});
