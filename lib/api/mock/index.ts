import { type Api, ApiError, ERROR_CODES } from "../api";
import { withoutArt } from "@/lib/admin/frames";
import { frameSchema } from "@/lib/frames/schema";
import type {
  AdminFrame,
  AdminFrameBody,
  AdminWallItem,
  CreateSessionBody,
  EmailStatus,
  Frame,
  Order,
  PhotoKind,
  Session,
  SessionSettings,
  RoomInfo,
  ShareState,
  Transaction,
  WallItem,
  WallStatus,
} from "../types";
import { inRange, MOCK_ADMIN, SAMPLE_TRANSACTIONS, transactionsCsv } from "./admin";
import { type BlobStore, defaultBlobs } from "./blobs";
import { MOCK_FRAMES } from "./frames";
import { readScenario, type Scenario } from "./scenario";

/**
 * In-browser stand-in for the backend, same shapes as docs/API_CONTRACT.md.
 * Data lives in localStorage so a refresh behaves like a real server.
 *
 * Assumptions until the backend answers (API_CONTRACT.md, "Pertanyaan"):
 * - a Free session starts as `draft` and becomes `completed` once its
 *   `strip_png` upload is completed;
 * - the email always carries the latest completed strip;
 * - too many sessions → 429 `RATE_LIMITED`;
 * - a Premium session starts as `awaiting_payment`, may still be PATCHed then,
 *   and becomes `active` once an order is paid;
 * - `GET /orders/{id}` uses the session's bearer token.
 *
 * Payment demo: an order is paid ~8 s after it is created, as if the QR were
 * scanned. `?mock=unpaid | qris-expire | qris-fail` change that.
 *
 * Memory Wall demo: a strip sent to the wall waits for the admin panel
 * (`/admin/wall`, phase 6). `?mock=wall-auto` approves it ~10 s later instead,
 * `?mock=wall-reject` rejects it. Uploaded strips and frame art are kept on this
 * device (IndexedDB) so shared links, the wall and frames show the real picture.
 *
 * Admin (phase 6): sign in with the demo account in fixtures/admin-account.json.
 * The "cookie" is a flag in localStorage. Frames edited there are what
 * `GET /frames` returns; transactions are the orders made here plus samples.
 */

interface StoredSession {
  session: Session;
  token: string;
  photos: Record<string, { kind: PhotoKind; complete: boolean; completedAt?: number }>;
  email?: { queuedAt: number; fail: boolean; sentAt?: string };
}

interface StoredOrder {
  order: Order;
  createdAt: number;
  /** When the mock "webhook" settles it, and how. */
  settleAt: number | null;
  outcome: "paid" | "failed";
}

interface StoredShare {
  slug: string;
  createdAt: number;
  onWall: boolean;
  displayName?: string;
  /** Last time it was sent for review. */
  requestedAt?: number;
  /** When the review is (or will be) decided, and how. null = waiting for an admin. */
  decideAt: number | null;
  outcome: "approved" | "rejected";
}

