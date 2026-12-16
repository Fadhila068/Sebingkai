import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk } from "@/lib/server/http/response";
import { getAuthorizedPhotoDownload } from "@/lib/server/photos/service";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/photos/[id]">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await getAuthorizedPhotoDownload(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/photos/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch photo.");
  }
}
