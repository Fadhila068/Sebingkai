import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  FrameRow,
  PhotoRow,
  RoomRow,
  SessionRow,
  ShareRow,
  TransactionRow,
} from "../db/schema";

const sessionStore = new Map<string, SessionRow>();
const frameStore = new Map<string, FrameRow>();
const txStore = new Map<string, TransactionRow>();
const roomStore = new Map<string, RoomRow>();
const photoStore = new Map<string, PhotoRow>();
const shareStore = new Map<string, ShareRow>();

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  return {
    ...actual,
    getDb: () => ({}) as import("../db").Database,
  };
});

vi.mock("../db/repositories/frames", () => ({
  getFrameById: vi.fn(async (id: string) => frameStore.get(id) ?? null),
  getFrameByPublicId: vi.fn(
    async (id: string) =>
      frameStore.get(id) ?? Array.from(frameStore.values()).find((f) => f.slug === id) ?? null,
  ),
}));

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
      glow: (data.glow as number | null) ?? null,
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
    const updated = { ...existing, ...patch } as SessionRow;
    sessionStore.set(id, updated);
    return updated;
  }),
}));

vi.mock("../db/repositories/transactions", () => ({
  createTransaction: vi.fn(async (data: Record<string, unknown>) => {
    const id = randomUUID();
    const row: TransactionRow = {
      id,
      orderId: data.orderId as string,
      sessionId: (data.sessionId as string | null) ?? null,
      amount: data.amount as number,
      status: (data.status as TransactionRow["status"]) ?? "pending",
      qrisUrl: (data.qrisUrl as string | null) ?? null,
      qrisString: (data.qrisString as string | null) ?? null,
      qrisExpiredAt: (data.qrisExpiredAt as Date | null) ?? null,
      paidAt: (data.paidAt as Date | null) ?? null,
      rawWebhook: (data.rawWebhook as Record<string, unknown> | null) ?? null,
      createdAt: new Date(),
    };
    txStore.set(row.orderId, row);
    return row;
  }),
  getTransactionByOrderId: vi.fn(async (orderId: string) => txStore.get(orderId) ?? null),
  getTransactionsBySessionId: vi.fn(async (sessionId: string) =>
    Array.from(txStore.values()).filter((t) => t.sessionId === sessionId),
  ),
  updateTransactionByOrderId: vi.fn(async (orderId: string, patch: Record<string, unknown>) => {
    const existing = txStore.get(orderId);
    if (!existing) return null;
    const updated = { ...existing, ...patch } as TransactionRow;
    txStore.set(orderId, updated);
    return updated;
  }),
}));

vi.mock("../db/repositories/rooms", () => ({
  createRoom: vi.fn(async (data: Record<string, unknown>) => {
    const id = randomUUID();
    const row: RoomRow = {
      id,
      code: data.code as string,
      hostSessionId: data.hostSessionId as string,
      guestName: (data.guestName as string | null) ?? null,
      guestTokenHash: (data.guestTokenHash as string | null) ?? null,
      hostName: (data.hostName as string | null) ?? null,
      partnerName: (data.partnerName as string | null) ?? null,
      hostMessage: (data.hostMessage as string | null) ?? null,
      messageAt: (data.messageAt as Date | null) ?? null,
      expiresAt: data.expiresAt as Date,
      status: (data.status as RoomRow["status"]) ?? "waiting",
      createdAt: new Date(),
    };
    roomStore.set(row.code, row);
    return row;
  }),
  getRoomByCode: vi.fn(async (code: string) => roomStore.get(code) ?? null),
  getRoomByHostSessionId: vi.fn(
    async (hostSessionId: string) =>
      Array.from(roomStore.values()).find((r) => r.hostSessionId === hostSessionId) ?? null,
  ),
  updateRoomById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = Array.from(roomStore.values()).find((r) => r.id === id);
    if (!existing) return null;
    const updated = { ...existing, ...patch } as RoomRow;
    roomStore.set(updated.code, updated);
    return updated;
  }),
  claimGuestSlotInRoom: vi.fn(
    async (roomId: string, guestName: string, guestTokenHash: string, now = new Date()) => {
      // Synchronous atomic check-and-set to mirror PostgreSQL conditional UPDATE
      const existing = Array.from(roomStore.values()).find((r) => r.id === roomId);
      if (
        !existing ||
        existing.guestTokenHash !== null ||
        (existing.status !== "waiting" && existing.status !== "ready") ||
        existing.expiresAt <= now
      ) {
        return null;
      }
      const updated: RoomRow = {
        ...existing,
        guestName,
        guestTokenHash,
        status: "active",
      };
      roomStore.set(updated.code, updated);
      return updated;
    },
  ),
}));

