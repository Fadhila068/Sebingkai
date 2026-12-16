import type { Session, SessionSettings } from "@/lib/api/types";
import { layoutOption, MAX_RETAKES, type Countdown, type FrameColor, type LayoutId } from "@/lib/booth/options";
import type { FilterId } from "@/lib/filters/matrix";
import { generateSessionToken, hashSessionToken, verifySessionToken } from "../auth/session-token";
import { getDb, type Database, type FrameRow, type SessionRow } from "../db";
import { getFrameById, getFrameByPublicId } from "../db/repositories/frames";
import { createSession, getSessionById, updateSessionById } from "../db/repositories/sessions";
import { checkRateLimit, type RateLimitConfig, type RateLimitResult } from "../http/rate-limit";
import {
  createSessionSchema,
  FORBIDDEN_SESSION_PATCH_KEYS,
  freeLayoutSchema,
  patchSessionSchema,
  uuidSchema,
} from "./schemas";

const FREE_SESSION_RATE_LIMIT = 20;
const FREE_SESSION_WINDOW_MS = 15 * 60 * 1000;

export interface SessionServiceDeps {
  db?: Database;
  rateLimiter?: (config: RateLimitConfig) => RateLimitResult;
}

export type ServiceResult<T> =
  | { ok: true; status: number; data: T; headers?: HeadersInit }
  | { ok: false; status: number; code: string; message: string; headers?: HeadersInit };

/**
 * Session as the API returns it (API_CONTRACT §2). `settings.frameId` is the frame's
 * kebab-case id, so pass the session's frame row when you have it; without it the
 * DB UUID is returned (use `loadSessionDto` to look the frame up).
 */
export function toSessionDto(row: SessionRow, frame?: Pick<FrameRow, "id" | "slug"> | null): Session {
  const frameId = row.frameId ? (frame && frame.id === row.frameId ? frame.slug : row.frameId) : null;
  const settings: SessionSettings = {
    ...(frameId ? { frameId } : {}),
    ...(row.frameColor ? { frameColor: row.frameColor as FrameColor } : {}),
    filter: row.filter as FilterId,
    filterIntensity: row.filterIntensity,
    ...(row.glow !== null && row.glow !== undefined ? { glow: row.glow } : {}),
    layout: row.layout,
    ...(row.caption ? { caption: row.caption } : {}),
    countdown: row.countdown as Countdown,
    shutterSound: row.shutterSound,
  };

  return {
    id: row.id,
    tier: row.tier,
    mode: row.mode,
    booth: row.booth,
    status: row.status,
    settings,
    email: row.email,
    createdAt: row.createdAt.toISOString(),
  };
}

/** `toSessionDto` after looking up the session's frame, so `frameId` is the public id. */
export async function loadSessionDto(row: SessionRow, db: Database): Promise<Session> {
  const frame = row.frameId ? await getFrameById(row.frameId, db) : null;
  return toSessionDto(row, frame);
}

function formatZodIssue(issues: { path: PropertyKey[]; message: string }[]): string {
  const first = issues[0];
  if (!first) return "Invalid request payload.";
  const path = first.path.map(String).join(".");
  return path ? `${path}: ${first.message}` : first.message;
}

async function resolveFrameForTier(
  frameId: string,
  tier: "free" | "premium",
  db: Database,
): Promise<{ ok: true; frame: FrameRow } | { ok: false; status: number; code: string; message: string }> {
  const frame = await getFrameByPublicId(frameId, db);
  if (!frame || !frame.published) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FRAME",
      message: "Selected frame is not available.",
    };
  }
  if (tier === "free" && frame.tier !== "free") {
    return {
      ok: false,
      status: 403,
      code: "FRAME_TIER_MISMATCH",
      message: "Free sessions cannot use a Premium frame.",
    };
  }
  if (tier === "premium" && frame.tier !== "premium") {
    return {
      ok: false,
      status: 400,
      code: "FRAME_TIER_MISMATCH",
      message: "Selected frame is not a Premium frame.",
    };
  }
  return { ok: true, frame };
}

function getPoseCountForSession(session: SessionRow, frame: FrameRow | null): number {
  if (frame && Array.isArray(frame.slots) && frame.slots.length > 0) {
    return frame.slots.length;
  }
  const parsed = freeLayoutSchema.safeParse(session.layout);
  if (parsed.success) {
    return layoutOption(parsed.data as LayoutId).poses;
  }
  return 4;
}

