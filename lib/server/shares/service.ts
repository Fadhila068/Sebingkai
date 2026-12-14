import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { WallItem } from "@/lib/api/types";
import { hashSessionToken, verifySessionToken } from "../auth/session-token";
import { getDb, type Database, type PhotoRow, type SessionRow } from "../db";
import { getPhotoById, listPhotosBySessionId } from "../db/repositories/photos";
import { getRoomByHostSessionId } from "../db/repositories/rooms";
import { getSessionById } from "../db/repositories/sessions";
import {
  createShare,
  getShareByPhotoId,
  getShareBySlug,
  listApprovedWallRecords,
  updateShareById,
} from "../db/repositories/shares";
import { verifySessionCanAccessResults } from "../photos/service";
import { uuidSchema } from "../sessions/schemas";
import { authorizeSession, type ServiceResult } from "../sessions/service";
import { createSignedStorageUrl, getPhotosBucket, type SignedUrlResult } from "../storage/supabase";

const SHARE_TTL_DAYS = 30;
const SHARE_SIGNED_URL_TTL_SEC = 120;
const WALL_SIGNED_URL_TTL_SEC = 60;

export interface ShareServiceDeps {
  db?: Database;
  now?: Date;
  createSignedDownloadUrl?: (params: {
    bucket: string;
    path: string;
    expiresInSec: number;
  }) => Promise<SignedUrlResult>;
}

const createShareBodySchema = z
  .object({
    expiresInHours: z.number().int().min(1).max(SHARE_TTL_DAYS * 24).optional(),
    displayName: z.string().trim().max(30).optional(),
  })
  .optional();

const updateWallConsentSchema = z.object({
  onWall: z.boolean(),
  displayName: z.string().trim().max(30).optional(),
});

function generateShareSlug(): string {
  return randomBytes(9).toString("base64url");
}

function generateShareToken(): string {
  return randomBytes(32).toString("base64url");
}

