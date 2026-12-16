import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk } from "@/lib/server/http/response";
import { createOrderForSession } from "@/lib/server/payments/service";

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/orders">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await createOrderForSession(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/sessions/[id]/orders failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to create order right now.");
  }
}
