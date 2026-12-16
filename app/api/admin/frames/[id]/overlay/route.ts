import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/server/auth/admin";
import { uploadAdminFrameOverlay } from "@/lib/server/frames/service";
import { MAX_OVERLAY_BYTES } from "@/lib/server/frames/upload";
import { apiError, apiOk } from "@/lib/server/http/response";

/** `PUT /api/admin/frames/{id}/overlay`: body = raw PNG (API_CONTRACT §7, Q17). */
export async function PUT(
  request: NextRequest,
  ctx: RouteContext<"/api/admin/frames/[id]/overlay">,
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_OVERLAY_BYTES) {
    return apiError(413, "FILE_TOO_LARGE", "Overlay exceeds the maximum size of 10 MB.");
  }

  const { id } = await ctx.params;
  try {
    const body = Buffer.from(await request.arrayBuffer());
    const result = await uploadAdminFrameOverlay(id, body, request.headers.get("content-type"));
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("PUT /api/admin/frames/[id]/overlay failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to upload frame overlay.");
  }
}
