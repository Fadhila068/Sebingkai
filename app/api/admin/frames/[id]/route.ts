import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/server/auth/admin";
import { parseFrameRequest } from "@/lib/server/frames/parse-request";
import {
  deleteAdminFrame,
  getAdminFrame,
  updateAdminFrame,
} from "@/lib/server/frames/service";
import { apiError, apiOk } from "@/lib/server/http/response";

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/frames/[id]">,
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const { id } = await ctx.params;
  try {
    const result = await getAdminFrame(id);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/admin/frames/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch frame.");
  }
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/frames/[id]">,
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const { id } = await ctx.params;
  const parsed = await parseFrameRequest(request);
  if (!parsed.ok) {
    return apiError(400, parsed.code, parsed.message);
  }

  try {
    const result = await updateAdminFrame(id, parsed.data.body, parsed.data.files);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("PATCH /api/admin/frames/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to update frame.");
  }
}

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/frames/[id]">,
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const { id } = await ctx.params;
  try {
    const result = await deleteAdminFrame(id);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("DELETE /api/admin/frames/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to delete frame.");
  }
}
