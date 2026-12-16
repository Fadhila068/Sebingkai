import type { NextRequest } from "next/server";
import { moderateAdminWallItem } from "@/lib/server/admin/wall-service";
import { requireAdmin } from "@/lib/server/auth/admin";
import { apiError, apiOk, parseJsonBody } from "@/lib/server/http/response";

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/wall/[id]">,
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const { id } = await ctx.params;
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await moderateAdminWallItem(id, parsedBody.data);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("PATCH /api/admin/wall/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to moderate Memory Wall item.");
  }
}