interface StoredFrame {
  frame: Omit<Frame, "thumbnailUrl">;
  published: boolean;
  /** Blob key of the uploaded art. */
  overlayKey?: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredRoom {
  code: string;
  sessionId: string;
  hostName: string;
  partnerName?: string;
  message?: string;
  createdAt: number;
  expiresAt: number;
  guestName?: string;
  guestToken?: string;
}

interface Db {
  sessions: Record<string, StoredSession>;
  /** Together rooms by code (shared by every tab of this browser: the two-tab demo). */
  rooms?: Record<string, StoredRoom>;
  orders?: Record<string, StoredOrder>;
  /** By session id. */
  shares?: Record<string, StoredShare>;
  /** Last session number handed out (file names, Q23). */
  sessionCount?: number;
  /** Frames as managed in the admin panel (seeded with the six launch frames). */
  frames?: StoredFrame[];
}

export interface MockOptions {
  storage?: Pick<Storage, "getItem" | "setItem">;
  now?: () => number;
  /** Network latency in ms (0 in tests). */
  latency?: number;
  scenario?: () => Scenario | null;
  /** Uploaded files (default: IndexedDB in the browser, memory elsewhere). */
  blobs?: BlobStore;
  /** Origin of share links (default: the page's origin). */
  origin?: string;
}

const DB_KEY = "photobooth.mock-api.v1";
/** Stands in for the admin's httpOnly session cookie. */
const ADMIN_KEY = "photobooth.mock-admin.v1";
const SEEDED_AT = Date.UTC(2026, 10, 30);
/** How long the mock "email worker" takes to deliver (or fail). */
export const EMAIL_DELAY_MS = 1500;
const CAPTION_MAX = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UPLOAD_PREFIX = "mock-upload://";
export const PREMIUM_PRICE = 15000;
/** Midtrans-like QRIS lifetime (the pop-up shows ~05:00). */
export const QRIS_TTL_MS = 5 * 60 * 1000;
export const PAY_AFTER_MS = 8000;
export const FAIL_AFTER_MS = 6000;
const EXPIRE_DEMO_MS = 20000;
/** The mock "admin" approves a wall request after this long (rejects after the shorter one). */
export const WALL_APPROVE_MS = 10000;
export const WALL_REJECT_MS = 6000;
/** Saved strips (and so their share links) live 30 days. */
export const SHARE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const NAME_MAX = 20;
export const MESSAGE_MAX = 80;
/** A Together room stays open at most 30 minutes (N3). */
export const ROOM_TTL_MS = 30 * 60 * 1000;
/** Room codes skip look-alikes (0/O, 1/I/L). */
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A plausible (not payable) QRIS payload: EMVCo tags, ID, amount, merchant. */
function fakeQris(orderId: string, amount: number) {
  const tag = (id: string, v: string) => `${id}${String(v.length).padStart(2, "0")}${v}`;
  const body =
    tag("00", "01") + tag("01", "12") + tag("26", tag("00", "ID.CO.MOCK.WWW") + tag("01", orderId)) +
    tag("52", "7221") + tag("53", "360") + tag("54", String(amount)) + tag("58", "ID") +
    tag("59", "photo/booth studio") + tag("60", "JAKARTA") + "6304";
  return body + "MOCK";
}

const randomId = (prefix: string) =>
  `${prefix}_${Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => (b % 36).toString(36)).join("")}`;

function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

export function createMockApi(opts: MockOptions = {}): Api {
  // Browser only: on the server (prerender) the mock is never called, and Node's
  // own experimental localStorage must not be touched.
  const storage = opts.storage ?? (typeof window === "undefined" ? memoryStorage() : window.localStorage);
  const now = opts.now ?? Date.now;
  const scenario = opts.scenario ?? readScenario;
  const blobs = opts.blobs ?? defaultBlobs();
  const origin = () => opts.origin ?? (typeof window === "undefined" ? "http://localhost:3000" : window.location.origin);
  /** One object URL per stored file, so pictures aren't re-created on every call. */
  const urls = new Map<string, string>();
  async function blobUrl(photoId: string): Promise<string | null> {
    const cached = urls.get(photoId);
    if (cached) return cached;
    const blob = await blobs.get(photoId);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urls.set(photoId, url);
    return url;
  }

  const load = (): Db => {
    try {
      const raw = storage.getItem(DB_KEY);
      if (raw) return JSON.parse(raw) as Db;
    } catch {
      // Corrupt mock data: start over.
    }
    return { sessions: {} };
  };
  const save = (db: Db) => {
    try {
      storage.setItem(DB_KEY, JSON.stringify(db));
    } catch {
      // Storage full: the mock keeps working for this call only.
    }
  };

  /** Simulated network: latency plus the offline scenario. */
  async function net() {
    const s = scenario();
    const ms = s === "slow" ? 2500 : (opts.latency ?? 350);
    if (ms) await new Promise((r) => setTimeout(r, ms));
    if (s === "offline") throw new ApiError(0, ERROR_CODES.network, "Can't reach the booth server. Check your connection and try again.");
  }

  function authorized(db: Db, id: string, token: string): StoredSession {
    if (scenario() === "expired") throw new ApiError(410, ERROR_CODES.expired, "This booth session has expired. Let's start a new one.");
    const s = db.sessions[id];
    if (!s) throw new ApiError(404, ERROR_CODES.notFound, "We couldn't find this booth session. Let's start a new one.");
    if (s.token !== token) throw new ApiError(401, ERROR_CODES.unauthorized, "This booth session belongs to another device.");
    return s;
  }

  function validate(settings: SessionSettings, email: string | undefined) {
    if (email !== undefined && !EMAIL_RE.test(email.trim()))
      throw new ApiError(400, ERROR_CODES.validation, "That email doesn't look right.");
    if ((settings.caption ?? "").length > CAPTION_MAX)
      throw new ApiError(400, ERROR_CODES.validation, `Captions can be up to ${CAPTION_MAX} characters.`);
  }

  function emailStatus(s: StoredSession): EmailStatus | null {
    if (!s.email) return null;
    if (now() - s.email.queuedAt < EMAIL_DELAY_MS) return { status: "queued" };
    if (s.email.fail) return { status: "failed" };
    return { status: "sent", sentAt: s.email.sentAt ?? new Date(s.email.queuedAt + EMAIL_DELAY_MS).toISOString() };
  }

  /* ----- Together rooms ----- */

  function newCode(db: Db): string {
    for (;;) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
      if (!db.rooms?.[code]) return code;
    }
  }

