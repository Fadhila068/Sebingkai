import { NextResponse, type NextRequest } from "next/server";
import { buildAdminCookieOptions } from "@/lib/server/admin/auth-service";
import { ADMIN_COOKIE_NAME, isAllowedOrigin } from "@/lib/server/auth/admin";
import { apiError } from "@/lib/server/http/response";

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return apiError(403, "INVALID_ORIGIN", "Request origin is not allowed.");
  }

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(ADMIN_COOKIE_NAME, "", buildAdminCookieOptions(0));
  return res;
}
