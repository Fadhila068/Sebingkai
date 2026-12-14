import { createHash, timingSafeEqual } from "node:crypto";
import { and, eq, inArray, lte, notExists } from "drizzle-orm";
import { getDb, rooms, sessions, transactions, type Database } from "../db";
import { deletePhotoById, listExpiredPhotos } from "../db/repositories/photos";
import { getSessionById } from "../db/repositories/sessions";
import { getTransactionsBySessionId } from "../db/repositories/transactions";
import { getPhotosBucket, removeStorageObjects } from "../storage/supabase";

export interface CleanupResult {
  deletedPhotos: number;
  skippedPhotos: number;
  expiredTransactions: number;
  expiredRooms: number;
  expiredSessions: number;
}

export interface CleanupDeps {
  db?: Database;
  now?: Date;
  removeStorageFiles?: (params: { bucket: string; paths: string[] }) => Promise<void>;
  expirePendingTransactions?: (now: Date, db: Database) => Promise<number>;
  expireRooms?: (now: Date, db: Database) => Promise<number>;
  expireStaleSessions?: (cutoff: Date, db: Database) => Promise<number>;
}

export function verifyCronSecret(request: Request, overrideSecret?: string): boolean {
  const expected = overrideSecret ?? process.env.CRON_SECRET?.trim();
  if (!expected) return false;

  const auth = request.headers.get("authorization");
  if (!auth) return false;
  const match = /^Bearer\s+(\S+)$/i.exec(auth.trim());
  const provided = match?.[1];
  if (!provided) return false;

  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

async function defaultExpirePendingTransactions(now: Date, db: Database): Promise<number> {
  const updated = await db
    .update(transactions)
    .set({ status: "expired" })
    .where(and(eq(transactions.status, "pending"), lte(transactions.qrisExpiredAt, now)))
    .returning({ id: transactions.id });
  return updated.length;
}

async function defaultExpireRooms(now: Date, db: Database): Promise<number> {
  const updated = await db
    .update(rooms)
    .set({ status: "expired" })
    .where(
      and(
        inArray(rooms.status, ["waiting", "ready", "active"]),
        lte(rooms.expiresAt, now),
      ),
    )
    .returning({ id: rooms.id });
  return updated.length;
}

async function defaultExpireStaleSessions(cutoff: Date, db: Database): Promise<number> {
  const updated = await db
    .update(sessions)
    .set({ status: "expired" })
    .where(
      and(
        inArray(sessions.status, ["draft", "awaiting_payment"]),
        lte(sessions.createdAt, cutoff),
        notExists(
          db
            .select({ id: transactions.id })
            .from(transactions)
            .where(
              and(
                eq(transactions.sessionId, sessions.id),
                inArray(transactions.status, ["pending", "paid"]),
              ),
            ),
        ),
      ),
    )
    .returning({ id: sessions.id });
  return updated.length;
}

export async function runCleanupJob(deps: CleanupDeps = {}): Promise<CleanupResult> {
  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const staleSessionCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  // 1. Mark expired QRIS transactions, Together rooms, and stale unpaid sessions first
  const expiredTransactions = await (deps.expirePendingTransactions ?? defaultExpirePendingTransactions)(
    now,
    db,
  );
  const expiredRooms = await (deps.expireRooms ?? defaultExpireRooms)(now, db);
  const expiredSessions = await (deps.expireStaleSessions ?? defaultExpireStaleSessions)(
    staleSessionCutoff,
    db,
  );

  // 2. Delete expired photos (> 30 days) that are no longer needed by active sessions or pending payments
  const expiredPhotoRows = await listExpiredPhotos(now, db);
  const pathsToDelete: string[] = [];
  const idsToDelete: string[] = [];
  let skippedPhotos = 0;

  for (const photo of expiredPhotoRows) {
    const session = await getSessionById(photo.sessionId, db);
    if (session && (session.status === "active" || session.status === "awaiting_payment")) {
      skippedPhotos += 1;
      continue;
    }
    const txs = await getTransactionsBySessionId(photo.sessionId, db);
    if (txs.some((t) => t.status === "pending")) {
      skippedPhotos += 1;
      continue;
    }
    pathsToDelete.push(photo.storagePath);
    idsToDelete.push(photo.id);
  }

  if (pathsToDelete.length > 0) {
    const removeFn = deps.removeStorageFiles ?? removeStorageObjects;
    await removeFn({
      bucket: getPhotosBucket(),
      paths: pathsToDelete,
    });
  }

  let deletedPhotos = 0;
  for (const id of idsToDelete) {
    const removed = await deletePhotoById(id, db);
    if (removed) deletedPhotos += 1;
  }

  return {
    deletedPhotos,
    skippedPhotos,
    expiredTransactions,
    expiredRooms,
    expiredSessions,
  };
}
