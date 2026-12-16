// @vitest-environment node
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminRow, PhotoRow, SessionRow, ShareRow, TransactionRow } from "../db/schema";

const adminStore = new Map<string, AdminRow>();
const shareStore = new Map<string, ShareRow>();
const photoStore = new Map<string, PhotoRow>();
const sessionStore = new Map<string, SessionRow>();
const txStore = new Map<string, TransactionRow>();

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  return {
    ...actual,
    getDb: () => ({}) as import("../db").Database,
  };
});

vi.mock("../db/repositories/admins", () => ({
  getAdminById: vi.fn(async (id: string) => adminStore.get(id) ?? null),
  getAdminByEmail: vi.fn(
    async (email: string) =>
      Array.from(adminStore.values()).find((a) => a.email === email.trim().toLowerCase()) ?? null,
  ),
  countAdmins: vi.fn(async () => adminStore.size),
  createAdmin: vi.fn(async (email: string, passwordHash: string) => {
    const id = randomUUID();
    const row: AdminRow = {
      id,
      email: email.trim().toLowerCase(),
      passwordHash,
      createdAt: new Date(),
    };
    adminStore.set(id, row);
    return row;
  }),
  upsertAdmin: vi.fn(async (email: string, passwordHash: string) => {
    const normalized = email.trim().toLowerCase();
    const existing = Array.from(adminStore.values()).find((a) => a.email === normalized);
    if (existing) {
      const updated = { ...existing, passwordHash };
      adminStore.set(existing.id, updated);
      return updated;
    }
    const id = randomUUID();
    const row: AdminRow = { id, email: normalized, passwordHash, createdAt: new Date() };
    adminStore.set(id, row);
    return row;
  }),
}));

vi.mock("../db/repositories/shares", () => ({
  getShareById: vi.fn(async (id: string) => shareStore.get(id) ?? null),
  updateShareById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = shareStore.get(id);
    if (!existing) return null;
    const updated = { ...existing, ...patch } as ShareRow;
    shareStore.set(id, updated);
    return updated;
  }),
  listModerationWallRecords: vi.fn(
    async (status: ShareRow["wallStatus"] = "pending", limit = 50, now = new Date()) => {
      const results: { share: ShareRow; photo: PhotoRow; session: SessionRow }[] = [];
      for (const share of shareStore.values()) {
        if (!share.onWall || share.wallStatus !== status || share.revokedAt !== null) continue;
        if (share.expiresAt && share.expiresAt <= now) continue;
        const photo = photoStore.get(share.photoId);
        if (!photo || !photo.uploadedAt || photo.expiresAt <= now) continue;
        const session = sessionStore.get(photo.sessionId);
        if (!session) continue;
        if (session.mode === "together" && (!share.hostConsent || !share.guestConsent)) continue;
        results.push({ share, photo, session });
      }
      return results.slice(0, limit);
    },
  ),
}));

vi.mock("../db/repositories/photos", () => ({
  getPhotoById: vi.fn(async (id: string) => photoStore.get(id) ?? null),
}));

vi.mock("../db/repositories/sessions", () => ({
  getSessionById: vi.fn(async (id: string) => sessionStore.get(id) ?? null),
}));

vi.mock("../db/repositories/transactions", () => ({
  listTransactionsAdmin: vi.fn(
    async (filter: {
      from?: Date;
      to?: Date;
      status?: TransactionRow["status"];
      page?: number;
      limit?: number;
      sort?: string;
    } = {}) => {
      let rows = Array.from(txStore.values()).filter((tx) => {
        if (filter.status && tx.status !== filter.status) return false;
        if (filter.from && tx.createdAt < filter.from) return false;
        if (filter.to && tx.createdAt > filter.to) return false;
        return true;
      });

      rows = rows.sort((a, b) => {
        if (filter.sort === "createdAt_asc") return a.createdAt.getTime() - b.createdAt.getTime();
        if (filter.sort === "amount_desc") return b.amount - a.amount;
        if (filter.sort === "amount_asc") return a.amount - b.amount;
        return b.createdAt.getTime() - a.createdAt.getTime();
      });

      const total = rows.length;
      const page = filter.page ?? 1;
      const limit = filter.limit ?? 25;
      const sliced = rows.slice((page - 1) * limit, page * limit);

      return {
        total,
        records: sliced.map((tx) => {
          const sess = tx.sessionId ? sessionStore.get(tx.sessionId) : null;
          return {
            transaction: tx,
            session: sess
              ? {
                  id: sess.id,
                  booth: sess.booth,
                  tier: sess.tier,
                  mode: sess.mode,
                  status: sess.status,
                }
              : null,
          };
        }),
      };
    },
  ),
}));

