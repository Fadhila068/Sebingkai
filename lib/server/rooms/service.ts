import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { RoomCreated, RoomInfo } from "@/lib/api/types";
import { generateSessionToken, hashSessionToken, verifySessionToken } from "../auth/session-token";
import { getDb, type Database, type RoomRow, type SessionRow } from "../db";
import {
  claimGuestSlotInRoom,
  createRoom,
  getRoomByCode,
  getRoomByHostSessionId,
  updateRoomById,
} from "../db/repositories/rooms";
import { getFrameById } from "../db/repositories/frames";
import { getSessionById } from "../db/repositories/sessions";
import { getTransactionsBySessionId } from "../db/repositories/transactions";
import { checkRateLimit, type RateLimitConfig, type RateLimitResult } from "../http/rate-limit";
import { authorizeSession, toSessionDto, type ServiceResult } from "../sessions/service";
import { generateCloudflareTurnCredentials, type IceServerConfig } from "./turn";

export const ROOM_TTL_MS = 30 * 60 * 1000; // 30 minutes max (PRD & API_CONTRACT §6)
const ROOM_JOIN_RATE_LIMIT = 20;
const ROOM_JOIN_WINDOW_MS = 15 * 60 * 1000;
// 4 characters without look-alikes 0/O and 1/I/L (API_CONTRACT Q25).
const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const ROOM_CODE_LENGTH = 4;
const ROOM_CODE_ATTEMPTS = 10;
const NAME_MAX = 20;
const MESSAGE_MAX = 80;

export interface RoomServiceDeps {
  db?: Database;
  now?: Date;
  rateLimiter?: (config: RateLimitConfig) => RateLimitResult;
  fetchTurnIceServers?: () => Promise<IceServerConfig[]>;
}

const nameSchema = (what: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, " "))
    .pipe(z.string().max(NAME_MAX, `${what} can be up to ${NAME_MAX} characters.`));

/** `POST /sessions/{id}/room` body (API_CONTRACT Q25). */
const createRoomBodySchema = z.object({
  hostName: nameSchema("Your name").pipe(z.string().min(1, "Add your name.")),
  partnerName: nameSchema("Their name").optional(),
  message: z.string().trim().max(MESSAGE_MAX, `Messages can be up to ${MESSAGE_MAX} characters.`).optional(),
});

const joinRoomBodySchema = z.object({
  guestName: nameSchema("Your name").pipe(z.string().min(1, "Add your name.")),
});

const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4,16}$/, "Invalid room code format.");

const updateRoomBodySchema = z.object({
  action: z.enum(["ready", "leave", "complete"]),
});

