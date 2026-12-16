import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk } from "@/lib/server/http/response";
import { getAuthorizedOrder } from "@/lib/server/payments/service";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/orders/[orderId]">,
) {
  const { orderId } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await getAuthorizedOrder(orderId, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/orders/[orderId] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch order status right now.");
  }
}
