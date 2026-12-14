import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk, parseJsonBody } from "@/lib/server/http/response";
import { requestPhotoUploadUrl } from "@/lib/server/photos/service";

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/photos/upload-url">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await requestPhotoUploadUrl(id, token, parsedBody.data);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/sessions/[id]/photos/upload-url failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to prepare photo upload.");
  }
}
