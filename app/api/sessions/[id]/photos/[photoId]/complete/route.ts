import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk } from "@/lib/server/http/response";
import { completePhotoUpload } from "@/lib/server/photos/service";

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/photos/[photoId]/complete">,
) {
  const { id, photoId } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await completePhotoUpload(id, photoId, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/sessions/[id]/photos/[photoId]/complete failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to complete photo upload.");
  }
}
