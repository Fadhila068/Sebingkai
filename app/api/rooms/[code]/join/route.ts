import type { NextRequest } from "next/server";
import { apiError, apiOk, getClientIp, parseJsonBody } from "@/lib/server/http/response";
import { joinTogetherRoom } from "@/lib/server/rooms/service";

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/rooms/[code]/join">,
) {
  const { code } = await ctx.params;
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await joinTogetherRoom(code, parsed.data, getClientIp(request));
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/rooms/[code]/join failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to join Together room.");
  }
}
