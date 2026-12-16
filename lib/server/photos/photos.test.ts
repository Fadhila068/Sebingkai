import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRow, PhotoRow, SessionRow, TransactionRow } from "../db/schema";

const sessionStore = new Map<string, SessionRow>();
const frameStore = new Map<string, FrameRow>();
const txStore = new Map<string, TransactionRow>();
const photoStore = new Map<string, PhotoRow>();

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
    const updated: SessionRow = { ...existing, ...patch } as SessionRow;
    sessionStore.set(id, updated);
    return updated;
  }),
}));

vi.mock("../shares/sync", () => ({
  syncShareAfterStripUpload: vi.fn(async () => undefined),
}));

vi.mock("../db/repositories/frames", () => ({
  getFrameById: vi.fn(async (id: string) => frameStore.get(id) ?? null),
  getFrameByPublicId: vi.fn(
    async (id: string) =>
      frameStore.get(id) ?? Array.from(frameStore.values()).find((f) => f.slug === id) ?? null,
  ),
}));

vi.mock("../db/repositories/transactions", () => ({
  getTransactionsBySessionId: vi.fn(async (sessionId: string) =>
    Array.from(txStore.values()).filter((t) => t.sessionId === sessionId),
  ),
}));

vi.mock("../db/repositories/photos", () => ({
  createPhoto: vi.fn(async (data: Record<string, unknown>) => {
    const id = randomUUID();
    const row: PhotoRow = {
      id,
      sessionId: data.sessionId as string,
      kind: data.kind as PhotoRow["kind"],
      storagePath: data.storagePath as string,
      mimeType: (data.mimeType as string | null) ?? null,
      sizeBytes: (data.sizeBytes as number | null) ?? null,
      uploadedAt: (data.uploadedAt as Date | null) ?? null,
      emailedAt: (data.emailedAt as Date | null) ?? null,
      expiresAt: data.expiresAt as Date,
      createdAt: new Date(),
    };
    photoStore.set(id, row);
    return row;
  }),
  getPhotoById: vi.fn(async (id: string) => photoStore.get(id) ?? null),
  listPhotosBySessionId: vi.fn(async (sessionId: string) =>
    Array.from(photoStore.values()).filter((p) => p.sessionId === sessionId),
  ),
  updatePhotoById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = photoStore.get(id);
    if (!existing) return null;
    const updated: PhotoRow = { ...existing, ...patch } as PhotoRow;
    photoStore.set(id, updated);
    return updated;
  }),
  listExpiredPhotos: vi.fn(async (cutoff: Date) =>
    Array.from(photoStore.values()).filter((p) => p.expiresAt <= cutoff),
  ),
  deletePhotoById: vi.fn(async (id: string) => photoStore.delete(id)),
}));

import { GET as cronCleanupRoute } from "@/app/api/cron/cleanup/route";
import { runCleanupJob } from "../cleanup/service";
import { getSessionEmailStatus, sendSessionStripEmail } from "../email/service";
import { createBoothSession } from "../sessions/service";
import {
  completePhotoUpload,
  getAuthorizedPhotoDownload,
  requestPhotoUploadUrl,
} from "./service";

const PREMIUM_FRAME_ID = "11111111-1111-4111-8111-111111111111";

const mockSignedUpload = vi.fn(async ({ path }: { path: string }) => ({
  signedUrl: `https://supabase.test/upload/${path}`,
  token: "upload-token",
  path,
}));

const mockSignedDownload = vi.fn(async ({ path }: { path: string }) => ({
  signedUrl: `https://supabase.test/download/${path}?token=dl`,
  expiresAt: new Date(Date.now() + 120 * 1000).toISOString(),
}));

async function createFreeSession(email = "free@example.com") {
  const res = await createBoothSession(
    {
      booth: "free",
      tier: "free",
      mode: "single",
      settings: {
        frameColor: "curtain-red",
        filter: "warm",
        filterIntensity: 100,
        layout: "1x4",
        caption: "dua kota",
        countdown: 3,
        shutterSound: true,
      },
      email,
      privacyConsent: true,
    },
    "203.0.113.70",
  );
  if (!res.ok) throw new Error("Failed to create free session");
  return res.data;
}

