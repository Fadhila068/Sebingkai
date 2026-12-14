import type { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/server/auth/admin";
import { parseFrameRequest } from "@/lib/server/frames/parse-request";
import { createAdminFrame, listAdminFrames } from "@/lib/server/frames/service";
import { apiError, apiOk } from "@/lib/server/http/response";

export async function GET(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  try {
    const result = await listAdminFrames();
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("GET /api/admin/frames failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to list frames.");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (!auth.ok) {
    return apiError(auth.status, auth.code, auth.message);
  }

  const parsed = await parseFrameRequest(request);
  if (!parsed.ok) {
    return apiError(400, parsed.code, parsed.message);
  }

  try {
    const result = await createAdminFrame(parsed.data.body, parsed.data.files);
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/admin/frames failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to create frame.");
  }
}