export async function createBoothSession(
  rawBody: unknown,
  clientIp: string,
  deps: SessionServiceDeps = {},
): Promise<ServiceResult<{ session: Session; sessionToken: string }>> {
  const parsed = createSessionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: formatZodIssue(parsed.error.issues),
    };
  }

  const input = parsed.data;
  const db = deps.db ?? getDb();
  const limiter = deps.rateLimiter ?? checkRateLimit;

  if (input.tier === "free") {
    const rate = limiter({
      key: `sessions:free:${clientIp}`,
      limit: FREE_SESSION_RATE_LIMIT,
      windowMs: FREE_SESSION_WINDOW_MS,
    });
    if (!rate.allowed) {
      return {
        ok: false,
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many Free sessions created from this IP. Please try again shortly.",
        headers: { "Retry-After": String(rate.retryAfterSec) },
      };
    }
  }

  let resolvedFrame: FrameRow | null = null;
  if (input.settings.frameId) {
    const frameCheck = await resolveFrameForTier(input.settings.frameId, input.tier, db);
    if (!frameCheck.ok) return frameCheck;
    resolvedFrame = frameCheck.frame;
  }

  const layout = resolvedFrame ? resolvedFrame.layout : input.settings.layout;
  const frameColor =
    input.tier === "free" ? (input.settings.frameColor ?? "curtain-red") : null;
  const status = input.tier === "free" ? "active" : "awaiting_payment";

  const sessionToken = generateSessionToken();
  const sessionTokenHash = hashSessionToken(sessionToken);

  const created = await createSession(
    {
      tier: input.tier,
      mode: input.mode,
      booth: input.booth,
      frameId: resolvedFrame ? resolvedFrame.id : null,
      frameColor,
      filter: input.settings.filter,
      filterIntensity: input.settings.filterIntensity,
      glow: input.settings.glow ?? null,
      layout,
      caption: input.settings.caption ?? "",
      countdown: input.settings.countdown,
      shutterSound: input.settings.shutterSound,
      retakes: [],
      email: input.email.toLowerCase(),
      privacyConsentAt: new Date(),
      sessionTokenHash,
      status,
    },
    db,
  );

  return {
    ok: true,
    status: 201,
    data: {
      session: toSessionDto(created, resolvedFrame),
      sessionToken,
    },
  };
}

export async function authorizeSession(
  sessionId: string,
  bearerToken: string | null,
  db: Database,
): Promise<{ ok: true; session: SessionRow } | { ok: false; status: number; code: string; message: string }> {
  if (!uuidSchema.safeParse(sessionId).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_SESSION_ID",
      message: "Invalid session ID format.",
    };
  }
  if (!bearerToken) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Missing or malformed Authorization Bearer token.",
    };
  }

  const session = await getSessionById(sessionId, db);
  if (!session) {
    return {
      ok: false,
      status: 404,
      code: "SESSION_NOT_FOUND",
      message: "Session not found.",
    };
  }

  if (!verifySessionToken(bearerToken, session.sessionTokenHash)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "You do not have access to this session.",
    };
  }

  return { ok: true, session };
}

export async function getAuthorizedSession(
  sessionId: string,
  bearerToken: string | null,
  deps: SessionServiceDeps = {},
): Promise<ServiceResult<{ session: Session }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  return {
    ok: true,
    status: 200,
    data: { session: await loadSessionDto(auth.session, db) },
  };
}

