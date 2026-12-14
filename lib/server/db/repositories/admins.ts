import { count, eq } from "drizzle-orm";
import { admins, getDb, type AdminRow, type Database } from "../index";

export async function getAdminById(
  id: string,
  db: Database = getDb(),
): Promise<AdminRow | null> {
  const rows = await db.select().from(admins).where(eq(admins.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getAdminByEmail(
  email: string,
  db: Database = getDb(),
): Promise<AdminRow | null> {
  const normalized = email.trim().toLowerCase();
  const rows = await db.select().from(admins).where(eq(admins.email, normalized)).limit(1);
  return rows[0] ?? null;
}

export async function countAdmins(db: Database = getDb()): Promise<number> {
  const [row] = await db.select({ total: count() }).from(admins);
  return Number(row?.total ?? 0);
}

export async function createAdmin(
  email: string,
  passwordHash: string,
  db: Database = getDb(),
): Promise<AdminRow> {
  const normalized = email.trim().toLowerCase();
  const [row] = await db
    .insert(admins)
    .values({ email: normalized, passwordHash })
    .returning();
  return row;
}

export async function upsertAdmin(
  email: string,
  passwordHash: string,
  db: Database = getDb(),
): Promise<AdminRow> {
  const normalized = email.trim().toLowerCase();
  const [row] = await db
    .insert(admins)
    .values({ email: normalized, passwordHash })
    .onConflictDoUpdate({
      target: admins.email,
      set: { passwordHash },
    })
    .returning();
  return row;
}
