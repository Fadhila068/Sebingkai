import { z } from "zod";
import { getDb, type Database, type ShareRow } from "../db";
import { getPhotoById } from "../db/repositories/photos";
import { getSessionById } from "../db/repositories/sessions";
import {
  getShareById,
  listModerationWallRecords,
  updateShareById,
} from "../db/repositories/shares";
import { uuidSchema } from "../sessions/schemas";
import type { ServiceResult } from "../sessions/service";
import { createSignedStorageUrl, getPhotosBucket, type SignedUrlResult } from "../storage/supabase";

const ADMIN_WALL_SIGNED_URL_TTL_SEC = 60;

export interface AdminWallItemDto {
  id: string;
  slug: string;
  imageUrl: string;
  caption: string;
  displayName: string | null;
  mode: "single" | "together";
  wallStatus: ShareRow["wallStatus"];
  hostConsent: boolean;
  guestConsent: boolean;
  approvedAt: string | null;
  createdAt: string;
}

export interface AdminWallDeps {
  db?: Database;
  now?: Date;
  createSignedDownloadUrl?: (params: {
    bucket: string;
    path: string;
    expiresInSec: number;
  }) => Promise<SignedUrlResult>;
}

const listWallQuerySchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).default("pending"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const moderateWallBodySchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

export async function listAdminWallQueue(
  query: { status?: string | null; limit?: string | null },
  deps: AdminWallDeps = {},
): Promise<ServiceResult<{ items: AdminWallItemDto[] }>> {
  const parsed = listWallQuerySchema.safeParse({
    status: query.status ?? undefined,
    limit: query.limit ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid status or limit query parameter.",
    };
  }

  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const records = await listModerationWallRecords(
    parsed.data.status,
    parsed.data.limit,
    now,
    db,
  );

  const signFn = deps.createSignedDownloadUrl ?? createSignedStorageUrl;
  const bucket = getPhotosBucket();
  const items: AdminWallItemDto[] = [];

  for (const r of records) {
    if (
      r.session.mode === "together" &&
      (!r.share.hostConsent || !r.share.guestConsent)
    ) {
      continue;
    }

    let imageUrl = "";
    try {
      const signed = await signFn({
        bucket,
        path: r.photo.storagePath,
        expiresInSec: ADMIN_WALL_SIGNED_URL_TTL_SEC,
      });
      imageUrl = signed.signedUrl;
    } catch {
      imageUrl = "";
    }

    items.push({
      id: r.share.id,
      slug: r.share.slug,
      imageUrl,
      caption: r.session.caption,
      displayName: r.share.displayName ?? null,
      mode: r.session.mode,
      wallStatus: r.share.wallStatus,
      hostConsent: r.share.hostConsent,
      guestConsent: r.share.guestConsent,
      approvedAt: r.share.approvedAt ? r.share.approvedAt.toISOString() : null,
      createdAt: r.share.createdAt.toISOString(),
    });
  }

  return {
    ok: true,
    status: 200,
    data: { items },
  };
}

export async function moderateAdminWallItem(
  shareId: string,
  rawBody: unknown,
  deps: AdminWallDeps = {},
): Promise<ServiceResult<{ item: AdminWallItemDto }>> {
  if (!uuidSchema.safeParse(shareId).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SHARE_ID",
      message: "Invalid share ID format.",
    };
  }

  const parsed = moderateWallBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: 'status must be "approved" or "rejected".',
    };
  }

  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const share = await getShareById(shareId, db);
  if (!share) {
    return {
      ok: false,
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "Memory Wall item not found.",
    };
  }

  if (share.revokedAt !== null || (share.expiresAt && share.expiresAt <= now)) {
    return {
      ok: false,
      status: 410,
      code: "SHARE_REVOKED",
      message: "Cannot moderate a revoked or expired share.",
    };
  }

  const photo = await getPhotoById(share.photoId, db);
  if (!photo || !photo.uploadedAt || photo.expiresAt <= now) {
    return {
      ok: false,
      status: 410,
      code: "PHOTO_EXPIRED",
      message: "Photo is no longer available.",
    };
  }

  const session = await getSessionById(photo.sessionId, db);
  if (!session) {
    return {
      ok: false,
      status: 404,
      code: "SESSION_NOT_FOUND",
      message: "Associated session not found.",
    };
  }

  if (parsed.data.status === "approved") {
    if (!share.onWall) {
      return {
        ok: false,
        status: 409,
        code: "WALL_CONSENT_REQUIRED",
        message: "Cannot approve an item that has not opted into the Memory Wall.",
      };
    }
    if (session.mode === "together" && (!share.hostConsent || !share.guestConsent)) {
      return {
        ok: false,
        status: 409,
        code: "TOGETHER_CONSENT_REQUIRED",
        message: "Both host and guest consent are required for Together Memory Wall items.",
      };
    }
  }

  const nextApprovedAt = parsed.data.status === "approved" ? now : null;
  const updated =
    (await updateShareById(
      share.id,
      {
        wallStatus: parsed.data.status,
        approvedAt: nextApprovedAt,
      },
      db,
    )) ?? share;

  return {
    ok: true,
    status: 200,
    data: {
      item: {
        id: updated.id,
        slug: updated.slug,
        imageUrl: "",
        caption: session.caption,
        displayName: updated.displayName ?? null,
        mode: session.mode,
        wallStatus: updated.wallStatus,
        hostConsent: updated.hostConsent,
        guestConsent: updated.guestConsent,
        approvedAt: updated.approvedAt ? updated.approvedAt.toISOString() : null,
        createdAt: updated.createdAt.toISOString(),
      },
    },
  };
}
