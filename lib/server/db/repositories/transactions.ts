import { and, asc, count, desc, eq, gte, lte } from "drizzle-orm";
import {
  getDb,
  sessions,
  transactions,
  type Database,
  type NewTransactionRow,
  type SessionRow,
  type TransactionRow,
} from "../index";

export type TransactionSort =
  | "createdAt_desc"
  | "createdAt_asc"
  | "amount_desc"
  | "amount_asc";

export interface TransactionFilter {
  from?: Date;
  to?: Date;
  status?: TransactionRow["status"];
  page?: number;
  limit?: number;
  sort?: TransactionSort;
}

export interface AdminTransactionRecord {
  transaction: TransactionRow;
  session: Pick<SessionRow, "id" | "booth" | "tier" | "mode" | "status"> | null;
}

export async function createTransaction(
  data: NewTransactionRow,
  db: Database = getDb(),
): Promise<TransactionRow> {
  const [row] = await db.insert(transactions).values(data).returning();
  return row;
}

export async function getTransactionByOrderId(
  orderId: string,
  db: Database = getDb(),
): Promise<TransactionRow | null> {
  const rows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.orderId, orderId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getTransactionsBySessionId(
  sessionId: string,
  db: Database = getDb(),
): Promise<TransactionRow[]> {
  return db
    .select()
    .from(transactions)
    .where(eq(transactions.sessionId, sessionId))
    .orderBy(desc(transactions.createdAt));
}

export async function updateTransactionByOrderId(
  orderId: string,
  patch: Partial<Omit<NewTransactionRow, "id" | "orderId" | "createdAt">>,
  db: Database = getDb(),
): Promise<TransactionRow | null> {
  const rows = await db
    .update(transactions)
    .set(patch)
    .where(eq(transactions.orderId, orderId))
    .returning();
  return rows[0] ?? null;
}

export async function listTransactionsAdmin(
  filter: TransactionFilter = {},
  db: Database = getDb(),
): Promise<{ records: AdminTransactionRecord[]; total: number }> {
  const conditions = [];
  if (filter.status) conditions.push(eq(transactions.status, filter.status));
  if (filter.from) conditions.push(gte(transactions.createdAt, filter.from));
  if (filter.to) conditions.push(lte(transactions.createdAt, filter.to));
  const whereClause = conditions.length ? and(...conditions) : undefined;

  const orderBy =
    filter.sort === "createdAt_asc"
      ? asc(transactions.createdAt)
      : filter.sort === "amount_desc"
        ? desc(transactions.amount)
        : filter.sort === "amount_asc"
          ? asc(transactions.amount)
          : desc(transactions.createdAt);

  const page = Math.max(1, filter.page ?? 1);
  const limit = Math.min(10000, Math.max(1, filter.limit ?? 25));
  const offset = (page - 1) * limit;

  const [countRow] = await db
    .select({ total: count() })
    .from(transactions)
    .where(whereClause);

  const rows = await db
    .select({
      transaction: transactions,
      sessionId: sessions.id,
      sessionBooth: sessions.booth,
      sessionTier: sessions.tier,
      sessionMode: sessions.mode,
      sessionStatus: sessions.status,
    })
    .from(transactions)
    .leftJoin(sessions, eq(transactions.sessionId, sessions.id))
    .where(whereClause)
    .orderBy(orderBy)
    .limit(limit)
    .offset(offset);

  return {
    total: Number(countRow?.total ?? 0),
    records: rows.map((r) => ({
      transaction: r.transaction,
      session: r.sessionId
        ? {
            id: r.sessionId,
            booth: r.sessionBooth!,
            tier: r.sessionTier!,
            mode: r.sessionMode!,
            status: r.sessionStatus!,
          }
        : null,
    })),
  };
}