  function roomInfo(db: Db, r: StoredRoom): RoomInfo {
    const s = db.sessions[r.sessionId]?.session;
    const expired = now() >= r.expiresAt;
    const frame = s?.settings.frameId ? framesOf(db).find((f) => f.frame.id === s.settings.frameId)?.frame : undefined;
    return {
      code: r.code,
      hostName: r.hostName,
      partnerName: r.partnerName,
      guestName: r.guestName,
      message: r.message,
      messageAt: r.message ? new Date(r.createdAt).toISOString() : undefined,
      tier: s?.tier ?? "free",
      settings: s?.settings ?? { filter: "warm", filterIntensity: 100, layout: "1x4", countdown: 3, shutterSound: true },
      frameName: s?.tier === "premium" ? frame?.name : undefined,
      status: expired ? "expired" : r.guestName ? "full" : "open",
      seatsLeft: r.guestName || expired ? 0 : 1,
      expiresAt: new Date(r.expiresAt).toISOString(),
    };
  }

  function roomOf(db: Db, code: string): StoredRoom {
    const r = db.rooms?.[code.trim().toUpperCase()];
    if (!r) throw new ApiError(404, ERROR_CODES.roomNotFound, "We couldn't find that room. Check the code with the person who invited you.");
    return r;
  }

  const cleanName = (v: string | undefined, what: string, required: boolean) => {
    const name = (v ?? "").trim().replace(/\s+/g, " ");
    if (required && !name) throw new ApiError(400, ERROR_CODES.validation, `Add ${what}.`);
    if (name.length > NAME_MAX) throw new ApiError(400, ERROR_CODES.validation, `Names can be up to ${NAME_MAX} characters.`);
    return name || undefined;
  };

  /** The newest completed strip of a session (a retake uploads a new one). */
  function latestStrip(s: StoredSession): string | null {
    let best: [string, number] | null = null;
    for (const [id, p] of Object.entries(s.photos))
      if (p.kind === "strip_png" && p.complete && (!best || (p.completedAt ?? 0) >= best[1])) best = [id, p.completedAt ?? 0];
    return best?.[0] ?? null;
  }

  function wallStatus(sh: StoredShare): WallStatus {
    if (!sh.onWall) return "off";
    if (sh.decideAt !== null && now() >= sh.decideAt) return sh.outcome;
    return "pending";
  }

  /** Sent (again) for review: waits for an admin, unless a demo scenario decides it. */
  function requestReview(sh: StoredShare) {
    const sc = scenario();
    sh.requestedAt = now();
    sh.outcome = sc === "wall-reject" ? "rejected" : "approved";
    sh.decideAt = sc === "wall-auto" ? now() + WALL_APPROVE_MS : sc === "wall-reject" ? now() + WALL_REJECT_MS : null;
  }

  /* ----- Frames (admin-managed) ----- */

  function framesOf(db: Db): StoredFrame[] {
    db.frames ??= MOCK_FRAMES.map((f) => ({
      frame: withoutArt(f),
      published: true,
      createdAt: SEEDED_AT,
      updatedAt: SEEDED_AT,
    }));
    return db.frames;
  }

