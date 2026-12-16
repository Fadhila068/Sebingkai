import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk } from "@/lib/server/http/response";
import { getRoomTurnCredentials } from "@/lib/server/rooms/service";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/rooms/[code]/turn">,
) {
  const { code } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await getRoomTurnCredentials(code, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/rooms/[code]/turn failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch TURN credentials.");
  }
}