import { POST as loginRoute } from "@/app/api/admin/login/route";
import { POST as logoutRoute } from "@/app/api/admin/logout/route";
import { GET as meRoute } from "@/app/api/admin/me/route";
import { GET as adminTransactionsRoute } from "@/app/api/admin/transactions/route";
import { GET as adminExportRoute } from "@/app/api/admin/transactions/export/route";
import { GET as adminWallRoute } from "@/app/api/admin/wall/route";
import { PATCH as adminWallModerateRoute } from "@/app/api/admin/wall/[id]/route";
import { SignJWT } from "jose";
import { ADMIN_COOKIE_NAME, hashPassword, signAdminJwt } from "../auth/admin";
import { bootstrapInitialAdmin } from "../auth/bootstrap-admin";
import { resetRateLimits } from "../http/rate-limit";
import { buildCsvBuffer, buildXlsxBuffer, sanitizeSpreadsheetCell } from "./export";
import { exportAdminTransactions, listAdminTransactions } from "./transactions-service";
import { listAdminWallQueue, moderateAdminWallItem } from "./wall-service";

const TEST_SECRET = "0123456789abcdef0123456789abcdef";

function seedAdmin(email = "admin@sebingkai.id", password = "StrongPassword123!") {
  const id = randomUUID();
  const row: AdminRow = {
    id,
    email,
    passwordHash: hashPassword(password),
    createdAt: new Date(),
  };
  adminStore.set(id, row);
  return row;
}

describe("Admin Auth: Login, Logout, Me, Rate Limit, and JWT", () => {
  beforeEach(() => {
    adminStore.clear();
    resetRateLimits();
    process.env.ADMIN_JWT_SECRET = TEST_SECRET;
  });

  it("logs in with valid credentials, sets HttpOnly cookie, verifies /me, and clears cookie on logout", async () => {
    const admin = seedAdmin();

    const loginReq = new NextRequest("http://localhost:3000/api/admin/login", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.10",
      },
      body: JSON.stringify({ email: admin.email, password: "StrongPassword123!" }),
    });
    const loginRes = await loginRoute(loginReq);
    expect(loginRes.status).toBe(204);

    const setCookie = loginRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${ADMIN_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    const tokenMatch = new RegExp(`${ADMIN_COOKIE_NAME}=([^;]+)`).exec(setCookie);
    const cookieValue = tokenMatch?.[1];
    expect(cookieValue).toBeTruthy();

    const meRes = await meRoute(
      new NextRequest("http://localhost:3000/api/admin/me", {
        headers: { cookie: `${ADMIN_COOKIE_NAME}=${cookieValue}` },
      }),
    );
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toEqual({ email: admin.email });

    // Deleted / deactivated admin must be rejected immediately
    adminStore.delete(admin.id);
    const deactivatedRes = await meRoute(
      new NextRequest("http://localhost:3000/api/admin/me", {
        headers: { cookie: `${ADMIN_COOKIE_NAME}=${cookieValue}` },
      }),
    );
    expect(deactivatedRes.status).toBe(401);

    // Logout clears cookie
    const logoutRes = await logoutRoute(
      new NextRequest("http://localhost:3000/api/admin/logout", {
        method: "POST",
        headers: { host: "localhost:3000", origin: "http://localhost:3000" },
      }),
    );
    expect(logoutRes.status).toBe(204);
    expect((logoutRes.headers.get("set-cookie") ?? "").toLowerCase()).toContain("max-age=0");
  });

  it("returns generic error on bad credentials, rejects expired JWT, and rate-limits login", async () => {
    const admin = seedAdmin();

    for (let i = 0; i < 10; i++) {
      const badReq = new NextRequest("http://localhost:3000/api/admin/login", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.77",
        },
        body: JSON.stringify({ email: admin.email, password: "WrongPassword!" }),
      });
      const res = await loginRoute(badReq);
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: { message: string } };
      expect(body.error.message).toBe("Invalid email or password.");
    }

    const rateLimited = await loginRoute(
      new NextRequest("http://localhost:3000/api/admin/login", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "http://localhost:3000",
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.77",
        },
        body: JSON.stringify({ email: admin.email, password: "StrongPassword123!" }),
      }),
    );
    expect(rateLimited.status).toBe(429);

    // Expired JWT rejected
    const expiredJwt = await new SignJWT({ email: admin.email, role: "admin" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(admin.id)
      .setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 10)
      .sign(new TextEncoder().encode(TEST_SECRET));

    const expiredRes = await meRoute(
      new NextRequest("http://localhost:3000/api/admin/me", {
        headers: { cookie: `${ADMIN_COOKIE_NAME}=${expiredJwt}` },
      }),
    );
    expect(expiredRes.status).toBe(401);
  });

  it("rejects unauthenticated requests across all admin endpoints", async () => {
    expect((await meRoute(new NextRequest("http://localhost:3000/api/admin/me"))).status).toBe(401);
    expect(
      (await adminWallRoute(new NextRequest("http://localhost:3000/api/admin/wall"))).status,
    ).toBe(401);
    expect(
      (
        await adminTransactionsRoute(
          new NextRequest("http://localhost:3000/api/admin/transactions"),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await adminExportRoute(
          new NextRequest("http://localhost:3000/api/admin/transactions/export"),
        )
      ).status,
    ).toBe(401);
  });
});

