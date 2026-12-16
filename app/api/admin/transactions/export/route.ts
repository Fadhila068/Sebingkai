import { NextResponse, type NextRequest } from "next/server";
import { exportAdminTransactions } from "@/lib/server/admin/transactions-service";
import { requireAdmin } from "@/lib/server/auth/admin";
import { apiError } from "@/lib/server/http/response";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const { searchParams } = request.nextUrl;
  try {
    const result = await exportAdminTransactions({
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      status: searchParams.get("status"),
      sort: searchParams.get("sort"),
      format: searchParams.get("format"),
    });
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }

    return new NextResponse(new Uint8Array(result.data.buffer), {
      status: 200,
      headers: {
        "Content-Type": result.data.contentType,
        "Content-Disposition": `attachment; filename="${result.data.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/admin/transactions/export failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to export transactions.");
  }
}