function seedPremiumFrame() {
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

describe("Photos, Private Storage, and Cross-Session Security", () => {
  beforeEach(() => {
    sessionStore.clear();
    frameStore.clear();
    txStore.clear();
    photoStore.clear();
    mockSignedUpload.mockClear();
    mockSignedDownload.mockClear();
    seedPremiumFrame();
  });

  it("issues signed upload URL, completes upload, enforces duplicate limit, and serves signed download URL", async () => {
    const { session, sessionToken } = await createFreeSession();

    const uploadRes = await requestPhotoUploadUrl(
      session.id,
      sessionToken,
      { kind: "strip_png", contentType: "image/png", size: 512_000 },
      { createSignedUploadUrl: mockSignedUpload },
    );
    expect(uploadRes.ok).toBe(true);
    if (!uploadRes.ok) return;
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.data.uploadUrl).toContain(`sessions/${session.id}/strip_png-`);

    const completeRes = await completePhotoUpload(
      session.id,
      uploadRes.data.photoId,
      sessionToken,
    );
    expect(completeRes.ok).toBe(true);
    if (completeRes.ok) {
      expect(completeRes.data.photo.uploadedAt).not.toBeNull();
    }
    expect(sessionStore.get(session.id)?.status).toBe("completed");

    // Duplicate strip_png upload rejected
    const duplicate = await requestPhotoUploadUrl(
      session.id,
      sessionToken,
      { kind: "strip_png", contentType: "image/png", size: 512_000 },
      { createSignedUploadUrl: mockSignedUpload },
    );
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) expect(duplicate.status).toBe(409);

    // Signed download URL works for owner
    const dl = await getAuthorizedPhotoDownload(uploadRes.data.photoId, sessionToken, {
      createSignedDownloadUrl: mockSignedDownload,
    });
    expect(dl.ok).toBe(true);
    if (dl.ok) expect(dl.data.downloadUrl).toContain("supabase.test/download/");
  });

  it("validates MIME type and max file size", async () => {
    const { session, sessionToken } = await createFreeSession();

    const wrongMime = await requestPhotoUploadUrl(
      session.id,
      sessionToken,
      { kind: "strip_png", contentType: "image/jpeg", size: 1000 },
      { createSignedUploadUrl: mockSignedUpload },
    );
    expect(wrongMime.ok).toBe(false);
    if (!wrongMime.ok) expect(wrongMime.status).toBe(400);

    const tooLarge = await requestPhotoUploadUrl(
      session.id,
      sessionToken,
      { kind: "pdf", contentType: "application/pdf", size: 30 * 1024 * 1024 },
      { createSignedUploadUrl: mockSignedUpload },
    );
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.status).toBe(400);
  });

  it("blocks cross-session photo access (IDOR) and unpaid Premium uploads", async () => {
    const owner = await createFreeSession("owner@example.com");
    const attacker = await createFreeSession("attacker@example.com");

    const uploadRes = await requestPhotoUploadUrl(
      owner.session.id,
      owner.sessionToken,
      { kind: "strip_png", contentType: "image/png", size: 1024 },
      { createSignedUploadUrl: mockSignedUpload },
    );
    if (!uploadRes.ok) throw new Error("upload failed");
    await completePhotoUpload(owner.session.id, uploadRes.data.photoId, owner.sessionToken);

    const idorDownload = await getAuthorizedPhotoDownload(
      uploadRes.data.photoId,
      attacker.sessionToken,
      { createSignedDownloadUrl: mockSignedDownload },
    );
    expect(idorDownload.ok).toBe(false);
    if (!idorDownload.ok) expect(idorDownload.status).toBe(403);

    const idorComplete = await completePhotoUpload(
      attacker.session.id,
      uploadRes.data.photoId,
      attacker.sessionToken,
    );
    expect(idorComplete.ok).toBe(false);
    if (!idorComplete.ok) expect(idorComplete.status).toBe(403);

    // Unpaid Premium session cannot request photo upload URL
    const prem = await createBoothSession(
      {
        booth: "premium",
        tier: "premium",
        mode: "single",
        settings: {
          frameId: PREMIUM_FRAME_ID,
          filter: "film",
          filterIntensity: 100,
          layout: "1x4",
          countdown: 3,
          shutterSound: true,
        },
        email: "prem@example.com",
        privacyConsent: true,
      },
      "203.0.113.71",
    );
    if (!prem.ok) throw new Error("prem session failed");

    const blockedPrem = await requestPhotoUploadUrl(
      prem.data.session.id,
      prem.data.sessionToken,
      { kind: "strip_png", contentType: "image/png", size: 1024 },
      { createSignedUploadUrl: mockSignedUpload },
    );
    expect(blockedPrem.ok).toBe(false);
    if (!blockedPrem.ok) expect(blockedPrem.code).toBe("PAYMENT_REQUIRED");
  });
});

