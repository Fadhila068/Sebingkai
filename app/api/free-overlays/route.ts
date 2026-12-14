import type { NextRequest } from "next/server";
import { z } from "zod";
import { getFreeOverlayStoragePath } from "@/lib/booth/free-overlays";
import type { FrameColor, LayoutId } from "@/lib/booth/options";
import { apiError, apiOk } from "@/lib/server/http/response";
import { createSignedStorageUrl, getFramesBucket } from "@/lib/server/storage/supabase";

const querySchema = z.object({
  color: z.enum(["curtain-red", "ink", "cream", "sage", "mustard", "mauve"]),
  layout: z.enum(["1x3", "1x4", "2x2"]),
});

const FREE_OVERLAY_TTL_SECONDS = 3600;

export async function GET(request: NextRequest) {
  const parsed = querySchema.safeParse({
    color: request.nextUrl.searchParams.get("color"),
    layout: request.nextUrl.searchParams.get("layout"),
  });
  if (!parsed.success) {
    return apiError(400, "INVALID_QUERY", "Valid color and layout query parameters are required.");
  }

  const storagePath = getFreeOverlayStoragePath(
    parsed.data.color as FrameColor,
    parsed.data.layout as LayoutId,
  );

  try {
    const signed = await createSignedStorageUrl({
      bucket: getFramesBucket(),
      path: storagePath,
      expiresInSec: FREE_OVERLAY_TTL_SECONDS,
    });
    return apiOk(
      {
        overlayUrl: signed.signedUrl,
        expiresAt: signed.expiresAt,
        storagePath,
      },
      200,
    );
  } catch (error) {
    console.error("GET /api/free-overlays failed:", error);
    return apiError(503, "STORAGE_UNAVAILABLE", "Unable to load free frame overlay.");
  }
}
