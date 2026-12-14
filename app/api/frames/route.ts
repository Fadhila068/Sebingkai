import type { NextRequest } from "next/server";
import { listPublicFrames } from "@/lib/server/frames/service";
import { apiError, apiOk } from "@/lib/server/http/response";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tier = searchParams.get("tier");
  const category = searchParams.get("category");

  try {
    const result = await listPublicFrames({ tier, category });
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/frames failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch frames.");
  }
}