describe("Admin Bootstrap Security & Concurrency", () => {
  beforeEach(() => {
    adminStore.clear();
  });

  it("bootstraps initial admin once, prevents repeat creation, and serializes race conditions", async () => {
    let lockChain = Promise.resolve();
    const runSerialized = async <T>(fn: (txDb: import("../db").Database) => Promise<T>): Promise<T> => {
      const next = lockChain.then(() => fn({} as import("../db").Database));
      lockChain = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    };

    const [r1, r2, r3] = await Promise.all([
      bootstrapInitialAdmin({
        email: "first@sebingkai.id",
        password: "SuperSecretPassword123!",
        runInTransaction: runSerialized,
      }),
      bootstrapInitialAdmin({
        email: "second@sebingkai.id",
        password: "AnotherSecretPassword123!",
        runInTransaction: runSerialized,
      }),
      bootstrapInitialAdmin({
        email: "third@sebingkai.id",
        password: "ThirdSecretPassword123!",
        runInTransaction: runSerialized,
      }),
    ]);

    expect([r1, r2, r3].filter((r) => r.created)).toHaveLength(1);
    expect(adminStore.size).toBe(1);

    const repeat = await bootstrapInitialAdmin({
      email: "fourth@sebingkai.id",
      password: "FourthSecretPassword123!",
      runInTransaction: runSerialized,
    });
    expect(repeat.created).toBe(false);
    expect(repeat.reason).toBe("already_bootstrapped");
    expect(adminStore.size).toBe(1);
  });
});