function generateRoomCode(): string {
  const bytes = randomBytes(ROOM_CODE_LENGTH);
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

/** The guest's link: the frontend's `/t/{code}` page. */
function buildJoinUrl(code: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/t/${encodeURIComponent(code)}`;
}

async function generateUniqueRoomCode(db: Database): Promise<string> {
  for (let i = 0; i < ROOM_CODE_ATTEMPTS; i++) {
    const code = generateRoomCode();
    if (!(await getRoomByCode(code, db))) return code;
  }
  throw new Error("Unable to allocate a free room code.");
}

function isOpen(room: RoomRow): boolean {
  return room.status !== "expired" && room.status !== "completed";
}

async function expireRoomIfNeeded(
  room: RoomRow,
  now: Date,
  db: Database,
): Promise<RoomRow> {
  if (room.status !== "expired" && room.expiresAt <= now) {
    return (await updateRoomById(room.id, { status: "expired" }, db)) ?? { ...room, status: "expired" };
  }
  return room;
}

/** `RoomInfo` (API_CONTRACT Q26): what the Join screen and the lobby show. */
async function toRoomInfo(room: RoomRow, session: SessionRow, db: Database): Promise<RoomInfo> {
  const dto = toSessionDto(session);
  const frame = session.frameId ? await getFrameById(session.frameId, db) : null;
  const status: RoomInfo["status"] = !isOpen(room) ? "expired" : room.guestTokenHash ? "full" : "open";
  return {
    code: room.code,
    hostName: room.hostName ?? "",
    ...(room.partnerName ? { partnerName: room.partnerName } : {}),
    ...(room.guestName ? { guestName: room.guestName } : {}),
    ...(room.hostMessage ? { message: room.hostMessage } : {}),
    ...(room.hostMessage && room.messageAt ? { messageAt: room.messageAt.toISOString() } : {}),
    tier: dto.tier,
    settings: toSessionDto(session, frame).settings,
    ...(frame && session.tier === "premium" ? { frameName: frame.name } : {}),
    status,
    seatsLeft: status === "open" ? 1 : 0,
    expiresAt: room.expiresAt.toISOString(),
  };
}

export async function createTogetherRoom(
  sessionId: string,
  bearerToken: string | null,
  rawBody: unknown = undefined,
  deps: RoomServiceDeps = {},
): Promise<ServiceResult<RoomCreated>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const session = auth.session;
  if (session.mode !== "together") {
    return {
      ok: false,
      status: 409,
      code: "NOT_TOGETHER",
      message: "This session isn't a Together booth.",
    };
  }

  // Together can be Free or Premium; Premium needs a verified payment first (Q25).
  if (session.tier === "premium") {
    const txs = await getTransactionsBySessionId(session.id, db);
    if (session.status !== "active" || !txs.some((t) => t.status === "paid")) {
      return {
        ok: false,
        status: 402,
        code: "PAYMENT_REQUIRED",
        message: "This Premium session isn't paid yet.",
      };
    }
  } else if (session.status !== "active") {
    return {
      ok: false,
      status: 409,
      code: "SESSION_NOT_ACTIVE",
      message: "This session can no longer open a room.",
    };
  }

  const parsedBody = createRoomBodySchema.safeParse(rawBody ?? {});
  if (!parsedBody.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: parsedBody.error.issues[0]?.message ?? "Invalid room details.",
    };
  }
  const { hostName, partnerName, message } = parsedBody.data;
  const now = deps.now ?? new Date();

  // Idempotent: the session's open room comes back with the latest names/message.
  const existing = await getRoomByHostSessionId(session.id, db);
  const current = existing ? await expireRoomIfNeeded(existing, now, db) : null;
  if (current && isOpen(current)) {
    const nextMessage = message || null;
    const updated =
      (await updateRoomById(
        current.id,
        {
          hostName,
          // Once the guest is in, the invite name no longer matters.
          ...(current.guestTokenHash ? {} : { partnerName: partnerName || null }),
          hostMessage: nextMessage,
          messageAt: nextMessage === current.hostMessage ? current.messageAt : nextMessage ? now : null,
        },
        db,
      )) ?? current;
    return {
      ok: true,
      status: 200,
      data: {
        code: updated.code,
        joinUrl: buildJoinUrl(updated.code),
        expiresAt: updated.expiresAt.toISOString(),
      },
    };
  }

  const created = await createRoom(
    {
      code: await generateUniqueRoomCode(db),
      hostSessionId: session.id,
      hostName,
      partnerName: partnerName || null,
      hostMessage: message || null,
      messageAt: message ? now : null,
      expiresAt: new Date(now.getTime() + ROOM_TTL_MS),
      status: "waiting",
    },
    db,
  );

  return {
    ok: true,
    status: 201,
    data: {
      code: created.code,
      joinUrl: buildJoinUrl(created.code),
      expiresAt: created.expiresAt.toISOString(),
    },
  };
}

export async function getPublicRoomInfo(
  rawCode: string,
  deps: RoomServiceDeps = {},
): Promise<ServiceResult<{ room: RoomInfo }>> {
  const parsedCode = roomCodeSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_ROOM_CODE",
      message: "Invalid room code.",
    };
  }

  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const found = await getRoomByCode(parsedCode.data, db);
  if (!found) {
    return {
      ok: false,
      status: 404,
      code: "ROOM_NOT_FOUND",
      message: "Room not found.",
    };
  }

  const room = await expireRoomIfNeeded(found, now, db);
  const session = await getSessionById(room.hostSessionId, db);
  if (!session) {
    return {
      ok: false,
      status: 404,
      code: "ROOM_NOT_FOUND",
      message: "Room host session not found.",
    };
  }

  return {
    ok: true,
    status: 200,
    data: { room: await toRoomInfo(room, session, db) },
  };
}

export async function joinTogetherRoom(
  rawCode: string,
  rawBody: unknown,
  clientIp: string,
  deps: RoomServiceDeps = {},
): Promise<ServiceResult<{ guestToken: string; room: RoomInfo }>> {
  const parsedCode = roomCodeSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_ROOM_CODE",
      message: "Invalid room code.",
    };
  }

  const limiter = deps.rateLimiter ?? checkRateLimit;
  const rate = limiter({
    key: `rooms:join:${clientIp}`,
    limit: ROOM_JOIN_RATE_LIMIT,
    windowMs: ROOM_JOIN_WINDOW_MS,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      message: "Too many join attempts. Please try again shortly.",
      headers: { "Retry-After": String(rate.retryAfterSec) },
    };
  }

  const parsedBody = joinRoomBodySchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: parsedBody.error.issues[0]?.message ?? "Invalid guest name.",
    };
  }

  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const found = await getRoomByCode(parsedCode.data, db);
  if (!found) {
    return {
      ok: false,
      status: 404,
      code: "ROOM_NOT_FOUND",
      message: "Room not found.",
    };
  }

  const room = await expireRoomIfNeeded(found, now, db);
  if (room.status === "expired") {
    return {
      ok: false,
      status: 410,
      code: "ROOM_EXPIRED",
      message: "This room has expired.",
    };
  }
  if (room.status === "completed") {
    return {
      ok: false,
      status: 409,
      code: "ROOM_CLOSED",
      message: "This room session has already completed.",
    };
  }
  if (room.guestTokenHash !== null) {
    return {
      ok: false,
      status: 409,
      code: "ROOM_FULL",
      message: "This room already has 2 participants.",
    };
  }

  const hostSession = await getSessionById(room.hostSessionId, db);
  if (!hostSession || hostSession.status !== "active") {
    return {
      ok: false,
      status: 409,
      code: "ROOM_NOT_ACTIVE",
      message: "Host session is not active.",
    };
  }

  const guestToken = generateSessionToken();
  const guestTokenHash = hashSessionToken(guestToken);

  const claimed = await claimGuestSlotInRoom(
    room.id,
    parsedBody.data.guestName,
    guestTokenHash,
    now,
    db,
  );
  if (!claimed) {
    // Another concurrent request claimed the slot or the room just expired
    const refreshed = await getRoomByCode(room.code, db);
    if (refreshed && (refreshed.status === "expired" || refreshed.expiresAt <= now)) {
      return {
        ok: false,
        status: 410,
        code: "ROOM_EXPIRED",
        message: "This room has expired.",
      };
    }
    return {
      ok: false,
      status: 409,
      code: "ROOM_FULL",
      message: "This room already has 2 participants.",
    };
  }

  return {
    ok: true,
    status: 201,
    data: {
      guestToken,
      room: await toRoomInfo(claimed, hostSession, db),
    },
  };
}

export async function authorizeRoomParticipant(
  rawCode: string,
  bearerToken: string | null,
  deps: RoomServiceDeps = {},
): Promise<
  | { ok: true; role: "host" | "guest"; room: RoomRow; session: SessionRow }
  | { ok: false; status: number; code: string; message: string }
> {
  const parsedCode = roomCodeSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_ROOM_CODE",
      message: "Invalid room code.",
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

  const db = deps.db ?? getDb();
  const now = deps.now ?? new Date();
  const found = await getRoomByCode(parsedCode.data, db);
  if (!found) {
    return {
      ok: false,
      status: 404,
      code: "ROOM_NOT_FOUND",
      message: "Room not found.",
    };
  }

  const room = await expireRoomIfNeeded(found, now, db);
  if (room.status === "expired") {
    return {
      ok: false,
      status: 410,
      code: "ROOM_EXPIRED",
      message: "This room has expired.",
    };
  }

  const session = await getSessionById(room.hostSessionId, db);
  if (!session) {
    return {
      ok: false,
      status: 404,
      code: "ROOM_NOT_FOUND",
      message: "Room host session not found.",
    };
  }

  if (verifySessionToken(bearerToken, session.sessionTokenHash)) {
    return { ok: true, role: "host", room, session };
  }

  if (room.guestTokenHash && verifySessionToken(bearerToken, room.guestTokenHash)) {
    return { ok: true, role: "guest", room, session };
  }

  return {
    ok: false,
    status: 403,
    code: "FORBIDDEN",
    message: "You are not a participant of this room.",
  };
}

export async function updateRoomState(
  rawCode: string,
  bearerToken: string | null,
  rawBody: unknown,
  deps: RoomServiceDeps = {},
): Promise<ServiceResult<{ room: RoomInfo; role: "host" | "guest" }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeRoomParticipant(rawCode, bearerToken, { ...deps, db });
  if (!auth.ok) return auth;

  const parsed = updateRoomBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: 'action must be "ready", "leave", or "complete".',
    };
  }

  const { action } = parsed.data;
  if (action === "complete" && auth.role !== "host") {
    return {
      ok: false,
      status: 403,
      code: "HOST_ONLY",
      message: "Only the room host can complete the room.",
    };
  }

  let patch: Partial<RoomRow> = {};
  if (action === "ready") {
    patch = { status: auth.room.guestTokenHash ? "active" : "ready" };
  } else if (action === "leave") {
    patch =
      auth.role === "guest"
        ? { guestName: null, guestTokenHash: null, status: "waiting" }
        : { status: "expired" };
  } else if (action === "complete") {
    patch = { status: "completed" };
  }

  const updated = (await updateRoomById(auth.room.id, patch, db)) ?? {
    ...auth.room,
    ...patch,
  };

  return {
    ok: true,
    status: 200,
    data: {
      room: await toRoomInfo(updated, auth.session, db),
      role: auth.role,
    },
  };
}

export async function getRoomTurnCredentials(
  rawCode: string,
  bearerToken: string | null,
  deps: RoomServiceDeps = {},
): Promise<ServiceResult<{ iceServers: IceServerConfig[] }>> {
  const auth = await authorizeRoomParticipant(rawCode, bearerToken, deps);
  if (!auth.ok) return auth;

  if (auth.room.status === "completed") {
    return {
      ok: false,
      status: 409,
      code: "ROOM_CLOSED",
      message: "This room session has already completed.",
    };
  }

  const fetchTurn = deps.fetchTurnIceServers ?? generateCloudflareTurnCredentials;
  try {
    const iceServers = await fetchTurn();
    return {
      ok: true,
      status: 200,
      data: { iceServers },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "TURN error";
    if (msg === "TURN_NOT_CONFIGURED") {
      return {
        ok: false,
        status: 503,
        code: "TURN_NOT_CONFIGURED",
        message: "Cloudflare TURN credentials are not configured on the server.",
      };
    }
    return {
      ok: false,
      status: 502,
      code: "TURN_GATEWAY_ERROR",
      message: "Unable to generate TURN credentials right now.",
    };
  }
}
