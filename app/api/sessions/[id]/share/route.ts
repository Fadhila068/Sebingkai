import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk, parseJsonBody } from "@/lib/server/http/response";
import {
  createSessionShare,
  getSessionShareState,
  revokeSessionShare,
  updateSessionWallConsent,
} from "@/lib/server/shares/service";

/** `GET /api/sessions/{id}/share` → `ShareState` (API_CONTRACT Q13). */
export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/share">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);
  try {
    const result = await getSessionShareState(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/sessions/[id]/share failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to read share link.");
  }
}

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/share">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  // The body is `{}` (API_CONTRACT §5); nothing in it is read.
  try {
    const result = await createSessionShare(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/sessions/[id]/share failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to create share link.");
  }
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/share">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);
  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await updateSessionWallConsent(id, token, parsed.data);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("PATCH /api/sessions/[id]/share failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to update Memory Wall consent.");
  }
}

export async function DELETE(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/share">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await revokeSessionShare(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("DELETE /api/sessions/[id]/share failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to revoke share link.");
  }
}
