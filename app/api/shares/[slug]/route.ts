import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk } from "@/lib/server/http/response";
import { getPublicShareBySlug } from "@/lib/server/shares/service";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/shares/[slug]">,
) {
  const { slug } = await ctx.params;
  const shareToken =
    request.nextUrl.searchParams.get("t") ??
    request.headers.get("x-share-token")?.trim() ??
    extractBearerToken(request);

  try {
    const result = await getPublicShareBySlug(slug, shareToken);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/shares/[slug] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch shared strip.");
  }
}
