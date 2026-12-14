import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk } from "@/lib/server/http/response";
import { getAuthorizedFrameOverlay } from "@/lib/server/payments/service";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/frames/[frameId]/overlay">,
) {
  const { id, frameId } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await getAuthorizedFrameOverlay(id, frameId, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/sessions/[id]/frames/[frameId]/overlay failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch frame overlay.");
  }
}
