import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk, parseJsonBody } from "@/lib/server/http/response";
import { getPublicRoomInfo, updateRoomState } from "@/lib/server/rooms/service";

export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/rooms/[code]">,
) {
  const { code } = await ctx.params;

  try {
    const result = await getPublicRoomInfo(code);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/rooms/[code] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch room info.");
  }
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/rooms/[code]">,
) {
  const { code } = await ctx.params;
  const token = extractBearerToken(request);
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await updateRoomState(code, token, parsed.data);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("PATCH /api/rooms/[code] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to update room state.");
  }
}
