import { asc, eq, lte } from "drizzle-orm";
import { getDb, photos, type Database, type NewPhotoRow, type PhotoRow } from "../index";

export async function createPhoto(data: NewPhotoRow, db: Database = getDb()): Promise<PhotoRow> {
  const [row] = await db.insert(photos).values(data).returning();
  return row;
}

export async function getPhotoById(
  id: string,
  db: Database = getDb(),
): Promise<PhotoRow | null> {
  const rows = await db.select().from(photos).where(eq(photos.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function listPhotosBySessionId(
  sessionId: string,
  db: Database = getDb(),
): Promise<PhotoRow[]> {
  return db
    .select()
    .from(photos)
    .where(eq(photos.sessionId, sessionId))
    .orderBy(asc(photos.createdAt));
}

export async function updatePhotoById(
  id: string,
  patch: Partial<Omit<NewPhotoRow, "id" | "sessionId" | "createdAt">>,
  db: Database = getDb(),
): Promise<PhotoRow | null> {
  const rows = await db.update(photos).set(patch).where(eq(photos.id, id)).returning();
  return rows[0] ?? null;
}

export async function listExpiredPhotos(
  cutoff: Date = new Date(),
  db: Database = getDb(),
): Promise<PhotoRow[]> {
  return db.select().from(photos).where(lte(photos.expiresAt, cutoff));
}

export async function deletePhotoById(
  id: string,
  db: Database = getDb(),
): Promise<boolean> {
  const rows = await db.delete(photos).where(eq(photos.id, id)).returning({ id: photos.id });
  return rows.length > 0;
}
