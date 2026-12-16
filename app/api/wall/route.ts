import type { NextRequest } from "next/server";
import { apiError, apiOk } from "@/lib/server/http/response";
import { listPublicWallItems } from "@/lib/server/shares/service";

export async function GET(request: NextRequest) {
  const limit = request.nextUrl.searchParams.get("limit");

  try {
    const result = await listPublicWallItems(limit);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/wall failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch Memory Wall.");
  }
}
