import type { NextRequest } from "next/server";
import { apiError, apiOk, parseJsonBody } from "@/lib/server/http/response";
import { processMidtransWebhook } from "@/lib/server/payments/service";

export async function POST(request: NextRequest) {
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return apiError(400, "INVALID_JSON", "Webhook body must be valid JSON.");
  }

  try {
    const result = await processMidtransWebhook(parsedBody.data);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/webhooks/midtrans failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to process Midtrans webhook.");
  }
}
