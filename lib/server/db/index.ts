import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

declare global {
  var __photoboothSql: Sql | undefined;
  var __photoboothDb: Database | undefined;
}

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not configured. Copy .env.example to .env.local and set DATABASE_URL.");
  }
  return url;
}

/**
 * Creates or returns a cached Drizzle database instance.
 * Uses `prepare: false` for compatibility with Supabase Supavisor transaction pooler.
 */
export function getDb(): Database {
  if (globalThis.__photoboothDb) {
    return globalThis.__photoboothDb;
  }

  const client =
    globalThis.__photoboothSql ??
    postgres(getDatabaseUrl(), {
      prepare: false,
      max: process.env.NODE_ENV === "production" ? 10 : 5,
    });

  const db = drizzle(client, { schema });

  // Cached in every environment: in dev it survives hot reload, in production
  // (serverless) it lets warm invocations reuse one pool instead of opening a
  // new connection pool on every request.
  globalThis.__photoboothSql = client;
  globalThis.__photoboothDb = db;

  return db;
}

export async function closeDb(): Promise<void> {
  if (globalThis.__photoboothSql) {
    await globalThis.__photoboothSql.end();
    globalThis.__photoboothSql = undefined;
    globalThis.__photoboothDb = undefined;
  }
}

export * from "./schema";
