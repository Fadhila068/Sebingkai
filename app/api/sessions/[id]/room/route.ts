import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk, parseJsonBody } from "@/lib/server/http/response";
import { createTogetherRoom } from "@/lib/server/rooms/service";

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/room">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  let body: unknown = undefined;
  const contentLength = request.headers.get("content-length");
  if (contentLength && contentLength !== "0") {
    const parsed = await parseJsonBody(request);
    if (!parsed.ok) {
      return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
    }
    body = parsed.data;
  }

  try {
    const result = await createTogetherRoom(id, token, body);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/sessions/[id]/room failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to create Together room.");
  }
}
