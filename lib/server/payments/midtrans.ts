import { createHash, timingSafeEqual } from "node:crypto";

export const PREMIUM_PRICE_IDR = 15000 as const;
export const QRIS_EXPIRY_MINUTES = 15 as const;

export interface MidtransChargeInput {
  orderId: string;
  amount: number;
  itemName: string;
  customerEmail: string;
}

export interface MidtransQrisChargeResult {
  qrisString: string;
  qrisUrl: string | null;
  expiresAt: Date;
  merchantName: string;
  nmid: string;
}

interface MidtransCoreAction {
  name?: string;
  method?: string;
  url?: string;
}

interface MidtransCoreResponse {
  status_code?: string;
  status_message?: string;
  transaction_status?: string;
  qr_string?: string;
  actions?: MidtransCoreAction[];
  expiry_time?: string;
  merchant_id?: string;
  acquirer?: string;
}

export function getMidtransBaseUrl(): string {
  return process.env.MIDTRANS_IS_PRODUCTION === "true"
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
}

export function getMidtransServerKey(): string | null {
  return process.env.MIDTRANS_SERVER_KEY?.trim() || null;
}

export function parseMidtransExpiry(expiryTime?: string): Date {
  if (!expiryTime) {
    return new Date(Date.now() + QRIS_EXPIRY_MINUTES * 60 * 1000);
  }
  const normalized = expiryTime.includes("T")
    ? expiryTime
    : `${expiryTime.replace(" ", "T")}+07:00`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(Date.now() + QRIS_EXPIRY_MINUTES * 60 * 1000);
  }
  return parsed;
}

export async function createMidtransQrisCharge(
  input: MidtransChargeInput,
): Promise<MidtransQrisChargeResult> {
  const serverKey = getMidtransServerKey();
  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY is not configured.");
  }

  const auth = Buffer.from(`${serverKey}:`).toString("base64");
  const response = await fetch(`${getMidtransBaseUrl()}/v2/charge`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify({
      payment_type: "qris",
      transaction_details: {
        order_id: input.orderId,
        gross_amount: input.amount,
      },
      item_details: [
        {
          id: "premium-session",
          price: input.amount,
          quantity: 1,
          name: input.itemName.slice(0, 50),
        },
      ],
      customer_details: {
        email: input.customerEmail,
      },
      custom_expiry: {
        expiry_duration: QRIS_EXPIRY_MINUTES,
        unit: "minute",
      },
    }),
  });

  const data = (await response.json()) as MidtransCoreResponse;
  if (!response.ok || (data.status_code && !["200", "201"].includes(data.status_code))) {
    throw new Error(data.status_message || `Midtrans charge failed (${response.status}).`);
  }

  const qrisUrl =
    data.actions?.find((a) => a.name === "generate-qr-code")?.url ?? null;
  if (!data.qr_string) {
    throw new Error("Midtrans response did not include qr_string.");
  }

  return {
    qrisString: data.qr_string,
    qrisUrl,
    expiresAt: parseMidtransExpiry(data.expiry_time),
    merchantName: process.env.MIDTRANS_MERCHANT_NAME || "photo/booth",
    nmid: data.merchant_id || process.env.MIDTRANS_NMID || "PENDING_NMID",
  };
}

export function computeMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
}): string {
  return createHash("sha512")
    .update(`${params.orderId}${params.statusCode}${params.grossAmount}${params.serverKey}`, "utf8")
    .digest("hex");
}

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  if (!/^[0-9a-f]{128}$/i.test(params.signatureKey)) {
    return false;
  }
  const expected = computeMidtransSignature(params);
  const candidateBuf = Buffer.from(params.signatureKey.toLowerCase(), "hex");
  const expectedBuf = Buffer.from(expected.toLowerCase(), "hex");
  if (candidateBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(candidateBuf, expectedBuf);
}

export function sanitizeMidtransWebhook(payload: Record<string, unknown>): Record<string, unknown> {
  const allowedKeys = [
    "order_id",
    "transaction_id",
    "transaction_status",
    "status_code",
    "gross_amount",
    "payment_type",
    "fraud_status",
    "acquirer",
    "settlement_time",
    "expiry_time",
  ];
  const sanitized: Record<string, unknown> = {};
  for (const key of allowedKeys) {
    if (payload[key] !== undefined) {
      sanitized[key] = payload[key];
    }
  }
  return sanitized;
}

