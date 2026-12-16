import { and, asc, count, eq } from "drizzle-orm";
import { frames, sessions, type FrameRow, type NewFrameRow, getDb, type Database } from "../index";

export interface FrameListFilter {
  tier?: "free" | "premium";
  category?: "classic" | "seasonal" | "celebration";
}

export async function listPublishedFrames(
  filter: FrameListFilter = {},
  db: Database = getDb(),
): Promise<FrameRow[]> {
  const conditions = [eq(frames.published, true)];
  if (filter.tier) conditions.push(eq(frames.tier, filter.tier));
  if (filter.category) conditions.push(eq(frames.category, filter.category));

  return db
    .select()
    .from(frames)
    .where(and(...conditions))
    .orderBy(asc(frames.createdAt), asc(frames.slug));
}

export async function getPublishedFrameBySlug(
  slug: string,
  db: Database = getDb(),
): Promise<FrameRow | null> {
  const rows = await db
    .select()
    .from(frames)
    .where(and(eq(frames.slug, slug), eq(frames.published, true)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getFrameBySlug(slug: string, db: Database = getDb()): Promise<FrameRow | null> {
  const rows = await db.select().from(frames).where(eq(frames.slug, slug)).limit(1);
  return rows[0] ?? null;
}

export async function getFrameById(id: string, db: Database = getDb()): Promise<FrameRow | null> {
  const rows = await db.select().from(frames).where(eq(frames.id, id)).limit(1);
  return rows[0] ?? null;
}

/**
 * Looks a frame up by the id the API exposes. The frontend (and API_CONTRACT §1)
 * identifies frames by a kebab-case id such as "retro-film", stored here as `slug`;
 * the database UUID is still accepted so older links keep working.
 */
export async function getFrameByPublicId(id: string, db: Database = getDb()): Promise<FrameRow | null> {
  const bySlug = await getFrameBySlug(id, db);
  if (bySlug) return bySlug;
  return UUID_RE.test(id) ? getFrameById(id, db) : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listAllFramesAdmin(db: Database = getDb()): Promise<FrameRow[]> {
  return db.select().from(frames).orderBy(asc(frames.createdAt), asc(frames.slug));
}

export async function upsertFrameBySlug(
  data: NewFrameRow,
  db: Database = getDb(),
): Promise<FrameRow> {
  const [row] = await db
    .insert(frames)
    .values(data)
    .onConflictDoUpdate({
      target: frames.slug,
      set: {
        name: data.name,
        category: data.category,
        tag: data.tag ?? null,
        tier: data.tier,
        booth: data.booth ?? "premium",
        layout: data.layout,
        slots: data.slots,
        captionStyle: data.captionStyle ?? null,
        description: data.description ?? null,
        overlayPath: data.overlayPath ?? null,
        thumbnailPath: data.thumbnailPath ?? null,
        published: data.published ?? false,
      },
    })
    .returning();
  return row;
}

export async function updateFrameById(
  id: string,
  patch: Partial<NewFrameRow>,
  db: Database = getDb(),
): Promise<FrameRow | null> {
  const rows = await db.update(frames).set(patch).where(eq(frames.id, id)).returning();
  return rows[0] ?? null;
}

export async function createFrame(
  data: NewFrameRow,
  db: Database = getDb(),
): Promise<FrameRow> {
  const [row] = await db.insert(frames).values(data).returning();
  return row;
}

export async function deleteFrameById(
  id: string,
  db: Database = getDb(),
): Promise<boolean> {
  const rows = await db.delete(frames).where(eq(frames.id, id)).returning({ id: frames.id });
  return rows.length > 0;
}

export async function countSessionsUsingFrame(
  frameId: string,
  db: Database = getDb(),
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(sessions)
    .where(eq(sessions.frameId, frameId));
  return Number(row?.total ?? 0);
}
