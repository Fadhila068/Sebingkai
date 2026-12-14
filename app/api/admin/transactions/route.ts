import type { NextRequest } from "next/server";
import { listAdminTransactions } from "@/lib/server/admin/transactions-service";
import { requireAdmin } from "@/lib/server/auth/admin";
import { apiError, apiOk } from "@/lib/server/http/response";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const { searchParams } = request.nextUrl;
  try {
    const result = await listAdminTransactions({
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      status: searchParams.get("status"),
      page: searchParams.get("page"),
      limit: searchParams.get("limit"),
      sort: searchParams.get("sort"),
    });
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/admin/transactions failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch transactions.");
  }
}