  async function publicFrame(sf: StoredFrame): Promise<Frame> {
    return { ...sf.frame, thumbnailUrl: (sf.overlayKey && (await blobUrl(sf.overlayKey))) || "" };
  }

  async function adminFrame(sf: StoredFrame): Promise<AdminFrame> {
    return {
      ...(await publicFrame(sf)),
      published: sf.published,
      createdAt: new Date(sf.createdAt).toISOString(),
      updatedAt: new Date(sf.updatedAt).toISOString(),
    };
  }

  /** Same rules as frame.json (lib/frames/schema); the art is uploaded separately. */
  function checkFrame(body: AdminFrameBody) {
    const r = frameSchema.safeParse({ ...body, overlay: "art" });
    if (!r.success) {
      const issue = r.error.issues[0];
      const where = issue.path.length ? `${issue.path.join(".")}: ` : "";
      throw new ApiError(400, ERROR_CODES.validation, `${where}${issue.message}`);
    }
  }

  function adminGuard() {
    if (!storage.getItem(ADMIN_KEY)) throw new ApiError(401, ERROR_CODES.unauthorized, "Please sign in again.");
  }

  /* ----- Admin: wall ----- */

  async function adminWallItem(db: Db, sessionId: string, sh: StoredShare): Promise<AdminWallItem | null> {
    const status = wallStatus(sh);
    if (status === "off") return null;
    const s = db.sessions[sessionId];
    const photoId = s && latestStrip(s);
    const imageUrl = photoId && (await blobUrl(photoId));
    if (!imageUrl) return null;
    return {
      id: `wall_${sh.slug}`,
      slug: sh.slug,
      imageUrl,
      caption: s.session.settings.caption ?? "",
      displayName: sh.displayName,
      status,
      requestedAt: new Date(sh.requestedAt ?? sh.createdAt).toISOString(),
      decidedAt: status === "pending" || sh.decideAt === null ? undefined : new Date(sh.decideAt).toISOString(),
    };
  }

  /* ----- Admin: transactions ----- */

