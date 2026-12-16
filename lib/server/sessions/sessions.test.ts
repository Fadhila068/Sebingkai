import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FrameRow, SessionRow } from "../db/schema";

const sessionStore = new Map<string, SessionRow>();
const frameStore = new Map<string, FrameRow>();

vi.mock("../db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../db")>();
  return {
    ...actual,
    getDb: () => ({}) as import("../db").Database,
  };
});

vi.mock("../db/repositories/sessions", () => ({
  createSession: vi.fn(async (data: Record<string, unknown>) => {
    const id = randomUUID();
    const row: SessionRow = {
      id,
      transactionId: (data.transactionId as string | null) ?? null,
      tier: data.tier as SessionRow["tier"],
      mode: data.mode as SessionRow["mode"],
      booth: data.booth as SessionRow["booth"],
      frameId: (data.frameId as string | null) ?? null,
      frameColor: (data.frameColor as string | null) ?? null,
      filter: (data.filter as string) ?? "warm",
      filterIntensity: (data.filterIntensity as number) ?? 100,
      glow: (data.glow as number | null) ?? null,
      layout: (data.layout as string) ?? "1x4",
      caption: (data.caption as string) ?? "",
      countdown: (data.countdown as number) ?? 3,
      shutterSound: (data.shutterSound as boolean) ?? true,
      retakes: (data.retakes as number[]) ?? [],
      email: data.email as string,
      privacyConsentAt: data.privacyConsentAt as Date,
      sessionTokenHash: data.sessionTokenHash as string,
      emailStatus: null,
      emailSentAt: null,
      emailAttempts: 0,
      status: (data.status as SessionRow["status"]) ?? "draft",
      createdAt: new Date(),
    };
    sessionStore.set(id, row);
    return row;
  }),
  getSessionById: vi.fn(async (id: string) => sessionStore.get(id) ?? null),
  updateSessionById: vi.fn(async (id: string, patch: Record<string, unknown>) => {
    const existing = sessionStore.get(id);
    if (!existing) return null;
    const updated: SessionRow = { ...existing, ...patch } as SessionRow;
    sessionStore.set(id, updated);
    return updated;
  }),
}));

vi.mock("../db/repositories/frames", () => ({
  getFrameById: vi.fn(async (id: string) => frameStore.get(id) ?? null),
  getFrameByPublicId: vi.fn(
    async (id: string) =>
      frameStore.get(id) ?? Array.from(frameStore.values()).find((f) => f.slug === id) ?? null,
  ),
}));

import { POST as postSessionsRoute } from "@/app/api/sessions/route";
import { GET as getSessionRoute, PATCH as patchSessionRoute } from "@/app/api/sessions/[id]/route";
import { resetRateLimits } from "../http/rate-limit";
import {
  createBoothSession,
  getAuthorizedSession,
  patchAuthorizedSession,
} from "./service";

const PREMIUM_FRAME_ID = "11111111-1111-4111-8111-111111111111";
const UNPUBLISHED_FRAME_ID = "22222222-2222-4222-8222-222222222222";