vi.mock("../db/repositories/photos", () => ({
  getPhotoById: vi.fn(async (id: string) => photoStore.get(id) ?? null),
  listPhotosBySessionId: vi.fn(async (sessionId: string) =>
    Array.from(photoStore.values()).filter((p) => p.sessionId === sessionId),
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
  getShareByPhotoId: vi.fn(
    async (photoId: string) =>
      Array.from(shareStore.values()).find((s) => s.photoId === photoId) ?? null,
  ),
  updateShareById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = shareStore.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch } as ShareRow;
    shareStore.set(id, updated);
    return updated;
  }),
  getShareBySessionId: vi.fn(async (sessionId: string) => {
    for (const share of shareStore.values()) {
      if (photoStore.get(share.photoId)?.sessionId === sessionId) return share;
    }
    return null;
  }),
  moveShareToPhoto: vi.fn(async (id: string, photoId: string, patch: Record<string, unknown>) => {
    const existing = shareStore.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch, photoId } as ShareRow;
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

import { resetRateLimits } from "../http/rate-limit";
import { computeMidtransSignature } from "../payments/midtrans";
import { createOrderForSession, processMidtransWebhook } from "../payments/service";
import { createBoothSession, patchAuthorizedSession } from "../sessions/service";
import {
  createSessionShare,
  listPublicWallItems,
  updateSessionWallConsent,
} from "../shares/service";
import {
  createTogetherRoom,
  getPublicRoomInfo,
  getRoomTurnCredentials,
  joinTogetherRoom,
  updateRoomState,
} from "./service";

const TEST_SERVER_KEY = "SB-Mid-server-TEST-KEY-DO-NOT-USE";
const PREMIUM_FRAME_ID = "11111111-1111-4111-8111-111111111111";

function seedFrame() {
  frameStore.set(PREMIUM_FRAME_ID, {
    id: PREMIUM_FRAME_ID,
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
    updatedAt: new Date(),
  });
}

async function createUnpaidTogetherSession() {
  const res = await createBoothSession(
    {
      booth: "together",
      tier: "premium",
      mode: "together",
      settings: {
        frameId: PREMIUM_FRAME_ID,
        filter: "film",
        filterIntensity: 100,
        layout: "1x4",
        caption: "dua kota",
        countdown: 3,
        shutterSound: true,
      },
      email: "host@example.com",
      privacyConsent: true,
    },
    "203.0.113.10",
  );
  if (!res.ok) throw new Error(`Session creation failed: ${res.code}`);
  return res.data;
}

async function createPaidTogetherSession() {
  const { session, sessionToken } = await createUnpaidTogetherSession();
  const orderRes = await createOrderForSession(session.id, sessionToken, {
    chargeQris: async ({ orderId }) => ({
      qrisString: `000201MOCK-${orderId}`,
      qrisUrl: null,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      merchantName: "photo/booth",
      nmid: "ID102000",
    }),
  });
  if (!orderRes.ok) throw new Error("Order creation failed");

  const sig = computeMidtransSignature({
    orderId: orderRes.data.order.orderId,
    statusCode: "200",
    grossAmount: "15000.00",
    serverKey: TEST_SERVER_KEY,
  });
  const webhookRes = await processMidtransWebhook(
    {
      order_id: orderRes.data.order.orderId,
      status_code: "200",
      gross_amount: "15000.00",
      signature_key: sig,
      transaction_status: "settlement",
    },
    { serverKey: TEST_SERVER_KEY },
  );
  if (!webhookRes.ok) throw new Error("Webhook payment failed");
  return { session, sessionToken };
}

describe("Phase 8 — Together Room Management, Payment Gate & Security", () => {
  beforeEach(() => {
    sessionStore.clear();
    frameStore.clear();
    txStore.clear();
    roomStore.clear();
    photoStore.clear();
    shareStore.clear();
    resetRateLimits();
    seedFrame();
  });

  it("allows Free Together rooms but requires a verified payment for Premium ones", async () => {
    const freeTogether = await createBoothSession(
      {
        booth: "together",
        tier: "free",
        mode: "together",
        settings: {
          frameColor: "curtain-red",
          filter: "warm",
          filterIntensity: 100,
          layout: "1x4",
          countdown: 3,
          shutterSound: true,
        },
        email: "free@example.com",
        privacyConsent: true,
      },
      "203.0.113.1",
    );
    // Together can be Free (booth flow "NEXT: FREE OR PREMIUM").
    expect(freeTogether.ok).toBe(true);
    if (!freeTogether.ok) return;
    const freeRoom = await createTogetherRoom(freeTogether.data.session.id, freeTogether.data.sessionToken, {
      hostName: "Dio",
    });
    expect(freeRoom.ok).toBe(true);

    const unpaid = await createUnpaidTogetherSession();
    const blockedRoom = await createTogetherRoom(unpaid.session.id, unpaid.sessionToken, { hostName: "Dio" });
    expect(blockedRoom.ok).toBe(false);
    if (!blockedRoom.ok) {
      expect(blockedRoom.status).toBe(402);
      expect(blockedRoom.code).toBe("PAYMENT_REQUIRED");
    }

    const missingName = await createTogetherRoom(freeTogether.data.session.id, freeTogether.data.sessionToken, {});
    expect(missingName.ok).toBe(false);
    if (!missingName.ok) expect(missingName.code).toBe("VALIDATION_ERROR");
  });

  it("allows paid host to create room, guest to join for free, and rejects 3rd participant", async () => {
    const { session, sessionToken } = await createPaidTogetherSession();
    const created = await createTogetherRoom(session.id, sessionToken, {
      hostName: "Dio",
      partnerName: "Ayu",
      message: "Ready to shoot!",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // 4 characters, no look-alikes 0/O/1/I/L (Q25); the link is the /t/{code} page.
    expect(created.data.code).toMatch(/^[2-9A-HJKMNP-Z]{4}$/);
    expect(created.data.joinUrl).toMatch(new RegExp(`/t/${created.data.code}$`));

    // Idempotent: the same open room comes back with the new message.
    const again = await createTogetherRoom(session.id, sessionToken, { hostName: "Dio", partnerName: "Ayu", message: "On my way" });
    expect(again.ok && again.data.code).toBe(created.data.code);

    const infoBefore = await getPublicRoomInfo(created.data.code.toLowerCase());
    expect(infoBefore.ok).toBe(true);
    if (infoBefore.ok) {
      expect(infoBefore.data.room).toMatchObject({
        hostName: "Dio",
        partnerName: "Ayu",
        message: "On my way",
        status: "open",
        seatsLeft: 1,
        tier: "premium",
        frameName: "Retro Film",
      });
      expect(infoBefore.data.room.settings.frameId).toBe("retro-film");
    }

    // Guest joins for free (no email, no payment)
    const guestJoin = await joinTogetherRoom(
      created.data.code,
      { guestName: "Ayu" },
      "203.0.113.20",
    );
    expect(guestJoin.ok).toBe(true);
    if (!guestJoin.ok) return;
    expect(guestJoin.data.guestToken.length).toBeGreaterThan(20);
    expect(guestJoin.data.room.seatsLeft).toBe(0);
    expect(guestJoin.data.room.status).toBe("full");
    expect(guestJoin.data.room.guestName).toBe("Ayu");

    // 3rd participant (or duplicate join) is rejected
    const thirdJoin = await joinTogetherRoom(
      created.data.code,
      { guestName: "Intruder" },
      "203.0.113.21",
    );
    expect(thirdJoin.ok).toBe(false);
    if (!thirdJoin.ok) {
      expect(thirdJoin.status).toBe(409);
      expect(thirdJoin.code).toBe("ROOM_FULL");
    }
  });

  it("prevents concurrent joins from exceeding 2 participants", async () => {
    const { session, sessionToken } = await createPaidTogetherSession();
    const created = await createTogetherRoom(session.id, sessionToken, { hostName: "Dio" });
    if (!created.ok) throw new Error("room creation failed");

    const results = await Promise.all([
      joinTogetherRoom(created.data.code, { guestName: "Guest1" }, "203.0.113.31"),
      joinTogetherRoom(created.data.code, { guestName: "Guest2" }, "203.0.113.32"),
      joinTogetherRoom(created.data.code, { guestName: "Guest3" }, "203.0.113.33"),
      joinTogetherRoom(created.data.code, { guestName: "Guest4" }, "203.0.113.34"),
      joinTogetherRoom(created.data.code, { guestName: "Guest5" }, "203.0.113.35"),
    ]);

    const successes = results.filter((r) => r.ok);
    const failures = results.filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(4);
    for (const fail of failures) {
      if (!fail.ok) expect(fail.code).toBe("ROOM_FULL");
    }
  });

  it("allows only host to trigger retake and blocks guest retake", async () => {
    const { session, sessionToken } = await createPaidTogetherSession();
    const created = await createTogetherRoom(session.id, sessionToken, { hostName: "Dio" });
    if (!created.ok) throw new Error("room creation failed");

    const joined = await joinTogetherRoom(
      created.data.code,
      { guestName: "Ayu" },
      "203.0.113.40",
    );
    if (!joined.ok) throw new Error("join failed");

    // Guest cannot call retake on host session
    const guestRetake = await patchAuthorizedSession(session.id, joined.data.guestToken, {
      retakePose: 0,
    });
    expect(guestRetake.ok).toBe(false);
    if (!guestRetake.ok) expect(guestRetake.status).toBe(403);

    // Guest cannot mark room completed
    const guestComplete = await updateRoomState(created.data.code, joined.data.guestToken, {
      action: "complete",
    });
    expect(guestComplete.ok).toBe(false);
    if (!guestComplete.ok) expect(guestComplete.status).toBe(403);

    // Host can retake
    const hostRetake = await patchAuthorizedSession(session.id, sessionToken, {
      retakePose: 0,
    });
    expect(hostRetake.ok).toBe(true);
    expect(sessionStore.get(session.id)?.retakes).toEqual([1]);
  });

  it("rejects expired rooms and prevents reuse", async () => {
    const { session, sessionToken } = await createPaidTogetherSession();
    const created = await createTogetherRoom(session.id, sessionToken, { hostName: "Dio" });
    if (!created.ok) throw new Error("room creation failed");

    const after31Minutes = new Date(Date.now() + 31 * 60 * 1000);
    const expiredJoin = await joinTogetherRoom(
      created.data.code,
      { guestName: "LateGuest" },
      "203.0.113.50",
      { now: after31Minutes },
    );
    expect(expiredJoin.ok).toBe(false);
    if (!expiredJoin.ok) {
      expect(expiredJoin.status).toBe(410);
      expect(expiredJoin.code).toBe("ROOM_EXPIRED");
    }

    // An expired room is never reused: asking again opens a fresh room (Q25).
    const reuseRoom = await createTogetherRoom(session.id, sessionToken, { hostName: "Dio" }, {
      now: after31Minutes,
    });
    expect(reuseRoom.ok).toBe(true);
    if (reuseRoom.ok) expect(reuseRoom.data.code).not.toBe(created.data.code);
  });

  it("blocks cross-room access and enforces dual-consent Memory Wall", async () => {
    const roomA = await createPaidTogetherSession();
    const roomB = await createPaidTogetherSession();

    const createdA = await createTogetherRoom(roomA.session.id, roomA.sessionToken, { hostName: "Dio" });
    const createdB = await createTogetherRoom(roomB.session.id, roomB.sessionToken, { hostName: "Dio" });
    if (!createdA.ok || !createdB.ok) throw new Error("room creation failed");

    const guestA = await joinTogetherRoom(createdA.data.code, { guestName: "GuestA" }, "203.0.113.60");
    const guestB = await joinTogetherRoom(createdB.data.code, { guestName: "GuestB" }, "203.0.113.61");
    if (!guestA.ok || !guestB.ok) throw new Error("join failed");

    // Cross-room TURN access denied
    const crossTurn = await getRoomTurnCredentials(createdA.data.code, guestB.data.guestToken, {
      fetchTurnIceServers: async () => [{ urls: "turn:cf.example:3478" }],
    });
    expect(crossTurn.ok).toBe(false);
    if (!crossTurn.ok) expect(crossTurn.status).toBe(403);

    // Valid participant gets TURN credentials
    const validTurn = await getRoomTurnCredentials(createdA.data.code, guestA.data.guestToken, {
      fetchTurnIceServers: async () => [{ urls: "turn:cf.example:3478" }],
    });
    expect(validTurn.ok).toBe(true);

    // Memory Wall dual consent
    const photoId = randomUUID();
    photoStore.set(photoId, {
      id: photoId,
      sessionId: roomA.session.id,
      kind: "strip_png",
      storagePath: `sessions/${roomA.session.id}/strip.png`,
      mimeType: "image/png",
      sizeBytes: 1024,
      uploadedAt: new Date(),
      emailedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: new Date(),
    });

    const share = await createSessionShare(roomA.session.id, roomA.sessionToken);
    if (!share.ok) throw new Error("share creation failed");
    const shareRow = Array.from(shareStore.values())[0];
    shareStore.set(shareRow.id, { ...shareRow, wallStatus: "approved", approvedAt: new Date() });

    await updateSessionWallConsent(roomA.session.id, roomA.sessionToken, { onWall: true });
    const hostOnlyWall = await listPublicWallItems(12, {
      createSignedDownloadUrl: async ({ path }) => ({
        signedUrl: `https://supabase.test/${path}`,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    });
    if (hostOnlyWall.ok) expect(hostOnlyWall.data.items).toHaveLength(0);

    const both = await updateSessionWallConsent(roomA.session.id, guestA.data.guestToken, { onWall: true });
    // Going on the wall sends the strip to review first (Q12); the admin approves it.
    expect(both.ok && both.data.wallStatus).toBe("pending");
    const reviewed = Array.from(shareStore.values())[0];
    shareStore.set(reviewed.id, { ...reviewed, wallStatus: "approved", approvedAt: new Date() });
    const bothWall = await listPublicWallItems(12, {
      createSignedDownloadUrl: async ({ path }) => ({
        signedUrl: `https://supabase.test/${path}`,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    });
    if (bothWall.ok) expect(bothWall.data.items).toHaveLength(1);

    // Host revokes consent -> hidden immediately
    await updateSessionWallConsent(roomA.session.id, roomA.sessionToken, { onWall: false });
    const revokedWall = await listPublicWallItems(12, {
      createSignedDownloadUrl: async ({ path }) => ({
        signedUrl: `https://supabase.test/${path}`,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
    });
    if (revokedWall.ok) expect(revokedWall.data.items).toHaveLength(0);
  });
});