  function transactions(db: Db): Transaction[] {
    const real = Object.values(db.orders ?? {}).map((o): Transaction => {
      const order = settle(db, o);
      return {
        orderId: order.orderId,
        sessionId: order.sessionId,
        amount: order.amount,
        status: order.status,
        itemLabel: order.itemLabel,
        email: db.sessions[order.sessionId]?.session.email ?? "",
        createdAt: new Date(o.createdAt).toISOString(),
        paidAt: order.status === "paid" && o.settleAt !== null ? new Date(o.settleAt).toISOString() : undefined,
      };
    });
    return [...real, ...SAMPLE_TRANSACTIONS].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const shareState = (sh: StoredShare): ShareState => ({
    slug: sh.slug,
    url: `${origin()}/s/${sh.slug}`,
    onWall: sh.onWall,
    wallStatus: wallStatus(sh),
    displayName: sh.displayName,
  });

  function shareOf(db: Db, id: string): StoredShare {
    const sh = db.shares?.[id];
    if (!sh) throw new ApiError(404, ERROR_CODES.shareNotFound, "This strip doesn't have a share link yet.");
    return sh;
  }

  /** Settles the order by time (the stand-in for Midtrans + webhook). */
  function settle(db: Db, o: StoredOrder): Order {
    const t = now();
    if (o.order.status === "pending") {
      if (o.settleAt !== null && t >= o.settleAt) {
        o.order = { ...o.order, status: o.outcome };
        if (o.outcome === "paid") {
          const s = db.sessions[o.order.sessionId];
          if (s && s.session.status === "awaiting_payment") s.session = { ...s.session, status: "active" };
        }
      } else if (t >= Date.parse(o.order.expiresAt)) {
        o.order = { ...o.order, status: "expired" };
      }
    }
    return o.order;
  }

  return {
    async getFrames(query) {
      await net();
      const db = load();
      const shown = framesOf(db).filter((sf) => sf.published && (!query?.tier || sf.frame.tier === query.tier));
      return { frames: await Promise.all(shown.map(publicFrame)) };
    },

    async createOrder(id, token) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      if (s.session.tier !== "premium") throw new ApiError(409, "NOT_PREMIUM", "Only Premium sessions need a payment.");
      if (s.session.status !== "awaiting_payment")
        throw new ApiError(409, "ALREADY_PAID", "This session is already paid.");
      const sc = scenario();
      const t = now();
      const frame = framesOf(db).find((sf) => sf.frame.id === s.session.settings.frameId)?.frame;
      const orderId = randomId("ord");
      const order: Order = {
        orderId,
        sessionId: id,
        amount: PREMIUM_PRICE,
        status: "pending",
        qrisString: fakeQris(orderId, PREMIUM_PRICE),
        merchantName: "photo/booth studio",
        nmid: "ID1026331870492",
        itemLabel: `${s.session.mode === "together" ? "Premium · Together" : "Premium session"} · ${frame?.name ?? "Premium frame"}`,
        expiresAt: new Date(t + (sc === "qris-expire" ? EXPIRE_DEMO_MS : QRIS_TTL_MS)).toISOString(),
      };
      db.orders ??= {};
      db.orders[orderId] = {
        order,
        createdAt: t,
        settleAt: sc === "unpaid" || sc === "qris-expire" ? null : t + (sc === "qris-fail" ? FAIL_AFTER_MS : PAY_AFTER_MS),
        outcome: sc === "qris-fail" ? "failed" : "paid",
      };
      save(db);
      return { order };
    },

    async getOrder(orderId, token) {
      await net();
      const db = load();
      const o = db.orders?.[orderId];
      if (!o) throw new ApiError(404, "ORDER_NOT_FOUND", "We couldn't find this payment. Let's make a new QR.");
      authorized(db, o.order.sessionId, token);
      const order = settle(db, o);
      save(db);
      return { order };
    },

    async createSession(body: CreateSessionBody) {
      await net();
      if (scenario() === "rate-limit")
        throw new ApiError(429, ERROR_CODES.rateLimited, "Too many strips from this network. Please wait a minute and try again.");
      if (body.privacyConsent !== true) throw new ApiError(400, ERROR_CODES.validation, "Please agree to the Privacy Policy.");
      if (!body.email) throw new ApiError(400, ERROR_CODES.validation, "Add an email so we can send your strip.");
      validate(body.settings, body.email);
      const db = load();
      db.sessionCount = (db.sessionCount ?? 0) + 1;
      const session: Session = {
        id: randomId("ses"),
        number: db.sessionCount,
        tier: body.tier,
        mode: body.mode,
        booth: body.booth,
        status: body.tier === "premium" ? "awaiting_payment" : "draft",
        settings: body.settings,
        email: body.email.trim(),
        createdAt: new Date(now()).toISOString(),
      };
      const sessionToken = randomId("tok");
      db.sessions[session.id] = { session, token: sessionToken, photos: {} };
      save(db);
      return { session, sessionToken };
    },

    async getSession(id, token) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      // A payment may have landed since the last poll.
      Object.values(db.orders ?? {})
        .filter((o) => o.order.sessionId === id)
        .forEach((o) => settle(db, o));
      save(db);
      return { session: s.session };
    },

