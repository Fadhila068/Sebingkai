import type { NextRequest } from "next/server";
import { runCleanupJob, verifyCronSecret } from "@/lib/server/cleanup/service";
import { apiError, apiOk } from "@/lib/server/http/response";

async function handleCleanup(request: NextRequest) {
  if (!verifyCronSecret(request)) {
    return apiError(401, "UNAUTHORIZED", "Invalid or missing cron authorization.");
  }

  try {
    const summary = await runCleanupJob();
    return apiOk({ ok: true, summary }, 200);
  } catch (error) {
    console.error("Cron cleanup failed:", error);
    return apiError(500, "INTERNAL_ERROR", "Cleanup job failed.");
  }
}

export async function GET(request: NextRequest) {
  return handleCleanup(request);
}

export async function POST(request: NextRequest) {
  return handleCleanup(request);
}
