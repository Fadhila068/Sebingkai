import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { getDb, rooms, type Database, type NewRoomRow, type RoomRow } from "../index";

export async function createRoom(data: NewRoomRow, db: Database = getDb()): Promise<RoomRow> {
  const [row] = await db.insert(rooms).values(data).returning();
  return row;
}

export async function getRoomByCode(
  code: string,
  db: Database = getDb(),
): Promise<RoomRow | null> {
  const rows = await db.select().from(rooms).where(eq(rooms.code, code)).limit(1);
  return rows[0] ?? null;
}

export async function getRoomByHostSessionId(
  hostSessionId: string,
  db: Database = getDb(),
): Promise<RoomRow | null> {
  const rows = await db
    .select()
    .from(rooms)
    .where(eq(rooms.hostSessionId, hostSessionId))
    // A session can open a new room after the old one expired: use the newest.
    .orderBy(desc(rooms.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function updateRoomById(
  id: string,
  patch: Partial<Omit<NewRoomRow, "id" | "code" | "createdAt">>,
  db: Database = getDb(),
): Promise<RoomRow | null> {
  const rows = await db.update(rooms).set(patch).where(eq(rooms.id, id)).returning();
  return rows[0] ?? null;
}

/**
 * Atomically claims the single guest slot in a Together room.
 * Prevents concurrent join requests from exceeding 2 participants.
 */
export async function claimGuestSlotInRoom(
  roomId: string,
  guestName: string,
  guestTokenHash: string,
  now: Date = new Date(),
  db: Database = getDb(),
): Promise<RoomRow | null> {
  const rows = await db
    .update(rooms)
    .set({
      guestName,
      guestTokenHash,
      status: "active",
    })
    .where(
      and(
        eq(rooms.id, roomId),
        isNull(rooms.guestTokenHash),
        inArray(rooms.status, ["waiting", "ready"]),
        gt(rooms.expiresAt, now),
      ),
    )
    .returning();
  return rows[0] ?? null;
}
