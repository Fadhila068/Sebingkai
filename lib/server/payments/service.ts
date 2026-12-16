import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Order } from "@/lib/api/types";
import { getDb, type Database, type TransactionRow } from "../db";
import { getFrameById, getFrameByPublicId } from "../db/repositories/frames";
import { getSessionById, updateSessionById } from "../db/repositories/sessions";
import {
  createTransaction,
  getTransactionByOrderId,
  getTransactionsBySessionId,
  updateTransactionByOrderId,
} from "../db/repositories/transactions";
import { authorizeSession, type ServiceResult } from "../sessions/service";
import { createSignedStorageUrl, getFramesBucket, type SignedUrlResult } from "../storage/supabase";
import {
  createMidtransQrisCharge,
  getMidtransServerKey,
  PREMIUM_PRICE_IDR,
  sanitizeMidtransWebhook,
  verifyMidtransSignature,
  type MidtransChargeInput,
  type MidtransQrisChargeResult,
} from "./midtrans";

export interface PaymentServiceDeps {
  db?: Database;
  chargeQris?: (input: MidtransChargeInput) => Promise<MidtransQrisChargeResult>;
  serverKey?: string;
  createSignedUrl?: (params: {
    bucket: string;
    path: string;
    expiresInSec: number;
  }) => Promise<SignedUrlResult>;
}

const midtransWebhookSchema = z.object({
  order_id: z.string().min(1),
  status_code: z.string().min(1),
  gross_amount: z.union([z.string().min(1), z.number()]),
  signature_key: z.string().min(1),
  transaction_status: z.string().min(1),
  fraud_status: z.string().optional(),
  settlement_time: z.string().optional(),
});

function toOrderStatus(status: TransactionRow["status"]): Order["status"] {
  if (status === "flagged") return "failed";
  return status;
}

function toOrderDto(
  tx: TransactionRow,
  itemLabel: string,
  merchantName = process.env.MIDTRANS_MERCHANT_NAME || "photo/booth",
  nmid = process.env.MIDTRANS_NMID || "PENDING_NMID",
): Order {
  return {
    orderId: tx.orderId,
    sessionId: tx.sessionId ?? "",
    amount: PREMIUM_PRICE_IDR,
    status: toOrderStatus(tx.status),
    qrisString: tx.qrisString ?? "",
    merchantName,
    nmid,
    itemLabel,
    expiresAt: (tx.qrisExpiredAt ?? tx.createdAt).toISOString(),
  };
}

