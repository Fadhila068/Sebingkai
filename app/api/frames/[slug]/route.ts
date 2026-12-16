import type { NextRequest } from "next/server";
import { getPublicFrameDetail } from "@/lib/server/frames/service";
import { apiError, apiOk } from "@/lib/server/http/response";

export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/frames/[slug]">,
) {
  const { slug } = await ctx.params;

  try {
    const result = await getPublicFrameDetail(slug);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/frames/[slug] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch frame detail.");
  }
}