describe("Email Delivery & Retry", () => {
  beforeEach(() => {
    sessionStore.clear();
    photoStore.clear();
    txStore.clear();
  });

  it("retries transient Resend failures, records sent status, and deduplicates within cooldown", async () => {
    const { session, sessionToken } = await createFreeSession("nadia@example.com");
    const upload = await requestPhotoUploadUrl(
      session.id,
      sessionToken,
      { kind: "strip_png", contentType: "image/png", size: 2048 },
      { createSignedUploadUrl: mockSignedUpload },
    );
    if (!upload.ok) throw new Error("upload failed");
    await completePhotoUpload(session.id, upload.data.photoId, sessionToken);

    let attempts = 0;
    const flakySendEmail = vi.fn(async () => {
      attempts += 1;
      if (attempts < 3) throw new Error("Transient Resend 503");
      return { id: "email-id-123" };
    });

    const sent = await sendSessionStripEmail(session.id, sessionToken, {
      sendEmail: flakySendEmail,
      createSignedDownloadUrl: mockSignedDownload,
      retryDelayMs: 1,
    });

    expect(sent.ok).toBe(true);
    if (sent.ok) expect(sent.data.status).toBe("sent");
    expect(flakySendEmail).toHaveBeenCalledTimes(3);
    expect(sessionStore.get(session.id)?.emailAttempts).toBe(3);

    // Duplicate call within cooldown returns idempotent response without re-sending
    const duplicate = await sendSessionStripEmail(session.id, sessionToken, {
      sendEmail: flakySendEmail,
      createSignedDownloadUrl: mockSignedDownload,
      retryDelayMs: 1,
    });
    expect(duplicate.ok).toBe(true);
    if (duplicate.ok) expect(duplicate.data.idempotent).toBe(true);
    expect(flakySendEmail).toHaveBeenCalledTimes(3);

    const status = await getSessionEmailStatus(session.id, sessionToken);
    expect(status.ok).toBe(true);
    if (status.ok) expect(status.data.status).toBe("sent");
  });

  it("returns 503 EMAIL_NOT_CONFIGURED and never fakes success when Resend env is missing", async () => {
    const prevKey = process.env.RESEND_API_KEY;
    const prevFrom = process.env.EMAIL_FROM;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;

    try {
      const { session, sessionToken } = await createFreeSession("nadia@example.com");
      const upload = await requestPhotoUploadUrl(
        session.id,
        sessionToken,
        { kind: "strip_png", contentType: "image/png", size: 2048 },
        { createSignedUploadUrl: mockSignedUpload },
      );
      if (!upload.ok) throw new Error("upload failed");
      await completePhotoUpload(session.id, upload.data.photoId, sessionToken);

      const res = await sendSessionStripEmail(session.id, sessionToken, {
        createSignedDownloadUrl: mockSignedDownload,
        retryDelayMs: 1,
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(503);
        expect(res.code).toBe("EMAIL_NOT_CONFIGURED");
      }
      expect(sessionStore.get(session.id)?.emailStatus).toBe("failed");
    } finally {
      if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
      if (prevFrom !== undefined) process.env.EMAIL_FROM = prevFrom;
    }
  });
});

describe("Retention Cleanup & Cron Security", () => {
  beforeEach(() => {
    sessionStore.clear();
    photoStore.clear();
    txStore.clear();
  });

  it("rejects unauthorized cron invocations", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";
    const res = await cronCleanupRoute(
      new NextRequest("http://localhost:3000/api/cron/cleanup", {
        method: "GET",
        headers: { authorization: "Bearer wrong-secret" },
      }),
    );
    expect(res.status).toBe(401);
  });

  it("deletes expired photos for completed sessions, skips active sessions, and is idempotent", async () => {
    const completed = await createFreeSession("done@example.com");
    const active = await createFreeSession("active@example.com");

    // Mark completed session as completed, keep active session active
    sessionStore.set(completed.session.id, {
      ...sessionStore.get(completed.session.id)!,
      status: "completed",
    });

    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const expiredPhotoId = randomUUID();
    photoStore.set(expiredPhotoId, {
      id: expiredPhotoId,
      sessionId: completed.session.id,
      kind: "strip_png",
      storagePath: `sessions/${completed.session.id}/strip.png`,
      mimeType: "image/png",
      sizeBytes: 1000,
      uploadedAt: past,
      emailedAt: null,
      expiresAt: past,
      createdAt: past,
    });

    const activePhotoId = randomUUID();
    photoStore.set(activePhotoId, {
      id: activePhotoId,
      sessionId: active.session.id,
      kind: "strip_png",
      storagePath: `sessions/${active.session.id}/strip.png`,
      mimeType: "image/png",
      sizeBytes: 1000,
      uploadedAt: past,
      emailedAt: null,
      expiresAt: past,
      createdAt: past,
    });

    const pendingTxSession = await createFreeSession("pendingtx@example.com");
    sessionStore.set(pendingTxSession.session.id, {
      ...sessionStore.get(pendingTxSession.session.id)!,
      status: "completed",
    });
    const pendingTxId = randomUUID();
    txStore.set("PB-PENDING-CLEANUP", {
      id: pendingTxId,
      orderId: "PB-PENDING-CLEANUP",
      sessionId: pendingTxSession.session.id,
      amount: 15000,
      status: "pending",
      qrisUrl: null,
      qrisString: "MOCK",
      qrisExpiredAt: new Date(Date.now() + 60_000),
      paidAt: null,
      rawWebhook: null,
      createdAt: past,
    });
    const pendingTxPhotoId = randomUUID();
    photoStore.set(pendingTxPhotoId, {
      id: pendingTxPhotoId,
      sessionId: pendingTxSession.session.id,
      kind: "strip_png",
      storagePath: `sessions/${pendingTxSession.session.id}/strip.png`,
      mimeType: "image/png",
      sizeBytes: 1000,
      uploadedAt: past,
      emailedAt: null,
      expiresAt: past,
      createdAt: past,
    });

    const removeStorageFiles = vi.fn(async () => undefined);

    const firstRun = await runCleanupJob({
      removeStorageFiles,
      expirePendingTransactions: async () => 2,
      expireRooms: async () => 1,
      expireStaleSessions: async () => 3,
    });

    expect(firstRun.deletedPhotos).toBe(1);
    expect(firstRun.skippedPhotos).toBe(2);
    expect(firstRun.expiredTransactions).toBe(2);
    expect(firstRun.expiredRooms).toBe(1);
    expect(firstRun.expiredSessions).toBe(3);
    expect(photoStore.has(expiredPhotoId)).toBe(false);
    expect(photoStore.has(activePhotoId)).toBe(true);
    expect(photoStore.has(pendingTxPhotoId)).toBe(true);
    expect(removeStorageFiles).toHaveBeenCalledTimes(1);

    // Re-running cleanup is safe and idempotent
    const secondRun = await runCleanupJob({
      removeStorageFiles,
      expirePendingTransactions: async () => 0,
      expireRooms: async () => 0,
      expireStaleSessions: async () => 0,
    });
    expect(secondRun.deletedPhotos).toBe(0);
    expect(secondRun.skippedPhotos).toBe(2);
  });
});
