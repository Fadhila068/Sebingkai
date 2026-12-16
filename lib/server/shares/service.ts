import { z } from "zod";
import type { ShareState, SharedStrip, WallItem } from "@/lib/api/types";
import { verifySessionToken } from "../auth/session-token";
import { getDb, type Database, type SessionRow, type ShareRow } from "../db";
import { getPhotoById } from "../db/repositories/photos";
import { getRoomByHostSessionId } from "../db/repositories/rooms";
import { getSessionById } from "../db/repositories/sessions";
import {
  getShareBySessionId,
  getShareBySlug,
  listApprovedWallRecords,
  updateShareById,
} from "../db/repositories/shares";
import { verifySessionCanAccessResults } from "../photos/service";
import { uuidSchema } from "../sessions/schemas";
import { authorizeSession, type ServiceResult } from "../sessions/service";
import { createSignedStorageUrl, getPhotosBucket, type SignedUrlResult } from "../storage/supabase";
import { ensureSessionShare, getSessionStripPhoto } from "./sync";

export { syncShareAfterStripUpload } from "./sync";

const SHARE_SIGNED_URL_TTL_SEC = 120;
const WALL_SIGNED_URL_TTL_SEC = 60;
/** Name under the strip on the Memory Wall (API_CONTRACT Q12). */
const DISPLAY_NAME_MAX = 20;

export interface ShareServiceDeps {
  db?: Database;
  now?: Date;
  createSignedDownloadUrl?: (params: {
    bucket: string;
    path: string;
    expiresInSec: number;
  }) => Promise<SignedUrlResult>;
}

const updateWallConsentSchema = z.object({
  onWall: z.boolean(),
  displayName: z
    .string()
    .trim()
    .max(DISPLAY_NAME_MAX, `Names can be up to ${DISPLAY_NAME_MAX} characters.`)
    .optional(),
});

/**
 * Public link `/s/{slug}` (API_CONTRACT §5: `GET /shares/{slug}` needs no auth).
 * The 72-bit random slug is what keeps the link unguessable.
 */
function buildShareUrl(slug: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/s/${slug}`;
}

function toShareState(row: ShareRow): ShareState {
  return {
    slug: row.slug,
    url: buildShareUrl(row.slug),
    onWall: row.onWall,
    wallStatus: row.onWall ? row.wallStatus : "off",
    ...(row.displayName ? { displayName: row.displayName } : {}),
  };
}

const NO_STRIP = {
  ok: false as const,
  status: 409,
  code: "NO_STRIP",
  message: "Your strip isn't saved yet, so there's nothing to share.",
};

/** `POST /sessions/{id}/share` → `ShareState`. Idempotent: one link per session (Q12). */
export async function createSessionShare(
  sessionId: string,
  bearerToken: string | null,
  deps: ShareServiceDeps = {},
): Promise<ServiceResult<ShareState>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const access = await verifySessionCanAccessResults(auth.session, db);
  if (!access.ok) return access;

  const now = deps.now ?? new Date();
  const stripPhoto = await getSessionStripPhoto(auth.session.id, db);
  if (!stripPhoto) return NO_STRIP;
  if (stripPhoto.expiresAt <= now) {
    return {
      ok: false,
      status: 410,
      code: "SHARE_EXPIRED",
      message: "This strip has passed its 30-day retention window.",
    };
  }

  let share = await ensureSessionShare(auth.session.id, stripPhoto, db);
  if (share.revokedAt !== null) {
    share = (await updateShareById(share.id, { revokedAt: null }, db)) ?? share;
  }
  return { ok: true, status: 200, data: toShareState(share) };
}

/** `GET /sessions/{id}/share` → `ShareState` (Q13): Keep polls it while `pending`. */
export async function getSessionShareState(
  sessionId: string,
  bearerToken: string | null,
  deps: ShareServiceDeps = {},
): Promise<ServiceResult<ShareState>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeHostOrGuestForShare(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const share = await getShareBySessionId(auth.session.id, db);
  if (!share || share.revokedAt !== null) {
    return {
      ok: false,
      status: 404,
      code: "SHARE_NOT_FOUND",
      message: "This session has no share link yet.",
    };
  }
  return { ok: true, status: 200, data: toShareState(share) };
}

export async function revokeSessionShare(
  sessionId: string,
  bearerToken: string | null,
  deps: ShareServiceDeps = {},
): Promise<ServiceResult<{ revoked: true; slug: string }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const existing = await getShareBySessionId(auth.session.id, db);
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
  ServiceResult<{ share: SharedStrip }>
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
      // A removed link looks the same as one that never existed.
      status: 404,
      code: "SHARE_NOT_FOUND",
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

  // Links made before public sharing (0001_share_tokens) still need their token.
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
      code: "SHARE_EXPIRED",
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
      share: {
        slug: share.slug,
        imageUrl: signed.signedUrl,
        ...(session.caption ? { caption: session.caption } : {}),
        createdAt: share.createdAt.toISOString(),
        expiresAt: (share.expiresAt ?? photo.expiresAt).toISOString(),
      },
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

/**
 * `PATCH /sessions/{id}/share` → `ShareState`. Turning the wall on (again) or changing
 * the name while on it sends the strip back to review (Q12). In Together, host and
 * guest each give their own consent; the strip only goes up with both.
 */
export async function updateSessionWallConsent(
  sessionId: string,
  bearerToken: string | null,
  rawBody: unknown,
  deps: ShareServiceDeps = {},
): Promise<ServiceResult<ShareState>> {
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
      message: parsed.error.issues[0]?.message ?? "Invalid Memory Wall consent payload.",
    };
  }

  const stripPhoto = await getSessionStripPhoto(auth.session.id, db);
  if (!stripPhoto) return NO_STRIP;

  const existing = await ensureSessionShare(auth.session.id, stripPhoto, db);
  const now = deps.now ?? new Date();
  if (existing.revokedAt !== null || (existing.expiresAt && existing.expiresAt <= now)) {
    return {
      ok: false,
      status: 410,
      code: "SHARE_EXPIRED",
      message: "Cannot update Memory Wall consent for a revoked or expired share.",
    };
  }

  const nextHostConsent = auth.role === "host" ? parsed.data.onWall : existing.hostConsent;
  const nextGuestConsent = auth.role === "guest" ? parsed.data.onWall : existing.guestConsent;
  const nextOnWall =
    auth.session.mode === "together" ? nextHostConsent && nextGuestConsent : nextHostConsent;

  const nextDisplayName =
    auth.role === "host" && parsed.data.displayName !== undefined
      ? parsed.data.displayName || null
      : existing.displayName;
  const needsReview =
    nextOnWall && (!existing.onWall || nextDisplayName !== existing.displayName);

  const updated = await updateShareById(
    existing.id,
    {
      hostConsent: nextHostConsent,
      guestConsent: nextGuestConsent,
      onWall: nextOnWall,
      displayName: nextDisplayName,
      ...(needsReview ? { wallStatus: "pending" as const, approvedAt: null } : {}),
    },
    db,
  );

  return { ok: true, status: 200, data: toShareState(updated ?? existing) };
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