function buildShareUrl(slug: string, token: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/s/${slug}?t=${encodeURIComponent(token)}`;
}

async function getSessionStripPhoto(
  sessionId: string,
  db: Database,
): Promise<PhotoRow | null> {
  const list = await listPhotosBySessionId(sessionId, db);
  return list.find((p) => p.kind === "strip_png" && p.uploadedAt !== null) ?? null;
}

export async function createSessionShare(
  sessionId: string,
  bearerToken: string | null,
  rawBody: unknown = undefined,
  deps: ShareServiceDeps = {},
): Promise<ServiceResult<{ slug: string; url: string; shareToken: string; expiresAt: string }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const access = await verifySessionCanAccessResults(auth.session, db);
  if (!access.ok) return access;

  const parsedBody = createShareBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid share request payload.",
    };
  }

  const now = deps.now ?? new Date();
  const stripPhoto = await getSessionStripPhoto(auth.session.id, db);
  if (!stripPhoto) {
    return {
      ok: false,
      status: 400,
      code: "PHOTO_NOT_READY",
      message: "Upload the strip PNG before creating a share link.",
    };
  }
  if (stripPhoto.expiresAt <= now) {
    return {
      ok: false,
      status: 410,
      code: "PHOTO_EXPIRED",
      message: "This strip has passed its 30-day retention window.",
    };
  }

  const ttlMs = parsedBody.data?.expiresInHours
    ? parsedBody.data.expiresInHours * 60 * 60 * 1000
    : SHARE_TTL_DAYS * 24 * 60 * 60 * 1000;
  const requestedExpiry = new Date(now.getTime() + ttlMs);
  const expiresAt =
    requestedExpiry <= stripPhoto.expiresAt ? requestedExpiry : stripPhoto.expiresAt;

  const shareToken = generateShareToken();
  const tokenHash = hashSessionToken(shareToken);

  const existing = await getShareByPhotoId(stripPhoto.id, db);
  if (existing) {
    const updated = await updateShareById(
      existing.id,
      {
        tokenHash,
        expiresAt,
        revokedAt: null,
        ...(parsedBody.data?.displayName !== undefined
          ? { displayName: parsedBody.data.displayName || null }
          : {}),
      },
      db,
    );
    const slug = updated?.slug ?? existing.slug;
    return {
      ok: true,
      status: 201,
      data: {
        slug,
        url: buildShareUrl(slug, shareToken),
        shareToken,
        expiresAt: expiresAt.toISOString(),
      },
    };
  }

  const slug = generateShareSlug();
  const created = await createShare(
    {
      slug,
      photoId: stripPhoto.id,
      tokenHash,
      expiresAt,
      revokedAt: null,
      onWall: false,
      wallStatus: "pending",
      displayName: parsedBody.data?.displayName || null,
      hostConsent: false,
      guestConsent: false,
    },
    db,
  );

  return {
    ok: true,
    status: 201,
    data: {
      slug: created.slug,
      url: buildShareUrl(created.slug, shareToken),
      shareToken,
      expiresAt: expiresAt.toISOString(),
    },
  };
}

export async function revokeSessionShare(
  sessionId: string,
  bearerToken: string | null,
  deps: ShareServiceDeps = {},
): Promise<ServiceResult<{ revoked: true; slug: string }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const stripPhoto = await getSessionStripPhoto(auth.session.id, db);
  if (!stripPhoto) {
    return {
      ok: false,
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "No share link exists for this session.",
    };
  }

  const existing = await getShareByPhotoId(stripPhoto.id, db);
  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "No share link exists for this session.",
    };
  }

  const now = deps.now ?? new Date();
  await updateShareById(
    existing.id,
    {
      revokedAt: now,
      onWall: false,
      hostConsent: false,
    },
    db,
  );

  return {
    ok: true,
    status: 200,
    data: { revoked: true, slug: existing.slug },
  };
}

export async function getPublicShareBySlug(
  slug: string,
  shareToken: string | null,
  deps: ShareServiceDeps = {},
): Promise<
  ServiceResult<{
    slug: string;
    imageUrl: string;
    caption: string;
    createdAt: string;
    expiresAt: string | null;
  }>
> {
  if (!slug || slug.length > 64) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SLUG",
      message: "Invalid share slug.",
    };
  }

  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const share = await getShareBySlug(slug, db);
  if (!share) {
    return {
      ok: false,
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "Share link not found.",
    };
  }

  if (share.revokedAt !== null) {
    return {
      ok: false,
      status: 410,
      code: "SHARE_REVOKED",
      message: "This share link has been revoked.",
    };
  }

  if (share.expiresAt && share.expiresAt <= now) {
    return {
      ok: false,
      status: 410,
      code: "SHARE_EXPIRED",
      message: "This share link has expired.",
    };
  }

  if (share.tokenHash) {
    if (!shareToken) {
      return {
        ok: false,
        status: 401,
        code: "SHARE_TOKEN_REQUIRED",
        message: "A valid share token is required to view this strip.",
      };
    }
    if (!verifySessionToken(shareToken, share.tokenHash)) {
      return {
        ok: false,
        status: 403,
        code: "INVALID_SHARE_TOKEN",
        message: "Invalid share token.",
      };
    }
  }

  const photo = await getPhotoById(share.photoId, db);
  if (!photo || !photo.uploadedAt) {
    return {
      ok: false,
      status: 404,
      code: "PHOTO_NOT_READY",
      message: "Shared photo is not available.",
    };
  }
  if (photo.expiresAt <= now) {
    return {
      ok: false,
      status: 410,
      code: "PHOTO_EXPIRED",
      message: "This shared photo has passed its 30-day retention window.",
    };
  }

  const session = await getSessionById(photo.sessionId, db);
  if (!session) {
    return {
      ok: false,
      status: 404,
      code: "SESSION_NOT_FOUND",
      message: "Session not found.",
    };
  }

  const access = await verifySessionCanAccessResults(session, db);
  if (!access.ok) return access;

  const signFn = deps.createSignedDownloadUrl ?? createSignedStorageUrl;
  let signed: SignedUrlResult;
  try {
    signed = await signFn({
      bucket: getPhotosBucket(),
      path: photo.storagePath,
      expiresInSec: SHARE_SIGNED_URL_TTL_SEC,
    });
  } catch {
    return {
      ok: false,
      status: 503,
      code: "STORAGE_UNAVAILABLE",
      message: "Unable to generate signed URL for shared photo.",
    };
  }

  return {
    ok: true,
    status: 200,
    data: {
      slug: share.slug,
      imageUrl: signed.signedUrl,
      caption: session.caption,
      createdAt: share.createdAt.toISOString(),
      expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
    },
  };
}

async function authorizeHostOrGuestForShare(
  sessionId: string,
  bearerToken: string | null,
  db: Database,
): Promise<
  | { ok: true; role: "host" | "guest"; session: SessionRow }
  | { ok: false; status: number; code: string; message: string }
> {
  if (!uuidSchema.safeParse(sessionId).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SESSION_ID",
      message: "Invalid session ID format.",
    };
  }
  if (!bearerToken) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Missing or malformed Authorization Bearer token.",
    };
  }

  const session = await getSessionById(sessionId, db);
  if (!session) {
    return {
      ok: false,
      status: 404,
      code: "SESSION_NOT_FOUND",
      message: "Session not found.",
    };
  }

  if (verifySessionToken(bearerToken, session.sessionTokenHash)) {
    return { ok: true, role: "host", session };
  }

  if (session.mode === "together") {
    const room = await getRoomByHostSessionId(session.id, db);
    if (
      room &&
      room.guestTokenHash &&
      room.status !== "expired" &&
      verifySessionToken(bearerToken, room.guestTokenHash)
    ) {
      return { ok: true, role: "guest", session };
    }
  }

  return {
    ok: false,
    status: 403,
    code: "FORBIDDEN",
    message: "You do not have permission to update Memory Wall consent for this session.",
  };
}

export async function updateSessionWallConsent(
  sessionId: string,
  bearerToken: string | null,
  rawBody: unknown,
  deps: ShareServiceDeps = {},
): Promise<
  ServiceResult<{
    slug: string;
    onWall: boolean;
    wallStatus: "pending" | "approved" | "rejected";
    hostConsent: boolean;
    guestConsent: boolean;
  }>
> {
  const db = deps.db ?? getDb();
  const auth = await authorizeHostOrGuestForShare(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const access = await verifySessionCanAccessResults(auth.session, db);
  if (!access.ok) return access;

  const parsed = updateWallConsentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid Memory Wall consent payload.",
    };
  }

  const stripPhoto = await getSessionStripPhoto(auth.session.id, db);
  if (!stripPhoto) {
    return {
      ok: false,
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "Create a share link before updating Memory Wall consent.",
    };
  }

  const existing = await getShareByPhotoId(stripPhoto.id, db);
  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "Create a share link before updating Memory Wall consent.",
    };
  }

  const now = deps.now ?? new Date();
  if (existing.revokedAt !== null || (existing.expiresAt && existing.expiresAt <= now)) {
    return {
      ok: false,
      status: 410,
      code: "SHARE_REVOKED",
      message: "Cannot update Memory Wall consent for a revoked or expired share.",
    };
  }

  const nextHostConsent = auth.role === "host" ? parsed.data.onWall : existing.hostConsent;
  const nextGuestConsent = auth.role === "guest" ? parsed.data.onWall : existing.guestConsent;

  const nextOnWall =
    auth.session.mode === "together"
      ? nextHostConsent && nextGuestConsent
      : nextHostConsent;

  const updated = await updateShareById(
    existing.id,
    {
      hostConsent: nextHostConsent,
      guestConsent: nextGuestConsent,
      onWall: nextOnWall,
      ...(auth.role === "host" && parsed.data.displayName !== undefined
        ? { displayName: parsed.data.displayName || null }
        : {}),
    },
    db,
  );

  const finalRow = updated ?? existing;
  return {
    ok: true,
    status: 200,
    data: {
      slug: finalRow.slug,
      onWall: finalRow.onWall,
      wallStatus: finalRow.wallStatus,
      hostConsent: finalRow.hostConsent,
      guestConsent: finalRow.guestConsent,
    },
  };
}

export async function listPublicWallItems(
  rawLimit: string | number | null | undefined,
  deps: ShareServiceDeps = {},
): Promise<ServiceResult<{ items: WallItem[] }>> {
  const limitNum =
    rawLimit === undefined || rawLimit === null || rawLimit === ""
      ? 12
      : Number(rawLimit);

  if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 50) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_LIMIT",
      message: "limit must be an integer between 1 and 50.",
    };
  }

  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const records = await listApprovedWallRecords(limitNum, now, db);
  const signFn = deps.createSignedDownloadUrl ?? createSignedStorageUrl;
  const bucket = getPhotosBucket();

  const items: WallItem[] = [];
  for (const record of records) {
    // Double-check Together dual consent at service boundary
    if (
      record.session.mode === "together" &&
      (!record.share.hostConsent || !record.share.guestConsent)
    ) {
      continue;
    }

    try {
      const signed = await signFn({
        bucket,
        path: record.photo.storagePath,
        expiresInSec: WALL_SIGNED_URL_TTL_SEC,
      });

      items.push({
        id: record.share.id,
        imageUrl: signed.signedUrl,
        caption: record.session.caption || record.share.displayName || "",
        ...(record.share.displayName ? { handle: record.share.displayName } : {}),
        approvedAt: (record.share.approvedAt ?? record.share.createdAt).toISOString(),
      });
    } catch {
      // Skip items whose storage signing fails rather than crashing the entire wall
      continue;
    }
  }

  return {
    ok: true,
    status: 200,
    data: { items },
  };
}
