import type { NextRequest } from "next/server";
import { apiError, apiOk, getClientIp, parseJsonBody } from "@/lib/server/http/response";
import { createBoothSession } from "@/lib/server/sessions/service";

export async function POST(request: NextRequest) {
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  try {
    const result = await createBoothSession(parsedBody.data, getClientIp(request));
    if (!result.ok) {
      return apiError(result.status, result.code, result.message, result.headers);
    }
    return apiOk(result.data, result.status, result.headers);
  } catch (error) {
    console.error("POST /api/sessions failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Unable to create session right now.");
  }
}
