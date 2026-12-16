import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRow, SessionRow, TransactionRow } from "../db/schema";

const sessionStore = new Map<string, SessionRow>();
const frameStore = new Map<string, FrameRow>();
const txStore = new Map<string, TransactionRow>();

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

vi.mock("../db/repositories/frames", () => ({
  getFrameById: vi.fn(async (id: string) => frameStore.get(id) ?? null),
  getFrameByPublicId: vi.fn(
    async (id: string) =>
      frameStore.get(id) ?? Array.from(frameStore.values()).find((f) => f.slug === id) ?? null,
  ),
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
    const updated: TransactionRow = { ...existing, ...patch } as TransactionRow;
    txStore.set(orderId, updated);
    return updated;
  }),
}));

import { POST as postWebhookRoute } from "@/app/api/webhooks/midtrans/route";
import { createBoothSession } from "../sessions/service";
import { computeMidtransSignature } from "./midtrans";
import {
  createOrderForSession,
  getAuthorizedFrameOverlay,
  getAuthorizedOrder,
  processMidtransWebhook,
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
    captionStyle: { font: "Fraunces Italic", color: "#f4ebdd", y: 1580 },
    description: "Retro film strip",
    overlayPath: "frames/retro-film/overlay.png",
    thumbnailPath: "frames/retro-film/thumb.png",
    published: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

async function createPremiumSession() {
  const res = await createBoothSession(
    {
      booth: "premium",
      tier: "premium",
      mode: "single",
      settings: {
        frameId: PREMIUM_FRAME_ID,
        filter: "film",
        filterIntensity: 100,
        layout: "1x4",
        caption: "retro",
        countdown: 3,
        shutterSound: true,
      },
      email: "premium@example.com",
      privacyConsent: true,
    },
    "203.0.113.50",
  );
  if (!res.ok) throw new Error("Failed to create test premium session");
  return res.data;
}

const mockChargeQris = vi.fn(async ({ orderId }: { orderId: string }) => ({
  qrisString: `000201MOCKQRIS-${orderId}`,
  qrisUrl: `https://api.sandbox.midtrans.com/v2/qris/${orderId}/qr-code`,
  expiresAt: new Date(Date.now() + 15 * 60 * 1000),
  merchantName: "photo/booth",
  nmid: "ID1020000000001",
}));

const mockSignedUrl = vi.fn(async ({ path }: { path: string }) => ({
  signedUrl: `https://supabase.test/storage/v1/object/sign/${path}?token=abc`,
  expiresAt: new Date(Date.now() + 120 * 1000).toISOString(),
}));

describe("Order, Midtrans Webhook, and Premium Overlay Security", () => {
  beforeEach(() => {
    sessionStore.clear();
    frameStore.clear();
    txStore.clear();
    mockChargeQris.mockClear();
    mockSignedUrl.mockClear();
    seedFrame();
  });

  it("creates a Rp15.000 pending order and blocks overlay before payment", async () => {
    const { session, sessionToken } = await createPremiumSession();

    const orderRes = await createOrderForSession(session.id, sessionToken, {
      chargeQris: mockChargeQris,
    });
    expect(orderRes.ok).toBe(true);
    if (!orderRes.ok) return;

    expect(orderRes.status).toBe(201);
    expect(orderRes.data.order.amount).toBe(15000);
    expect(orderRes.data.order.status).toBe("pending");
    expect(orderRes.data.order.itemLabel).toBe("Premium session · Retro Film");
    expect(orderRes.data.order.qrisString).toContain("MOCKQRIS");

    // Polling order status returns pending from DB
    const polled = await getAuthorizedOrder(orderRes.data.order.orderId, sessionToken);
    expect(polled.ok).toBe(true);
    if (polled.ok) expect(polled.data.order.status).toBe("pending");

    // Overlay must be blocked before verified payment
    const overlayBeforePay = await getAuthorizedFrameOverlay(
      session.id,
      PREMIUM_FRAME_ID,
      sessionToken,
      { createSignedUrl: mockSignedUrl },
    );
    expect(overlayBeforePay.ok).toBe(false);
    if (!overlayBeforePay.ok) {
      expect(overlayBeforePay.status).toBe(402);
      expect(overlayBeforePay.code).toBe("PAYMENT_REQUIRED");
    }
    expect(mockSignedUrl).not.toHaveBeenCalled();
  });

  it("rejects an invalid webhook signature without touching the transaction", async () => {
    const { session, sessionToken } = await createPremiumSession();
    const orderRes = await createOrderForSession(session.id, sessionToken, {
      chargeQris: mockChargeQris,
    });
    if (!orderRes.ok) throw new Error("order failed");
    const { orderId } = orderRes.data.order;

    const webhookRes = await processMidtransWebhook(
      {
        order_id: orderId,
        status_code: "200",
        gross_amount: "15000.00",
        signature_key: "a".repeat(128),
        transaction_status: "settlement",
      },
      { serverKey: TEST_SERVER_KEY },
    );

    expect(webhookRes.ok).toBe(false);
    if (!webhookRes.ok) {
      expect(webhookRes.status).toBe(401);
      expect(webhookRes.code).toBe("INVALID_SIGNATURE");
    }

    // A forged webhook must not be able to change someone else's order.
    expect(txStore.get(orderId)?.status).toBe("pending");
    expect(sessionStore.get(session.id)?.status).toBe("awaiting_payment");
  });

  it("rejects amount mismatch and unknown order_id, flagging mismatched transactions", async () => {
    const { session, sessionToken } = await createPremiumSession();
    const orderRes = await createOrderForSession(session.id, sessionToken, {
      chargeQris: mockChargeQris,
    });
    if (!orderRes.ok) throw new Error("order failed");
    const { orderId } = orderRes.data.order;

    const badAmount = "1000.00";
    const signature = computeMidtransSignature({
      orderId,
      statusCode: "200",
      grossAmount: badAmount,
      serverKey: TEST_SERVER_KEY,
    });

    const mismatchRes = await processMidtransWebhook(
      {
        order_id: orderId,
        status_code: "200",
        gross_amount: badAmount,
        signature_key: signature,
        transaction_status: "settlement",
      },
      { serverKey: TEST_SERVER_KEY },
    );
    expect(mismatchRes.ok).toBe(false);
    if (!mismatchRes.ok) {
      expect(mismatchRes.status).toBe(400);
      expect(mismatchRes.code).toBe("AMOUNT_MISMATCH");
    }
    expect(txStore.get(orderId)?.status).toBe("flagged");
    expect(sessionStore.get(session.id)?.status).toBe("awaiting_payment");

    const unknownRes = await processMidtransWebhook(
      {
        order_id: "PB-UNKNOWN-999",
        status_code: "200",
        gross_amount: "15000.00",
        signature_key: signature,
        transaction_status: "settlement",
      },
      { serverKey: TEST_SERVER_KEY },
    );
    expect(unknownRes.ok).toBe(false);
    if (!unknownRes.ok) expect(unknownRes.status).toBe(404);
  });

  it("activates Premium session on valid settlement webhook, unlocks overlay, and stays idempotent on duplicates", async () => {
    const { session, sessionToken } = await createPremiumSession();
    const orderRes = await createOrderForSession(session.id, sessionToken, {
      chargeQris: mockChargeQris,
    });
    if (!orderRes.ok) throw new Error("order failed");
    const { orderId } = orderRes.data.order;

    const validSig = computeMidtransSignature({
      orderId,
      statusCode: "200",
      grossAmount: "15000.00",
      serverKey: TEST_SERVER_KEY,
    });

    const paidRes = await processMidtransWebhook(
      {
        order_id: orderId,
        status_code: "200",
        gross_amount: "15000.00",
        signature_key: validSig,
        transaction_status: "settlement",
        settlement_time: "2026-12-04 09:00:00",
      },
      { serverKey: TEST_SERVER_KEY },
    );
    expect(paidRes.ok).toBe(true);
    if (paidRes.ok) expect(paidRes.data.status).toBe("paid");
    expect(sessionStore.get(session.id)?.status).toBe("active");

    // Overlay is now unlocked via signed URL
    const overlayAfterPay = await getAuthorizedFrameOverlay(
      session.id,
      PREMIUM_FRAME_ID,
      sessionToken,
      { createSignedUrl: mockSignedUrl },
    );
    expect(overlayAfterPay.ok).toBe(true);
    if (overlayAfterPay.ok) {
      expect(overlayAfterPay.data.overlayUrl).toContain("frames/retro-film/overlay.png");
    }

    // Duplicate webhook (even if status says pending/expire/cancel) must NOT downgrade paid transaction
    const cancelSig = computeMidtransSignature({
      orderId,
      statusCode: "202",
      grossAmount: "15000.00",
      serverKey: TEST_SERVER_KEY,
    });
    const duplicateRes = await processMidtransWebhook(
      {
        order_id: orderId,
        status_code: "202",
        gross_amount: "15000.00",
        signature_key: cancelSig,
        transaction_status: "cancel",
      },
      { serverKey: TEST_SERVER_KEY },
    );
    expect(duplicateRes.ok).toBe(true);
    if (duplicateRes.ok) {
      expect(duplicateRes.data.idempotent).toBe(true);
      expect(duplicateRes.data.status).toBe("paid");
    }
    expect(txStore.get(orderId)?.status).toBe("paid");
    expect(sessionStore.get(session.id)?.status).toBe("active");
  });

  it("handles expired and failed payments and allows creating a new QRIS order afterward", async () => {
    const { session, sessionToken } = await createPremiumSession();
    const firstOrder = await createOrderForSession(session.id, sessionToken, {
      chargeQris: mockChargeQris,
    });
    if (!firstOrder.ok) throw new Error("first order failed");
    const firstOrderId = firstOrder.data.order.orderId;

    const expireSig = computeMidtransSignature({
      orderId: firstOrderId,
      statusCode: "202",
      grossAmount: "15000.00",
      serverKey: TEST_SERVER_KEY,
    });
    const expireRes = await processMidtransWebhook(
      {
        order_id: firstOrderId,
        status_code: "202",
        gross_amount: "15000.00",
        signature_key: expireSig,
        transaction_status: "expire",
      },
      { serverKey: TEST_SERVER_KEY },
    );
    expect(expireRes.ok).toBe(true);
    expect(txStore.get(firstOrderId)?.status).toBe("expired");
    expect(sessionStore.get(session.id)?.status).toBe("awaiting_payment");

    // User can generate a new QRIS order without losing session configuration
    const secondOrder = await createOrderForSession(session.id, sessionToken, {
      chargeQris: mockChargeQris,
    });
    expect(secondOrder.ok).toBe(true);
    if (!secondOrder.ok) return;
    const secondOrderId = secondOrder.data.order.orderId;
    expect(secondOrderId).not.toBe(firstOrderId);

    const denySig = computeMidtransSignature({
      orderId: secondOrderId,
      statusCode: "202",
      grossAmount: "15000.00",
      serverKey: TEST_SERVER_KEY,
    });
    const denyRes = await processMidtransWebhook(
      {
        order_id: secondOrderId,
        status_code: "202",
        gross_amount: "15000.00",
        signature_key: denySig,
        transaction_status: "deny",
      },
      { serverKey: TEST_SERVER_KEY },
    );
    expect(denyRes.ok).toBe(true);
    expect(txStore.get(secondOrderId)?.status).toBe("failed");
    expect(sessionStore.get(session.id)?.status).toBe("awaiting_payment");
  });

  it("prevents IDOR access to another user's order status and overlay", async () => {
    const owner = await createPremiumSession();
    const attacker = await createPremiumSession();
    const orderRes = await createOrderForSession(owner.session.id, owner.sessionToken, {
      chargeQris: mockChargeQris,
    });
    if (!orderRes.ok) throw new Error("order failed");

    const idorOrder = await getAuthorizedOrder(orderRes.data.order.orderId, attacker.sessionToken);
    expect(idorOrder.ok).toBe(false);
    if (!idorOrder.ok) expect(idorOrder.status).toBe(403);

    const idorOverlay = await getAuthorizedFrameOverlay(
      owner.session.id,
      PREMIUM_FRAME_ID,
      attacker.sessionToken,
      { createSignedUrl: mockSignedUrl },
    );
    expect(idorOverlay.ok).toBe(false);
    if (!idorOverlay.ok) expect(idorOverlay.status).toBe(403);
  });

  it("returns 400 INVALID_JSON on malformed webhook request", async () => {
    const req = new NextRequest("http://localhost:3000/api/webhooks/midtrans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad-json",
    });
    const res = await postWebhookRoute(req);
    expect(res.status).toBe(400);
  });
});