function generateOrderId(): string {
  return `PB-${Date.now()}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export async function createOrderForSession(
  sessionId: string,
  bearerToken: string | null,
  deps: PaymentServiceDeps = {},
): Promise<ServiceResult<{ order: Order }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const session = auth.session;
  if (session.tier !== "premium") {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SESSION_TIER",
      message: "Orders can only be created for Premium sessions.",
    };
  }
  if (session.status === "active" || session.status === "completed") {
    return {
      ok: false,
      status: 409,
      code: "SESSION_ALREADY_PAID",
      message: "This Premium session is already paid.",
    };
  }
  if (session.status === "expired") {
    return {
      ok: false,
      status: 409,
      code: "SESSION_LOCKED",
      message: "This session has expired.",
    };
  }

  const frame = session.frameId ? await getFrameById(session.frameId, db) : null;
  const itemLabel = frame ? `Premium session · ${frame.name}` : "Premium session";

  const existingOrders = await getTransactionsBySessionId(session.id, db);
  const now = new Date();
  for (const tx of existingOrders) {
    if (tx.status === "paid") {
      return {
        ok: false,
        status: 409,
        code: "SESSION_ALREADY_PAID",
        message: "This Premium session already has a paid transaction.",
      };
    }
    if (tx.status === "pending") {
      if (tx.qrisExpiredAt && tx.qrisExpiredAt <= now) {
        await updateTransactionByOrderId(tx.orderId, { status: "expired" }, db);
      } else if (tx.qrisString) {
        return {
          ok: true,
          status: 201,
          data: { order: toOrderDto(tx, itemLabel) },
        };
      }
    }
  }

  const chargeFn = deps.chargeQris ?? createMidtransQrisCharge;
  let charge: MidtransQrisChargeResult;
  try {
    const orderId = generateOrderId();
    charge = await chargeFn({
      orderId,
      amount: PREMIUM_PRICE_IDR,
      itemName: itemLabel,
      customerEmail: session.email,
    });

    const createdTx = await createTransaction(
      {
        orderId,
        sessionId: session.id,
        amount: PREMIUM_PRICE_IDR,
        status: "pending",
        qrisUrl: charge.qrisUrl,
        qrisString: charge.qrisString,
        qrisExpiredAt: charge.expiresAt,
      },
      db,
    );

    await updateSessionById(
      session.id,
      { transactionId: createdTx.id, status: "awaiting_payment" },
      db,
    );

    return {
      ok: true,
      status: 201,
      data: {
        order: toOrderDto(createdTx, itemLabel, charge.merchantName, charge.nmid),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Payment gateway error.";
    if (message.includes("MIDTRANS_SERVER_KEY")) {
      return {
        ok: false,
        status: 503,
        code: "MIDTRANS_NOT_CONFIGURED",
        message: "Midtrans payment gateway is not configured on the server.",
      };
    }
    return {
      ok: false,
      status: 502,
      code: "PAYMENT_GATEWAY_ERROR",
      message: "Failed to generate QRIS payment. Please try again.",
    };
  }
}

export async function getAuthorizedOrder(
  orderId: string,
  bearerToken: string | null,
  deps: PaymentServiceDeps = {},
): Promise<ServiceResult<{ order: Order }>> {
  if (!orderId || orderId.length > 64) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_ORDER_ID",
      message: "Invalid order ID.",
    };
  }
  if (!bearerToken) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Missing or malformed Authorization Bearer token.",
    };
  }

  const db = deps.db ?? getDb();
  let tx = await getTransactionByOrderId(orderId, db);
  if (!tx || !tx.sessionId) {
    return {
      ok: false,
      status: 404,
      code: "ORDER_NOT_FOUND",
      message: "Order not found.",
    };
  }

  const auth = await authorizeSession(tx.sessionId, bearerToken, db);
  if (!auth.ok) {
    return {
      ok: false,
      status: auth.status === 404 ? 404 : 403,
      code: auth.status === 404 ? "ORDER_NOT_FOUND" : "FORBIDDEN",
      message: "You do not have access to this order.",
    };
  }

  if (tx.status === "pending" && tx.qrisExpiredAt && tx.qrisExpiredAt <= new Date()) {
    const updated = await updateTransactionByOrderId(tx.orderId, { status: "expired" }, db);
    if (updated) tx = updated;
  }

  const frame = auth.session.frameId ? await getFrameById(auth.session.frameId, db) : null;
  const itemLabel = frame ? `Premium session · ${frame.name}` : "Premium session";

  return {
    ok: true,
    status: 200,
    data: { order: toOrderDto(tx, itemLabel) },
  };
}

export async function processMidtransWebhook(
  rawBody: unknown,
  deps: PaymentServiceDeps = {},
): Promise<ServiceResult<{ received: true; status: TransactionRow["status"]; idempotent?: boolean }>> {
  const parsed = midtransWebhookSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_WEBHOOK_PAYLOAD",
      message: "Invalid Midtrans webhook payload.",
    };
  }

  const serverKey = deps.serverKey ?? getMidtransServerKey();
  if (!serverKey) {
    return {
      ok: false,
      status: 500,
      code: "MIDTRANS_NOT_CONFIGURED",
      message: "Midtrans server key is not configured.",
    };
  }

  const payload = parsed.data;
  const grossAmountStr = String(payload.gross_amount);
  const db = deps.db ?? getDb();

  const tx = await getTransactionByOrderId(payload.order_id, db);
  if (!tx) {
    console.warn(`[midtrans-webhook] unknown order_id=${payload.order_id}`);
    return {
      ok: false,
      status: 404,
      code: "ORDER_NOT_FOUND",
      message: "Order not found.",
    };
  }

  const sanitizedWebhook = sanitizeMidtransWebhook(
    rawBody as Record<string, unknown>,
  );

  const signatureValid = verifyMidtransSignature({
    orderId: payload.order_id,
    statusCode: payload.status_code,
    grossAmount: grossAmountStr,
    signatureKey: payload.signature_key,
    serverKey,
  });

  if (!signatureValid) {
    // Only log: anyone can POST here, so a forged request must not change the order.
    // (Flagging it would let a stranger mark someone else's pending order "flagged".)
    console.warn(`[midtrans-webhook] rejected invalid signature order_id=${tx.orderId}`);
    return {
      ok: false,
      status: 401,
      code: "INVALID_SIGNATURE",
      message: "Invalid webhook signature.",
    };
  }

  const numericAmount = Number(grossAmountStr);
  if (!Number.isFinite(numericAmount) || numericAmount !== tx.amount) {
    console.warn(
      `[midtrans-webhook] flagged amount mismatch order_id=${tx.orderId} expected=${tx.amount} got=${grossAmountStr}`,
    );
    if (tx.status !== "paid") {
      await updateTransactionByOrderId(
        tx.orderId,
        { status: "flagged", rawWebhook: { ...sanitizedWebhook, flagReason: "amount_mismatch" } },
        db,
      );
    }
    return {
      ok: false,
      status: 400,
      code: "AMOUNT_MISMATCH",
      message: "Transaction amount does not match order amount.",
    };
  }

  if (tx.status === "paid") {
    return {
      ok: true,
      status: 200,
      data: { received: true, status: "paid", idempotent: true },
    };
  }

  const txStatus = payload.transaction_status.toLowerCase();
  const fraudStatus = payload.fraud_status?.toLowerCase();

  let nextStatus: TransactionRow["status"] = tx.status;
  let paidAt: Date | null = tx.paidAt;

  if (
    txStatus === "settlement" ||
    (txStatus === "capture" && fraudStatus !== "deny" && fraudStatus !== "challenge")
  ) {
    nextStatus = "paid";
    paidAt = payload.settlement_time ? new Date(payload.settlement_time) : new Date();
    if (Number.isNaN(paidAt.getTime())) paidAt = new Date();
  } else if (txStatus === "expire") {
    nextStatus = "expired";
  } else if (
    txStatus === "cancel" ||
    txStatus === "deny" ||
    txStatus === "failure" ||
    fraudStatus === "deny"
  ) {
    nextStatus = "failed";
  } else if (txStatus === "pending" || fraudStatus === "challenge") {
    nextStatus = "pending";
  }

  await updateTransactionByOrderId(
    tx.orderId,
    {
      status: nextStatus,
      paidAt,
      rawWebhook: sanitizedWebhook,
    },
    db,
  );

  if (nextStatus === "paid" && tx.sessionId) {
    const session = await getSessionById(tx.sessionId, db);
    if (session && session.status !== "completed" && session.status !== "expired") {
      await updateSessionById(
        session.id,
        { status: "active", transactionId: tx.id },
        db,
      );
    }
  }

  console.info(
    `[midtrans-webhook] processed order_id=${tx.orderId} midtrans_status=${txStatus} next_status=${nextStatus}`,
  );

  return {
    ok: true,
    status: 200,
    data: { received: true, status: nextStatus },
  };
}

export async function getAuthorizedFrameOverlay(
  sessionId: string,
  frameId: string,
  bearerToken: string | null,
  deps: PaymentServiceDeps = {},
): Promise<ServiceResult<{ overlayUrl: string; expiresAt: string }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const session = auth.session;
  // frameId is the frontend's kebab-case id ("retro-film"); a UUID also works.
  const frame = await getFrameByPublicId(frameId, db);
  if (!frame || !frame.published || !frame.overlayPath) {
    return {
      ok: false,
      status: 404,
      code: "OVERLAY_NOT_AVAILABLE",
      message: "Frame overlay is not available.",
    };
  }

  if (session.frameId !== frame.id) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Frame does not belong to this session.",
    };
  }

  // Free frames: any session that uses them may load the art (API_CONTRACT Q24).
  // Premium art stays behind a verified payment.
  if (frame.tier === "premium") {
    if (session.tier !== "premium") {
      return {
        ok: false,
        status: 403,
        code: "PREMIUM_REQUIRED",
        message: "Full-resolution overlays are only available for Premium sessions.",
      };
    }

    const txs = await getTransactionsBySessionId(session.id, db);
    const hasPaidTx = txs.some((t) => t.status === "paid");
    if ((session.status !== "active" && session.status !== "completed") || !hasPaidTx) {
      return {
        ok: false,
        status: 402,
        code: "PAYMENT_REQUIRED",
        message: "Complete payment before accessing the Premium overlay.",
      };
    }
  }

  const signFn = deps.createSignedUrl ?? createSignedStorageUrl;
  const signed = await signFn({
    bucket: getFramesBucket(),
    path: frame.overlayPath,
    expiresInSec: 120,
  });

  return {
    ok: true,
    status: 200,
    data: {
      overlayUrl: signed.signedUrl,
      expiresAt: signed.expiresAt,
    },
  };
}

