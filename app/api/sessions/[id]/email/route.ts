import type { NextRequest } from "next/server";
import { extractBearerToken } from "@/lib/server/auth/session-token";
import { getSessionEmailStatus, sendSessionStripEmail } from "@/lib/server/email/service";
import { apiError, apiOk } from "@/lib/server/http/response";

export async function POST(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/email">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await sendSessionStripEmail(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/sessions/[id]/email failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to send email.");
  }
}

export async function GET(
  request: NextRequest,
  ctx: RouteContext<"/api/sessions/[id]/email">,
) {
  const { id } = await ctx.params;
  const token = extractBearerToken(request);

  try {
    const result = await getSessionEmailStatus(id, token);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/sessions/[id]/email failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to check email status.");
  }
}