export async function patchAuthorizedSession(
  sessionId: string,
  bearerToken: string | null,
  rawBody: unknown,
  deps: SessionServiceDeps = {},
): Promise<ServiceResult<{ session: Session }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const session = auth.session;

  if (session.status === "completed" || session.status === "expired") {
    return {
      ok: false,
      status: 409,
      code: "SESSION_LOCKED",
      message: `Session cannot be modified while status is ${session.status}.`,
    };
  }

  if (rawBody && typeof rawBody === "object" && !Array.isArray(rawBody)) {
    for (const key of Object.keys(rawBody)) {
      if (FORBIDDEN_SESSION_PATCH_KEYS.has(key)) {
        return {
          ok: false,
          status: 403,
          code: "FORBIDDEN_FIELD_UPDATE",
          message: `Field "${key}" cannot be modified by the client.`,
        };
      }
    }
    const rawSettings = (rawBody as { settings?: unknown }).settings;
    if (rawSettings && typeof rawSettings === "object" && !Array.isArray(rawSettings)) {
      for (const key of Object.keys(rawSettings)) {
        if (FORBIDDEN_SESSION_PATCH_KEYS.has(key)) {
          return {
            ok: false,
            status: 403,
            code: "FORBIDDEN_FIELD_UPDATE",
            message: `Field "settings.${key}" cannot be modified by the client.`,
          };
        }
      }
    }
  }

  const parsed = patchSessionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: formatZodIssue(parsed.error.issues),
    };
  }

  const input = parsed.data;
  const patch: Partial<{
    frameId: string | null;
    frameColor: string | null;
    filter: string;
    filterIntensity: number;
    glow: number | null;
    layout: string;
    caption: string;
    countdown: number;
    shutterSound: boolean;
    email: string;
    retakes: number[];
  }> = {};

  if (input.email !== undefined) {
    patch.email = input.email.toLowerCase();
  }

  let currentFrame: FrameRow | null = session.frameId
    ? await getFrameById(session.frameId, db)
    : null;

  if (input.settings) {
    const s = input.settings;

    if (s.frameId !== undefined) {
      const requested = await getFrameByPublicId(s.frameId, db);
      if (
        session.tier === "premium" &&
        session.status === "active" &&
        (!requested || requested.id !== session.frameId)
      ) {
        return {
          ok: false,
          status: 409,
          code: "FRAME_LOCKED",
          message: "Frame cannot be changed after a Premium session is active.",
        };
      }
      const frameCheck = await resolveFrameForTier(s.frameId, session.tier, db);
      if (!frameCheck.ok) return frameCheck;
      currentFrame = frameCheck.frame;
      patch.frameId = frameCheck.frame.id;
      patch.layout = frameCheck.frame.layout;
    }

    if (s.layout !== undefined) {
      if (session.tier === "premium") {
        if (currentFrame && s.layout !== currentFrame.layout) {
          return {
            ok: false,
            status: 400,
            code: "INVALID_LAYOUT",
            message: "Premium session layout is controlled by the selected frame.",
          };
        }
      } else {
        const validFreeLayout = freeLayoutSchema.safeParse(s.layout);
        if (!validFreeLayout.success) {
          return {
            ok: false,
            status: 400,
            code: "INVALID_LAYOUT",
            message: "Free sessions only support 1x4, 2x2, or 1x3 layouts.",
          };
        }
        patch.layout = validFreeLayout.data;
      }
    }

    if (s.frameColor !== undefined && session.tier === "free") {
      patch.frameColor = s.frameColor;
    }
    if (s.filter !== undefined) patch.filter = s.filter;
    if (s.filterIntensity !== undefined) patch.filterIntensity = s.filterIntensity;
    // The frontend sends the whole settings object, where a missing glow means "off".
    if ("glow" in s || s.filter !== undefined) patch.glow = s.glow ?? null;
    if (s.caption !== undefined) patch.caption = s.caption;
    if (s.countdown !== undefined) patch.countdown = s.countdown;
    if (s.shutterSound !== undefined) patch.shutterSound = s.shutterSound;
  }

  if (input.retakePose !== undefined) {
    if (session.status !== "active") {
      return {
        ok: false,
        status: 409,
        code: "SESSION_NOT_ACTIVE",
        message: "Retakes are only allowed when the session is active.",
      };
    }

    const effectiveSession = {
      ...session,
      layout: patch.layout ?? session.layout,
    };
    const poseCount = getPoseCountForSession(effectiveSession, currentFrame);
    if (input.retakePose < 0 || input.retakePose >= poseCount) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_POSE",
        message: `Pose index must be between 0 and ${poseCount - 1}.`,
      };
    }

    const existingRetakes = Array.isArray(session.retakes) ? [...session.retakes] : [];
    while (existingRetakes.length <= input.retakePose) {
      existingRetakes.push(0);
    }

    if (existingRetakes[input.retakePose] >= MAX_RETAKES) {
      return {
        ok: false,
        status: 409,
        code: "RETAKE_LIMIT_EXCEEDED",
        message: `Maximum ${MAX_RETAKES} retakes allowed per pose.`,
      };
    }

    existingRetakes[input.retakePose] += 1;
    patch.retakes = existingRetakes;
  }

  const updated = await updateSessionById(session.id, patch, db);
  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "SESSION_NOT_FOUND",
      message: "Session not found.",
    };
  }

  return {
    ok: true,
    status: 200,
    data: { session: toSessionDto(updated, currentFrame) },
  };
}
