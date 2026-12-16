import { loadEnvConfig } from "@next/env";
import { sql } from "drizzle-orm";
import path from "node:path";
import { z } from "zod";
import { closeDb, getDb, type Database } from "../db";
import { countAdmins, createAdmin } from "../db/repositories/admins";
import { hashPassword } from "./admin";

const bootstrapEnvSchema = z.object({
  email: z.string().trim().min(1).max(254).pipe(z.email()),
  password: z.string().min(12, "ADMIN_BOOTSTRAP_PASSWORD must be at least 12 characters."),
});

export interface BootstrapResult {
  created: boolean;
  reason?: "already_bootstrapped";
  email?: string;
}

export interface BootstrapDeps {
  db?: Database;
  email?: string;
  password?: string;
  runInTransaction?: <T>(fn: (txDb: Database) => Promise<T>) => Promise<T>;
}

const BOOTSTRAP_ADVISORY_LOCK_ID = 87439201;

export async function bootstrapInitialAdmin(
  deps: BootstrapDeps = {},
): Promise<BootstrapResult> {
  const parsed = bootstrapEnvSchema.safeParse({
    email: deps.email ?? process.env.ADMIN_BOOTSTRAP_EMAIL,
    password: deps.password ?? process.env.ADMIN_BOOTSTRAP_PASSWORD,
  });

  if (!parsed.success) {
    throw new Error(
      "Bootstrap configuration invalid: set valid ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD (min 12 chars).",
    );
  }

  const db = deps.db ?? getDb();
  const normalizedEmail = parsed.data.email.toLowerCase();
  const passwordHash = hashPassword(parsed.data.password);

  const execTx =
    deps.runInTransaction ??
    (async <T>(fn: (txDb: Database) => Promise<T>) =>
      db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${BOOTSTRAP_ADVISORY_LOCK_ID})`);
        return fn(tx as unknown as Database);
      }));

  return execTx(async (txDb) => {
    const existingCount = await countAdmins(txDb);
    if (existingCount > 0) {
      return { created: false, reason: "already_bootstrapped" };
    }

    const created = await createAdmin(normalizedEmail, passwordHash, txDb);
    return { created: true, email: created.email };
  });
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  loadEnvConfig(process.cwd());
  bootstrapInitialAdmin()
    .then((res) => {
      if (res.created) {
        console.log(`Initial admin bootstrapped: ${res.email}`);
      } else {
        console.log("Admin bootstrap skipped: an admin account already exists.");
      }
    })
    .catch((err) => {
      console.error("Admin bootstrap failed:", err instanceof Error ? err.message : "Unknown error");
      process.exitCode = 1;
    })
    .finally(() => closeDb());
}
