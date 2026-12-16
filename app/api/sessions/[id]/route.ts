import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { apiError, apiOk, parseJsonBody } from "@/lib/server/http/response";
import { getAuthorizedSession, patchAuthorizedSession } from "@/lib/server/sessions/service";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/sessions/[id]">) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await getAuthorizedSession(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/sessions/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch session right now.");
  }
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/sessions/[id]">) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await patchAuthorizedSession(id, token, parsedBody.data);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("PATCH /api/sessions/[id] failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to update session right now.");
  }
}
