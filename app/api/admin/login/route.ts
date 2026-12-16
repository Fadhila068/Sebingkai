import { NextResponse, type NextRequest } from "next/server";
import { buildAdminCookieOptions, loginAdmin } from "@/lib/server/admin/auth-service";
import { ADMIN_COOKIE_NAME } from "@/lib/server/auth/admin";
import { apiError, getClientIp, parseJsonBody } from "@/lib/server/http/response";

export async function POST(request: NextRequest) {
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await loginAdmin(request, parsedBody.data, getClientIp(request));
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }

    const res = new NextResponse(null, { status: 204 });
    res.cookies.set(
      ADMIN_COOKIE_NAME,
      result.token,
      result.cookieOptions ?? buildAdminCookieOptions(),
    );
    return res;
  } catch (error) {
    console.error("POST /api/admin/login failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to sign in right now.");
  }
}