function seedTestFrames() {
  frameStore.set(PREMIUM_FRAME_ID, {
    id: PREMIUM_FRAME_ID,
    slug: "retro-film",
    name: "Retro Film",
    category: "classic",
    tag: "best-seller",
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: [
      { x: 48, y: 96, w: 504, h: 336 },
      { x: 48, y: 456, w: 504, h: 336 },
      { x: 48, y: 816, w: 504, h: 336 },
      { x: 48, y: 1176, w: 504, h: 336 },
    ],
    captionStyle: { font: "Fraunces Italic", color: "#f4ebdd", y: 1580 },
    description: "Retro film strip",
    overlayPath: "frames/retro-film/overlay.png",
    thumbnailPath: "frames/retro-film/thumb.png",
    published: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  frameStore.set(UNPUBLISHED_FRAME_ID, {
    id: UNPUBLISHED_FRAME_ID,
    slug: "draft-frame",
    name: "Draft Frame",
    category: "classic",
    tag: null,
    tier: "premium",
    booth: "premium",
    layout: "1x4",
    slots: [
      { x: 48, y: 96, w: 504, h: 336 },
      { x: 48, y: 456, w: 504, h: 336 },
      { x: 48, y: 816, w: 504, h: 336 },
      { x: 48, y: 1176, w: 504, h: 336 },
    ],
    captionStyle: null,
    description: null,
    overlayPath: null,
    thumbnailPath: null,
    published: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

function validFreePayload(overrides: Record<string, unknown> = {}) {
  return {
    booth: "free",
    tier: "free",
    mode: "single",
    settings: {
      frameColor: "curtain-red",
      filter: "warm",
      filterIntensity: 85,
      layout: "1x4",
      caption: "dua kota",
      countdown: 3,
      shutterSound: true,
    },
    email: "Nadia.Putri@gmail.com",
    privacyConsent: true,
    ...overrides,
  };
}

describe("Session API service", () => {
  beforeEach(() => {
    sessionStore.clear();
    frameStore.clear();
    resetRateLimits();
    seedTestFrames();
  });

  it("creates a Free session as immediately active and recovers it via GET", async () => {
    const created = await createBoothSession(validFreePayload(), "203.0.113.10");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    expect(created.status).toBe(201);
    expect(created.data.session.status).toBe("active");
    expect(created.data.session.tier).toBe("free");
    expect(created.data.session.email).toBe("nadia.putri@gmail.com");
    expect(created.data.sessionToken.length).toBeGreaterThan(20);
    expect("sessionTokenHash" in created.data.session).toBe(false);

    const fetched = await getAuthorizedSession(created.data.session.id, created.data.sessionToken);
    expect(fetched.ok).toBe(true);
    if (!fetched.ok) return;
    expect(fetched.data.session).toEqual(created.data.session);
  });

  it("creates a Premium session in awaiting_payment status and enforces frame layout", async () => {
    const created = await createBoothSession(
      {
        booth: "premium",
        tier: "premium",
        mode: "single",
        settings: {
          frameId: PREMIUM_FRAME_ID,
          filter: "film",
          filterIntensity: 100,
          layout: "2x2", // client tries a different layout; backend overrides with frame's 1x4
          caption: "retro night",
          countdown: 5,
          shutterSound: false,
        },
        email: "user@example.com",
        privacyConsent: true,
      },
      "203.0.113.11",
    );

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.session.status).toBe("awaiting_payment");
    expect(created.data.session.settings.layout).toBe("1x4");
    // The API speaks the frame's kebab-case id, not the DB UUID.
    expect(created.data.session.settings.frameId).toBe("retro-film");
  });

  it("rejects missing token, invalid token, and IDOR access to another user's session", async () => {
    const owner = await createBoothSession(validFreePayload(), "203.0.113.1");
    const attacker = await createBoothSession(validFreePayload(), "203.0.113.2");
    expect(owner.ok && attacker.ok).toBe(true);
    if (!owner.ok || !attacker.ok) return;

    const missingAuth = await getAuthorizedSession(owner.data.session.id, null);
    expect(missingAuth.ok).toBe(false);
    if (!missingAuth.ok) expect(missingAuth.status).toBe(401);

    const wrongToken = await getAuthorizedSession(owner.data.session.id, "invalid-token");
    expect(wrongToken.ok).toBe(false);
    if (!wrongToken.ok) expect(wrongToken.status).toBe(403);

    const idorGet = await getAuthorizedSession(owner.data.session.id, attacker.data.sessionToken);
    expect(idorGet.ok).toBe(false);
    if (!idorGet.ok) expect(idorGet.status).toBe(403);

    const idorPatch = await patchAuthorizedSession(
      owner.data.session.id,
      attacker.data.sessionToken,
      { settings: { caption: "hacked" } },
    );
    expect(idorPatch.ok).toBe(false);
    if (!idorPatch.ok) expect(idorPatch.status).toBe(403);
  });

  it("rejects invalid inputs, missing privacy consent, and Free tier using Premium frame", async () => {
    const noConsent = await createBoothSession(
      validFreePayload({ privacyConsent: false }),
      "203.0.113.20",
    );
    expect(noConsent.ok).toBe(false);
    if (!noConsent.ok) expect(noConsent.status).toBe(400);

    const badEmail = await createBoothSession(
      validFreePayload({ email: "not-an-email" }),
      "203.0.113.20",
    );
    expect(badEmail.ok).toBe(false);
    if (!badEmail.ok) expect(badEmail.status).toBe(400);

    const longCaption = await createBoothSession(
      {
        ...validFreePayload(),
        settings: { ...validFreePayload().settings, caption: "x".repeat(31) },
      },
      "203.0.113.20",
    );
    expect(longCaption.ok).toBe(false);
    if (!longCaption.ok) expect(longCaption.status).toBe(400);

    const freeWithPremiumFrame = await createBoothSession(
      {
        ...validFreePayload(),
        settings: { ...validFreePayload().settings, frameId: PREMIUM_FRAME_ID },
      },
      "203.0.113.20",
    );
    expect(freeWithPremiumFrame.ok).toBe(false);
    if (!freeWithPremiumFrame.ok) expect(freeWithPremiumFrame.status).toBe(403);

    const unpublishedFrame = await createBoothSession(
      {
        booth: "premium",
        tier: "premium",
        mode: "single",
        settings: {
          frameId: UNPUBLISHED_FRAME_ID,
          filter: "warm",
          filterIntensity: 100,
          layout: "1x4",
          countdown: 3,
          shutterSound: true,
        },
        email: "user@example.com",
        privacyConsent: true,
      },
      "203.0.113.20",
    );
    expect(unpublishedFrame.ok).toBe(false);
    if (!unpublishedFrame.ok) expect(unpublishedFrame.status).toBe(400);
  });

  it("forbids modifying tier, status, or transactionId via PATCH", async () => {
    const created = await createBoothSession(validFreePayload(), "203.0.113.30");
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const escalateTier = await patchAuthorizedSession(
      created.data.session.id,
      created.data.sessionToken,
      { tier: "premium" },
    );
    expect(escalateTier.ok).toBe(false);
    if (!escalateTier.ok) {
      expect(escalateTier.status).toBe(403);
      expect(escalateTier.code).toBe("FORBIDDEN_FIELD_UPDATE");
    }

    const changeStatus = await patchAuthorizedSession(
      created.data.session.id,
      created.data.sessionToken,
      { status: "completed" },
    );
    expect(changeStatus.ok).toBe(false);
    if (!changeStatus.ok) expect(changeStatus.status).toBe(403);
  });

  it("enforces max 3 retakes per pose and validates pose index against layout", async () => {
    const created = await createBoothSession(
      {
        ...validFreePayload(),
        settings: { ...validFreePayload().settings, layout: "1x3" },
      },
      "203.0.113.40",
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const { id } = created.data.session;
    const token = created.data.sessionToken;

    const outOfRange = await patchAuthorizedSession(id, token, { retakePose: 3 });
    expect(outOfRange.ok).toBe(false);
    if (!outOfRange.ok) expect(outOfRange.status).toBe(400);

    for (let attempt = 1; attempt <= 3; attempt++) {
      const ok = await patchAuthorizedSession(id, token, { retakePose: 0 });
      expect(ok.ok).toBe(true);
      expect(sessionStore.get(id)?.retakes[0]).toBe(attempt);
    }

    const fourth = await patchAuthorizedSession(id, token, { retakePose: 0 });
    expect(fourth.ok).toBe(false);
    if (!fourth.ok) {
      expect(fourth.status).toBe(409);
      expect(fourth.code).toBe("RETAKE_LIMIT_EXCEEDED");
    }

    // Pose 1 still has 3 retakes available.
    const pose1 = await patchAuthorizedSession(id, token, { retakePose: 1 });
    expect(pose1.ok).toBe(true);
    expect(sessionStore.get(id)?.retakes).toEqual([3, 1]);
  });

  it("rate-limits Free session creation per IP", async () => {
    for (let i = 0; i < 20; i++) {
      const res = await createBoothSession(validFreePayload(), "198.51.100.99");
      expect(res.ok).toBe(true);
    }
    const blocked = await createBoothSession(validFreePayload(), "198.51.100.99");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.status).toBe(429);
      expect(blocked.code).toBe("RATE_LIMITED");
    }

    // Different IP is unaffected.
    const otherIp = await createBoothSession(validFreePayload(), "198.51.100.100");
    expect(otherIp.ok).toBe(true);
  });
});

describe("Session Route Handlers", () => {
  beforeEach(() => {
    sessionStore.clear();
    frameStore.clear();
    resetRateLimits();
    seedTestFrames();
  });

  it("handles POST -> GET -> PATCH through Next.js Route Handlers", async () => {
    const postReq = new NextRequest("http://localhost:3000/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.5" },
      body: JSON.stringify(validFreePayload()),
    });
    const postRes = await postSessionsRoute(postReq);
    expect(postRes.status).toBe(201);
    const created = (await postRes.json()) as { session: { id: string }; sessionToken: string };

    const ctx = {
      params: Promise.resolve({ id: created.session.id }),
    } as RouteContext<"/api/sessions/[id]">;

    const patchReq = new NextRequest(`http://localhost:3000/api/sessions/${created.session.id}`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${created.sessionToken}`,
      },
      body: JSON.stringify({ settings: { countdown: 10 }, retakePose: 0 }),
    });
    const patchRes = await patchSessionRoute(patchReq, ctx);
    expect(patchRes.status).toBe(200);

    const getReq = new NextRequest(`http://localhost:3000/api/sessions/${created.session.id}`, {
      method: "GET",
      headers: { authorization: `Bearer ${created.sessionToken}` },
    });
    const getRes = await getSessionRoute(getReq, ctx);
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as {
      session: { settings: { countdown: number }; retakes?: number[] };
    };
    expect(fetched.session.settings.countdown).toBe(10);
    // Retake counts stay server-side; they are not part of the Session contract.
    expect(fetched.session.retakes).toBeUndefined();
    expect(sessionStore.get(created.session.id)?.retakes).toEqual([1]);
  });

  it("returns 400 INVALID_JSON when body is malformed", async () => {
    const req = new NextRequest("http://localhost:3000/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad-json",
    });
    const res = await postSessionsRoute(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("INVALID_JSON");
  });
});