    async updateSession(id, token, body) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      // Premium may still change frame/filter/caption after paying, before the strip exists (Q9).
      if (s.session.status !== "draft" && s.session.status !== "awaiting_payment" && s.session.status !== "active")
        throw new ApiError(409, ERROR_CODES.notDraft, "This strip is already developed, so its settings can't change.");
      validate(body.settings ?? s.session.settings, body.email);
      s.session = {
        ...s.session,
        settings: body.settings ?? s.session.settings,
        email: body.email?.trim() ?? s.session.email,
      };
      save(db);
      return { session: s.session };
    },

    async createUploadUrl(id, token, body) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      if (s.session.status === "awaiting_payment")
        throw new ApiError(402, ERROR_CODES.paymentRequired, "This Premium session isn't paid yet.");
      if (!body.size || body.size > 20 * 1024 * 1024)
        throw new ApiError(400, ERROR_CODES.validation, "That file is too large to save.");
      const photoId = randomId("pho");
      s.photos[photoId] = { kind: body.kind, complete: false };
      save(db);
      return { uploadUrl: `${UPLOAD_PREFIX}${id}/${photoId}`, photoId };
    },

    async uploadFile(uploadUrl, file) {
      await net();
      if (!uploadUrl.startsWith(UPLOAD_PREFIX) || !file.size || scenario() === "upload-fail")
        throw new ApiError(500, ERROR_CODES.uploadFailed, "We couldn't save your strip. Please try again.");
      const photoId = uploadUrl.slice(uploadUrl.lastIndexOf("/") + 1);
      // Storage refused (private mode, quota): the strip still counts as saved.
      await blobs.put(photoId, file).catch(() => undefined);
    },

    async completeUpload(id, token, photoId) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      const photo = s.photos[photoId];
      if (!photo) throw new ApiError(404, "PHOTO_NOT_FOUND", "We couldn't find that upload. Please try again.");
      photo.complete = true;
      photo.completedAt = now();
      // A retake changes the picture on the wall, so it is reviewed again (Q15).
      const sh = db.shares?.[id];
      if (photo.kind === "strip_png" && sh?.onWall) requestReview(sh);
      if (photo.kind === "strip_png" && (s.session.status === "draft" || s.session.status === "active"))
        s.session = { ...s.session, status: "completed" };
      save(db);
    },

    async sendEmail(id, token) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      if (!Object.values(s.photos).some((p) => p.kind === "strip_png" && p.complete))
        throw new ApiError(409, "NO_STRIP", "Your strip isn't saved yet, so there's nothing to send.");
      s.email = { queuedAt: now(), fail: scenario() === "email-fail" };
      save(db);
      return { status: "queued" as const };
    },

    async getEmailStatus(id, token) {
      await net();
      const s = authorized(load(), id, token);
      const status = emailStatus(s);
      if (!status) throw new ApiError(404, "EMAIL_NOT_FOUND", "No email has been sent for this strip yet.");
      return status;
    },

    async createShare(id, token) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      if (!latestStrip(s)) throw new ApiError(409, "NO_STRIP", "Your strip isn't saved yet, so there's nothing to share.");
      db.shares ??= {};
      // Idempotent: one link per session; a retake keeps the link and shows the new strip.
      const sh = (db.shares[id] ??= {
        slug: randomId("s").slice(2, 8),
        createdAt: now(),
        onWall: false,
        decideAt: null,
        outcome: "approved",
      });
      save(db);
      return shareState(sh);
    },

    async getShareState(id, token) {
      await net();
      const db = load();
      authorized(db, id, token);
      return shareState(shareOf(db, id));
    },

    async updateShare(id, token, body) {
      await net();
      const db = load();
      authorized(db, id, token);
      const sh = shareOf(db, id);
      const name = body.displayName?.trim() || undefined;
      if (name && name.length > NAME_MAX)
        throw new ApiError(400, ERROR_CODES.validation, `Names can be up to ${NAME_MAX} characters.`);
      if (!body.onWall) {
        sh.onWall = false;
        sh.decideAt = null;
      } else if (!sh.onWall || name !== sh.displayName) {
        // A new (or changed) request goes back to review.
        sh.onWall = true;
        sh.displayName = name;
        requestReview(sh);
      }
      save(db);
      return shareState(sh);
    },

    async getShare(slug) {
      await net();
      const db = load();
      const entry = Object.entries(db.shares ?? {}).find(([, sh]) => sh.slug === slug);
      const gone = () => new ApiError(404, ERROR_CODES.shareNotFound, "We couldn't find this strip. The link may be mistyped.");
      if (!entry) throw gone();
      const [sessionId, sh] = entry;
      const s = db.sessions[sessionId];
      const photoId = s && latestStrip(s);
      if (now() - sh.createdAt > SHARE_TTL_MS)
        throw new ApiError(410, ERROR_CODES.shareExpired, "This strip was shared more than 30 days ago, so it has been deleted.");
      const imageUrl = photoId && (await blobUrl(photoId));
      if (!imageUrl) throw gone();
      return {
        share: {
          slug,
          imageUrl,
          caption: s.session.settings.caption || undefined,
          createdAt: new Date(sh.createdAt).toISOString(),
          expiresAt: new Date(sh.createdAt + SHARE_TTL_MS).toISOString(),
        },
      };
    },

    async getWall(limit) {
      await net();
      const db = load();
      const approved = Object.entries(db.shares ?? {})
        .filter(([, sh]) => wallStatus(sh) === "approved")
        .sort(([, a], [, b]) => (b.decideAt ?? 0) - (a.decideAt ?? 0));
      const items: WallItem[] = [];
      for (const [sessionId, sh] of approved) {
        if (items.length >= limit) break;
        const s = db.sessions[sessionId];
        const photoId = s && latestStrip(s);
        const imageUrl = photoId && (await blobUrl(photoId));
        if (!imageUrl) continue;
        items.push({
          id: `wall_${sh.slug}`,
          imageUrl,
          caption: s.session.settings.caption ?? "",
          handle: sh.displayName,
          approvedAt: new Date(sh.decideAt!).toISOString(),
        });
      }
      return { items };
    },

    async getFrameOverlay(id, token, frameId) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      const sf = framesOf(db).find((f) => f.frame.id === frameId);
      // Free frames are free for every session; Premium art only after payment (T2, Q24).
      const paid = s.session.tier === "premium" && (s.session.status === "active" || s.session.status === "completed");
      if (sf?.frame.tier !== "free" && !paid) throw new ApiError(402, ERROR_CODES.paymentRequired, "This Premium session isn't paid yet.");
      const overlayUrl = sf?.overlayKey && (await blobUrl(sf.overlayKey));
      if (!overlayUrl) throw new ApiError(404, "OVERLAY_NOT_FOUND", "This frame has no art to download.");
      return { overlayUrl, expiresAt: new Date(now() + 60 * 60 * 1000).toISOString() };
    },

    async createRoom(id, token, body) {
      await net();
      const db = load();
      const s = authorized(db, id, token);
      if (s.session.mode !== "together") throw new ApiError(409, "NOT_TOGETHER", "This session isn't a Together booth.");
      if (s.session.status === "awaiting_payment")
        throw new ApiError(402, ERROR_CODES.paymentRequired, "This Premium session isn't paid yet.");
      const hostName = cleanName(body.hostName, "your name", true)!;
      const partnerName = cleanName(body.partnerName, "their name", false);
      const message = body.message?.trim().slice(0, MESSAGE_MAX) || undefined;
      db.rooms ??= {};
      // Idempotent: the open room of this session, with the latest names.
      let room = Object.values(db.rooms).find((r) => r.sessionId === id && now() < r.expiresAt);
      if (room) Object.assign(room, { hostName, partnerName: room.guestName ? room.partnerName : partnerName, message });
      else {
        room = { code: newCode(db), sessionId: id, hostName, partnerName, message, createdAt: now(), expiresAt: now() + ROOM_TTL_MS };
        db.rooms[room.code] = room;
      }
      save(db);
      return { code: room.code, joinUrl: `${origin()}/t/${room.code}`, expiresAt: new Date(room.expiresAt).toISOString() };
    },

    async getRoom(code) {
      await net();
      const db = load();
      return { room: roomInfo(db, roomOf(db, code)) };
    },

    async joinRoom(code, guestName) {
      await net();
      const db = load();
      const r = roomOf(db, code);
      if (now() >= r.expiresAt) throw new ApiError(410, ERROR_CODES.roomExpired, "This room has closed. Ask for a new link.");
      if (r.guestName) throw new ApiError(409, ERROR_CODES.roomFull, "Someone already took this seat. The booth fits two.");
      r.guestName = cleanName(guestName, "your name", true);
      r.guestToken = randomId("gst");
      save(db);
      return { guestToken: r.guestToken, room: roomInfo(db, r) };
    },

    async getIceServers() {
      await net();
      // The mock's two tabs share one machine: no relay needed.
      return { iceServers: [] };
    },

    async adminLogin(email, password) {
      await net();
      if (email.trim().toLowerCase() !== MOCK_ADMIN.email || password !== MOCK_ADMIN.password)
        throw new ApiError(401, "INVALID_LOGIN", "That email and password don't match.");
      storage.setItem(ADMIN_KEY, MOCK_ADMIN.email);
    },

    async adminLogout() {
      await net();
      storage.setItem(ADMIN_KEY, "");
    },

    async adminMe() {
      await net();
      adminGuard();
      return { email: storage.getItem(ADMIN_KEY)! };
    },

    async adminListFrames() {
      await net();
      adminGuard();
      const db = load();
      const frames = await Promise.all(framesOf(db).map(adminFrame));
      save(db);
      return { frames };
    },

    async adminCreateFrame(body) {
      await net();
      adminGuard();
      checkFrame(body);
      const db = load();
      const list = framesOf(db);
      if (list.some((sf) => sf.frame.id === body.id))
        throw new ApiError(409, "FRAME_EXISTS", `A frame with the id "${body.id}" already exists.`);
      const { published, ...frame } = body;
      const sf: StoredFrame = { frame, published, createdAt: now(), updatedAt: now() };
      list.push(sf);
      save(db);
      return { frame: await adminFrame(sf) };
    },

    async adminUpdateFrame(id, body) {
      await net();
      adminGuard();
      if (body.id !== id) throw new ApiError(400, ERROR_CODES.validation, "A frame's id can't change.");
      checkFrame(body);
      const db = load();
      const sf = framesOf(db).find((f) => f.frame.id === id);
      if (!sf) throw new ApiError(404, "FRAME_NOT_FOUND", "This frame doesn't exist any more.");
      const { published, ...frame } = body;
      Object.assign(sf, { frame, published, updatedAt: now() });
      save(db);
      return { frame: await adminFrame(sf) };
    },

    async adminDeleteFrame(id) {
      await net();
      adminGuard();
      const db = load();
      db.frames = framesOf(db).filter((sf) => sf.frame.id !== id);
      save(db);
    },

    async adminUploadOverlay(id, png) {
      await net();
      adminGuard();
      if (png.type !== "image/png" || !png.size || png.size > 15 * 1024 * 1024)
        throw new ApiError(400, ERROR_CODES.validation, "Frame art must be a PNG under 15 MB.");
      const db = load();
      const sf = framesOf(db).find((f) => f.frame.id === id);
      if (!sf) throw new ApiError(404, "FRAME_NOT_FOUND", "This frame doesn't exist any more.");
      const key = `overlay_${id}_${now()}`;
      await blobs.put(key, png);
      Object.assign(sf, { overlayKey: key, updatedAt: now() });
      save(db);
      return { frame: await adminFrame(sf) };
    },

    async adminListWall(status) {
      await net();
      adminGuard();
      const db = load();
      const items = (
        await Promise.all(Object.entries(db.shares ?? {}).map(([sessionId, sh]) => adminWallItem(db, sessionId, sh)))
      ).filter((i): i is AdminWallItem => !!i && (!status || i.status === status));
      // The queue is first come, first served; decided strips are newest first.
      items.sort((a, b) =>
        a.status === "pending" && b.status === "pending"
          ? a.requestedAt.localeCompare(b.requestedAt)
          : (b.decidedAt ?? b.requestedAt).localeCompare(a.decidedAt ?? a.requestedAt),
      );
      return { items };
    },

    async adminSetWallStatus(id, status) {
      await net();
      adminGuard();
      const db = load();
      const entry = Object.entries(db.shares ?? {}).find(([, sh]) => `wall_${sh.slug}` === id && sh.onWall);
      if (!entry) throw new ApiError(404, "WALL_ITEM_NOT_FOUND", "This strip is no longer on the wall list.");
      const [sessionId, sh] = entry;
      sh.outcome = status;
      sh.decideAt = now();
      save(db);
      const item = await adminWallItem(db, sessionId, sh);
      if (!item) throw new ApiError(404, "WALL_ITEM_NOT_FOUND", "This strip is no longer on the wall list.");
      return { item };
    },

    async adminListTransactions(range) {
      await net();
      adminGuard();
      const db = load();
      const list = transactions(db).filter((t) => inRange(t.createdAt, range));
      save(db);
      return { transactions: list };
    },

    async adminExportTransactions(range, format) {
      await net();
      adminGuard();
      if (format === "xlsx")
        throw new ApiError(501, ERROR_CODES.exportUnavailable, "XLSX comes from the server. In this demo, download the CSV (Excel opens it too).");
      const db = load();
      const csv = transactionsCsv(transactions(db).filter((t) => inRange(t.createdAt, range)));
      return new Blob([csv], { type: "text/csv;charset=utf-8" });
    },
  };
}

export const mockApi = createMockApi();
