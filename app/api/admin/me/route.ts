import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/server/auth/admin";
import { apiError, apiOk } from "@/lib/server/http/response";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }
  return apiOk({ email: auth.admin.email }, 200);
}
