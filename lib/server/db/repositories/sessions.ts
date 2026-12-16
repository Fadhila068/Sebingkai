import { eq } from "drizzle-orm";
import { getDb, sessions, type Database, type NewSessionRow, type SessionRow } from "../index";

export async function createSession(
  data: NewSessionRow,
  db: Database = getDb(),
): Promise<SessionRow> {
  const [row] = await db.insert(sessions).values(data).returning();
  return row;
}

export async function getSessionById(
  id: string,
  db: Database = getDb(),
): Promise<SessionRow | null> {
  const rows = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function updateSessionById(
  id: string,
  patch: Partial<Omit<NewSessionRow, "id" | "createdAt">>,
  db: Database = getDb(),
): Promise<SessionRow | null> {
  const rows = await db.update(sessions).set(patch).where(eq(sessions.id, id)).returning();
  return rows[0] ?? null;
}