describe("Admin Memory Wall Moderation", () => {
  beforeEach(() => {
    adminStore.clear();
    shareStore.clear();
    photoStore.clear();
    sessionStore.clear();
    process.env.ADMIN_JWT_SECRET = TEST_SECRET;
  });

  it("enforces Together dual-consent, moderates pending items, and generates signed URLs", async () => {
    const admin = seedAdmin();
    const jwt = await signAdminJwt({ id: admin.id, email: admin.email }, TEST_SECRET);

    const togetherSessionId = randomUUID();
    sessionStore.set(togetherSessionId, {
      id: togetherSessionId,
      transactionId: null,
      tier: "free",
      mode: "together",
      booth: "together",
      frameId: null,
      frameColor: "ink",
      filter: "warm",
      filterIntensity: 100,
      glow: null,
      layout: "1x4",
      caption: "ldr night",
      countdown: 3,
      shutterSound: true,
      retakes: [],
      email: "host@example.com",
      privacyConsentAt: new Date(),
      sessionTokenHash: "hash",
      emailStatus: null,
      emailSentAt: null,
      emailAttempts: 0,
      status: "completed",
      createdAt: new Date(),
    });

    const photoId = randomUUID();
    photoStore.set(photoId, {
      id: photoId,
      sessionId: togetherSessionId,
      kind: "strip_png",
      storagePath: `sessions/${togetherSessionId}/strip.png`,
      mimeType: "image/png",
      sizeBytes: 2048,
      uploadedAt: new Date(),
      emailedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: new Date(),
    });

    const shareId = randomUUID();
    shareStore.set(shareId, {
      id: shareId,
      slug: "ldr-slug-1",
      photoId,
      tokenHash: "th",
      expiresAt: new Date(Date.now() + 86_400_000),
      revokedAt: null,
      onWall: true,
      wallStatus: "pending",
      displayName: "dio + ayu",
      hostConsent: true,
      guestConsent: false, // Guest has NOT consented yet
      approvedAt: null,
      createdAt: new Date(),
    });

    // Cannot approve Together item without both consents
    const blockedApprove = await moderateAdminWallItem(shareId, { status: "approved" });
    expect(blockedApprove.ok).toBe(false);
    if (!blockedApprove.ok) expect(blockedApprove.code).toBe("TOGETHER_CONSENT_REQUIRED");

    // Once guest consents, queue lists it with signed URL and admin can approve or reject
    shareStore.set(shareId, { ...shareStore.get(shareId)!, guestConsent: true });

    const queue = await listAdminWallQueue(
      { status: "pending" },
      {
        createSignedDownloadUrl: async ({ path }) => ({
          signedUrl: `https://supabase.test/sign/${path}`,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }),
      },
    );
    expect(queue.ok).toBe(true);
    if (queue.ok) {
      expect(queue.data.items).toHaveLength(1);
      expect(queue.data.items[0].imageUrl).toContain(togetherSessionId);
    }

    const approveReq = new NextRequest(`http://localhost:3000/api/admin/wall/${shareId}`, {
      method: "PATCH",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        cookie: `${ADMIN_COOKIE_NAME}=${jwt}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ status: "approved" }),
    });
    const approveRes = await adminWallModerateRoute(approveReq, {
      params: Promise.resolve({ id: shareId }),
    } as RouteContext<"/api/admin/wall/[id]">);
    expect(approveRes.status).toBe(200);
    expect(shareStore.get(shareId)?.wallStatus).toBe("approved");

    const rejectRes = await moderateAdminWallItem(shareId, { status: "rejected" });
    expect(rejectRes.ok).toBe(true);
    expect(shareStore.get(shareId)?.wallStatus).toBe("rejected");
    expect(shareStore.get(shareId)?.approvedAt).toBeNull();
  });
});

describe("Admin Transactions Pagination, Filtering, and Safe Export", () => {
  beforeEach(() => {
    txStore.clear();
    sessionStore.clear();
  });

  it("filters, paginates, exports CSV/XLSX matching filters, and prevents formula injection", async () => {
    const t1 = new Date("2026-12-01T10:00:00Z");
    const t2 = new Date("2026-12-02T10:00:00Z");

    txStore.set("PB-1", {
      id: randomUUID(),
      orderId: "=CMD|'/C calc'!A0", // adversarial orderId test for formula injection
      sessionId: null,
      amount: 15000,
      status: "paid",
      qrisUrl: null,
      qrisString: "SECRET_QRIS",
      qrisExpiredAt: t1,
      paidAt: t1,
      rawWebhook: { secret: "should-not-export" },
      createdAt: t1,
    });
    txStore.set("PB-2", {
      id: randomUUID(),
      orderId: "PB-NORMAL-2",
      sessionId: null,
      amount: 15000,
      status: "expired",
      qrisUrl: null,
      qrisString: null,
      qrisExpiredAt: t2,
      paidAt: null,
      rawWebhook: null,
      createdAt: t2,
    });

    const filtered = await listAdminTransactions({
      status: "paid",
      from: "2026-12-01",
      to: "2026-12-01",
      page: "1",
      limit: "10",
    });
    expect(filtered.ok).toBe(true);
    if (filtered.ok) {
      expect(filtered.data.transactions).toHaveLength(1);
      expect(filtered.data.pagination.total).toBe(1);
      expect("rawWebhook" in filtered.data.transactions[0]).toBe(false);
    }

    // Formula injection neutralization
    expect(sanitizeSpreadsheetCell("=1+1")).toBe("'=1+1");
    expect(sanitizeSpreadsheetCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(sanitizeSpreadsheetCell("-cmd")).toBe("'-cmd");
    expect(sanitizeSpreadsheetCell("@evil")).toBe("'@evil");

    const csvExport = await exportAdminTransactions({ status: "paid", format: "csv" });
    expect(csvExport.ok).toBe(true);
    if (csvExport.ok) {
      const text = csvExport.data.buffer.toString("utf8");
      expect(text).toContain("'=CMD");
      expect(text).not.toContain("PB-NORMAL-2");
      expect(text).not.toContain("should-not-export");
    }

    const xlsxExport = await exportAdminTransactions({ status: "paid", format: "xlsx" });
    expect(xlsxExport.ok).toBe(true);
    if (xlsxExport.ok) {
      // Valid ZIP header "PK\x03\x04"
      expect(xlsxExport.data.buffer.subarray(0, 2).toString("ascii")).toBe("PK");
      expect(xlsxExport.data.contentType).toContain("spreadsheetml.sheet");
    }

    // Direct helper check
    expect(buildCsvBuffer(["A"], [["=1"]]).toString("utf8")).toContain("'=1");
    expect(buildXlsxBuffer("Sheet1", ["A"], [["safe"]]).subarray(0, 2).toString("ascii")).toBe("PK");
  });
});
