import { and, desc, eq, gt, isNull, ne, or } from "drizzle-orm";
import {
  getDb,
  photos,
  sessions,
  shares,
  type Database,
  type NewShareRow,
  type PhotoRow,
  type SessionRow,
  type ShareRow,
} from "../index";

export interface ApprovedWallRecord {
  share: ShareRow;
  photo: PhotoRow;
  session: SessionRow;
}

export async function createShare(data: NewShareRow, db: Database = getDb()): Promise<ShareRow> {
  const [row] = await db.insert(shares).values(data).returning();
  return row;
}

export async function getShareBySlug(
  slug: string,
  db: Database = getDb(),
): Promise<ShareRow | null> {
  const rows = await db.select().from(shares).where(eq(shares.slug, slug)).limit(1);
  return rows[0] ?? null;
}

export async function getShareByPhotoId(
  photoId: string,
  db: Database = getDb(),
): Promise<ShareRow | null> {
  const rows = await db.select().from(shares).where(eq(shares.photoId, photoId)).limit(1);
  return rows[0] ?? null;
}

export async function updateShareById(
  id: string,
  patch: Partial<Omit<NewShareRow, "id" | "slug" | "photoId" | "createdAt">>,
  db: Database = getDb(),
): Promise<ShareRow | null> {
  const rows = await db.update(shares).set(patch).where(eq(shares.id, id)).returning();
  return rows[0] ?? null;
}

export async function listApprovedWallRecords(
  limit = 12,
  now: Date = new Date(),
  db: Database = getDb(),
): Promise<ApprovedWallRecord[]> {
  const rows = await db
    .select({
      share: shares,
      photo: photos,
      session: sessions,
    })
    .from(shares)
    .innerJoin(photos, eq(shares.photoId, photos.id))
    .innerJoin(sessions, eq(photos.sessionId, sessions.id))
    .where(
      and(
        eq(shares.onWall, true),
        eq(shares.wallStatus, "approved"),
        isNull(shares.revokedAt),
        or(isNull(shares.expiresAt), gt(shares.expiresAt, now)),
        gt(photos.expiresAt, now),
        or(
          ne(sessions.mode, "together"),
          and(eq(shares.hostConsent, true), eq(shares.guestConsent, true)),
        ),
      ),
    )
    .orderBy(desc(shares.approvedAt), desc(shares.createdAt))
    .limit(limit);

  return rows.filter((r) => r.photo.uploadedAt !== null);
}

export async function getShareById(
  id: string,
  db: Database = getDb(),
): Promise<ShareRow | null> {
  const rows = await db.select().from(shares).where(eq(shares.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function listModerationWallRecords(
  status: ShareRow["wallStatus"] = "pending",
  limit = 50,
  now: Date = new Date(),
  db: Database = getDb(),
): Promise<ApprovedWallRecord[]> {
  const rows = await db
    .select({
      share: shares,
      photo: photos,
      session: sessions,
    })
    .from(shares)
    .innerJoin(photos, eq(shares.photoId, photos.id))
    .innerJoin(sessions, eq(photos.sessionId, sessions.id))
    .where(
      and(
        eq(shares.onWall, true),
        eq(shares.wallStatus, status),
        isNull(shares.revokedAt),
        or(isNull(shares.expiresAt), gt(shares.expiresAt, now)),
        gt(photos.expiresAt, now),
        or(
          ne(sessions.mode, "together"),
          and(eq(shares.hostConsent, true), eq(shares.guestConsent, true)),
        ),
      ),
    )
    .orderBy(desc(shares.createdAt))
    .limit(limit);

  return rows.filter((r) => r.photo.uploadedAt !== null);
}

export async function listModerationShares(
  status: ShareRow["wallStatus"] = "pending",
  db: Database = getDb(),
): Promise<ShareRow[]> {
  return db
    .select()
    .from(shares)
    .where(and(eq(shares.onWall, true), eq(shares.wallStatus, status), isNull(shares.revokedAt)))
    .orderBy(desc(shares.createdAt));
}

/** The share of a session (one link per session, API_CONTRACT Q12), whichever strip it points at. */
export async function getShareBySessionId(
  sessionId: string,
  db: Database = getDb(),
): Promise<ShareRow | null> {
  const rows = await db
    .select({ share: shares })
    .from(shares)
    .innerJoin(photos, eq(shares.photoId, photos.id))
    .where(eq(photos.sessionId, sessionId))
    .orderBy(desc(shares.createdAt))
    .limit(1);
  return rows[0]?.share ?? null;
}

/** Points a share at another strip of the same session (after a retake, Q14/Q15). */
export async function moveShareToPhoto(
  id: string,
  photoId: string,
  patch: Partial<Omit<NewShareRow, "id" | "slug" | "photoId" | "createdAt">>,
  db: Database = getDb(),
): Promise<ShareRow | null> {
  const rows = await db
    .update(shares)
    .set({ ...patch, photoId })
    .where(eq(shares.id, id))
    .returning();
  return rows[0] ?? null;
}
