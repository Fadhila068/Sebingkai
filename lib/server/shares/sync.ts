import { randomBytes } from "node:crypto";
import { getDb, type Database, type PhotoRow, type ShareRow } from "../db";
import { listPhotosBySessionId } from "../db/repositories/photos";
import { createShare, getShareBySessionId, moveShareToPhoto } from "../db/repositories/shares";

/**
 * Share-link bookkeeping shared by the share service and the photo upload flow
 * (kept apart so photos/service and shares/service don't import each other).
 */

export function generateShareSlug(): string {
  return randomBytes(9).toString("base64url");
}

/** The newest uploaded strip of a session: a retake uploads a new one (Q2, Q14). */
export async function getSessionStripPhoto(
  sessionId: string,
  db: Database,
): Promise<PhotoRow | null> {
  const list = await listPhotosBySessionId(sessionId, db);
  let latest: PhotoRow | null = null;
  for (const p of list) {
    if (p.kind !== "strip_png" || p.uploadedAt === null) continue;
    if (!latest || p.uploadedAt >= (latest.uploadedAt as Date)) latest = p;
  }
  return latest;
}

/**
 * One share per session (Q12), always pointing at the newest strip (Q14). When the
 * strip changes while it is on the Memory Wall, it goes back to review (Q15).
 */
export async function ensureSessionShare(
  sessionId: string,
  strip: PhotoRow,
  db: Database,
): Promise<ShareRow> {
  const existing = await getShareBySessionId(sessionId, db);
  if (!existing) {
    return createShare(
      {
        slug: generateShareSlug(),
        photoId: strip.id,
        tokenHash: null,
        expiresAt: strip.expiresAt,
        revokedAt: null,
        onWall: false,
        wallStatus: "pending",
        displayName: null,
        hostConsent: false,
        guestConsent: false,
      },
      db,
    );
  }
  if (existing.photoId === strip.id) return existing;

  const moved = await moveShareToPhoto(
    existing.id,
    strip.id,
    {
      expiresAt: strip.expiresAt,
      ...(existing.onWall ? { wallStatus: "pending" as const, approvedAt: null } : {}),
    },
    db,
  );
  return moved ?? existing;
}

/**
 * Called when a `strip_png` upload completes: the share link is created (or moved to
 * the new strip) automatically (Q12, Q15). Never fails the upload itself.
 */
export async function syncShareAfterStripUpload(
  sessionId: string,
  db: Database = getDb(),
): Promise<void> {
  const strip = await getSessionStripPhoto(sessionId, db);
  if (strip) await ensureSessionShare(sessionId, strip, db);
}

