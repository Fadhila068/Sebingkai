import type {
  AdminFrame,
  AdminFrameBody,
  AdminWallItem,
  CreateRoomBody,
  CreateSessionBody,
  DateRange,
  JoinRoomResponse,
  RoomCreated,
  RoomInfo,
  CreateSessionResponse,
  EmailStatus,
  Frame,
  Order,
  Session,
  ShareState,
  SharedStrip,
  UpdateSessionBody,
  UpdateShareBody,
  UploadUrlBody,
  UploadUrlResponse,
  ModerationStatus,
  Transaction,
  WallItem,
} from "./types";

/**
 * What the UI may ask the backend. Implemented by the live client (`client.ts`,
 * talks to `/api`) and the mock (`mock/`); components only see this interface.
 */
export interface Api {
  /** Published frames (`GET /frames?tier=`). */
  getFrames(query?: { tier?: "free" | "premium" }): Promise<{ frames: Frame[] }>;

  /** Premium: a fresh dynamic QRIS for the session (`POST /sessions/{id}/orders`). */
  createOrder(id: string, token: string): Promise<{ order: Order }>;
  /** Polled every 3 s and on "I'VE PAID". Paid comes only from the backend's webhook. */
  getOrder(orderId: string, token: string): Promise<{ order: Order }>;

  createSession(body: CreateSessionBody): Promise<CreateSessionResponse>;
  getSession(id: string, token: string): Promise<{ session: Session }>;
  updateSession(id: string, token: string, body: UpdateSessionBody): Promise<{ session: Session }>;

  createUploadUrl(id: string, token: string, body: UploadUrlBody): Promise<UploadUrlResponse>;
  /** PUT the bytes to the signed URL from `createUploadUrl`. */
  uploadFile(uploadUrl: string, file: Blob): Promise<void>;
  completeUpload(id: string, token: string, photoId: string): Promise<void>;

  sendEmail(id: string, token: string): Promise<{ status: "queued" }>;
  getEmailStatus(id: string, token: string): Promise<EmailStatus>;

  /** The session's share link, created on first call (`POST /sessions/{id}/share`, idempotent). */
  createShare(id: string, token: string): Promise<ShareState>;
  /** Share link + Memory Wall review state (`GET /sessions/{id}/share`, proposal Q13). */
  getShareState(id: string, token: string): Promise<ShareState>;
  /** Opt in/out of the Memory Wall (`PATCH /sessions/{id}/share`). */
  updateShare(id: string, token: string, body: UpdateShareBody): Promise<ShareState>;
  /** Public page of a shared strip (`GET /shares/{slug}`), no auth. */
  getShare(slug: string): Promise<{ share: SharedStrip }>;
  /** Approved strips, newest first (`GET /wall?limit=`), no auth. */
  getWall(limit: number): Promise<{ items: WallItem[] }>;

  /** Full-resolution frame art, only for a paid Premium session (`GET /sessions/{id}/frames/{frameId}/overlay`). */
  getFrameOverlay(id: string, token: string, frameId: string): Promise<{ overlayUrl: string; expiresAt: string }>;

  /* Admin (§7). Signed in with an httpOnly cookie, so no token is passed around. */
  adminLogin(email: string, password: string): Promise<void>;
  adminLogout(): Promise<void>;
  /** 401 when not signed in. */
  adminMe(): Promise<{ email: string }>;
  adminListFrames(): Promise<{ frames: AdminFrame[] }>;
  adminCreateFrame(body: AdminFrameBody): Promise<{ frame: AdminFrame }>;
  adminUpdateFrame(id: string, body: AdminFrameBody): Promise<{ frame: AdminFrame }>;
  adminDeleteFrame(id: string): Promise<void>;
  /** Frame art: a PNG the size of the strip (`PUT /admin/frames/{id}/overlay`, proposal Q17). */
  adminUploadOverlay(id: string, png: Blob): Promise<{ frame: AdminFrame }>;
  adminListWall(status?: ModerationStatus): Promise<{ items: AdminWallItem[] }>;
  adminSetWallStatus(id: string, status: "approved" | "rejected"): Promise<{ item: AdminWallItem }>;
  adminListTransactions(range: DateRange): Promise<{ transactions: Transaction[] }>;
  adminExportTransactions(range: DateRange, format: "csv" | "xlsx"): Promise<Blob>;

  /* Together (§6). */
  /** Host opens the room for this session (idempotent while it is open; Premium only once paid). */
  createRoom(id: string, token: string, body: CreateRoomBody): Promise<RoomCreated>;
  /** Join screen + lobby: who is in, what was picked. No auth. Code is case-insensitive. */
  getRoom(code: string): Promise<{ room: RoomInfo }>;
  /** Guest takes the seat (name ≤ 20). */
  joinRoom(code: string, guestName: string): Promise<JoinRoomResponse>;
  /** STUN/TURN for the video line (`GET /rooms/{code}/turn`, valid ~1 h). */
  getIceServers(code: string): Promise<{ iceServers: RTCIceServer[] }>;
}

/** Error codes the UI reacts to. Anything else is shown with its message. */
export const ERROR_CODES = {
  network: "NETWORK_ERROR",
  validation: "VALIDATION_ERROR",
  notFound: "SESSION_NOT_FOUND",
  expired: "SESSION_EXPIRED",
  notDraft: "SESSION_NOT_DRAFT",
  unauthorized: "UNAUTHORIZED",
  rateLimited: "RATE_LIMITED",
  uploadFailed: "UPLOAD_FAILED",
  paymentRequired: "PAYMENT_REQUIRED",
  shareNotFound: "SHARE_NOT_FOUND",
  shareExpired: "SHARE_EXPIRED",
  exportUnavailable: "EXPORT_UNAVAILABLE",
  roomNotFound: "ROOM_NOT_FOUND",
  roomFull: "ROOM_FULL",
  roomExpired: "ROOM_EXPIRED",
} as const;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** The session can't be used any more: start over from Step 01. */
  get sessionGone() {
    return (
      this.status === 404 ||
      this.status === 410 ||
      this.status === 401 ||
      this.code === ERROR_CODES.notFound ||
      this.code === ERROR_CODES.expired
    );
  }
}

/** A message that is safe to put on screen for any thrown value. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return "Something went wrong. Check your connection and try again.";
}
