/**
 * Request/response types shared with the backend, mirroring docs/API_CONTRACT.md.
 * Covers frames, sessions, photo upload, email, orders (phase 4) and share/wall
 * (phase 5); rooms (7) are added with their screens.
 */

export type Booth = "free" | "premium" | "frame" | "filter" | "together";
export type Tier = "free" | "premium";
export type Mode = "single" | "together";
export type FilterId = "original" | "warm" | "bw" | "film" | "sepia" | "soft-glow" | "faded-90s" | "cool-blue";
export type FrameColor = "curtain-red" | "ink" | "cream" | "sage" | "mustard" | "mauve";
/** Free: "1x4" | "2x2" | "1x3". Premium: whatever the frame defines. */
export type Layout = string;

/** `GET /frames` (§1). Slots are in the 600×1800 base canvas; poses = slots (K11). */
export interface Frame {
  id: string;
  name: string;
  category: "classic" | "seasonal" | "celebration";
  tag?: "best-seller" | "new";
  tier: Tier;
  layout: string;
  slots: { x: number; y: number; w: number; h: number }[];
  caption: { font: string; color: string; y: number } | null;
  /** Low-res, public. */
  thumbnailUrl: string;
  description?: string;
}

/** `POST /sessions/{id}/orders`, `GET /orders/{orderId}` (§3). */
export type OrderStatus = "pending" | "paid" | "expired" | "failed";

export interface Order {
  orderId: string;
  sessionId: string;
  amount: number;
  status: OrderStatus;
  /** Raw QRIS string; the frontend renders the QR itself (K27). */
  qrisString: string;
  merchantName: string;
  nmid: string;
  itemLabel: string;
  expiresAt: string;
}

export type SessionStatus ="draft" | "awaiting_payment" | "active" | "completed" | "expired";

export interface SessionSettings {
  frameId?: string;
  frameColor?: FrameColor;
  filter: FilterId;
  /** 0–100 */
  filterIntensity: number;
  /** Glow (beauty) strength 0–100 on top of the filter; absent = off (proposal Q22). */
  glow?: number;
  layout: Layout;
  caption?: string;
  countdown: 3 | 5 | 10;
  shutterSound: boolean;
}

export interface Session {
  id: string;
  /** Running number of the session (0042), used in file names (proposal Q23). */
  number?: number;
  tier: Tier;
  mode: Mode;
  booth: Booth;
  status: SessionStatus;
  settings: SessionSettings;
  email?: string;
  createdAt: string;
}

/** `POST /sessions` (§2). */
export interface CreateSessionBody {
  booth: Booth;
  tier: Tier;
  mode: Mode;
  settings: SessionSettings;
  email: string;
  privacyConsent: true;
}

export interface CreateSessionResponse {
  session: Session;
  sessionToken: string;
}

/** `PATCH /sessions/{id}` (§2): only while the session is a draft. */
export interface UpdateSessionBody {
  settings?: SessionSettings;
  email?: string;
}

/** `POST /sessions/{id}/photos/upload-url` (§4). */
export type PhotoKind = "strip_png" | "gif" | "pdf";

export interface UploadUrlBody {
  kind: PhotoKind;
  contentType: string;
  size: number;
}

export interface UploadUrlResponse {
  uploadUrl: string;
  photoId: string;
}

/** `GET /sessions/{id}/email` (§4). */
export type EmailState = "queued" | "sent" | "failed";

export interface EmailStatus {
  status: EmailState;
  sentAt?: string;
}

/** Error body for every non-2xx response. */
export interface ApiErrorBody {
  error: { code: string; message: string };
}

/**
 * `GET /wall?limit=12` (API_CONTRACT.md §5). Only admin-approved strips are ever returned.
 * `imageUrl` is the whole strip (owner decision, 10 Dec 2026); `handle` is the optional
 * name the owner typed in Keep.
 */
export interface WallItem {
  id: string;
  imageUrl: string;
  caption: string;
  handle?: string;
  approvedAt: string;
}

/** Memory Wall review state of one shared strip (frontend proposal Q13). */
export type WallStatus = "off" | "pending" | "approved" | "rejected";

/**
 * `POST|GET|PATCH /sessions/{id}/share` (§5 + proposals Q12–Q13): the session's
 * share link and where its Memory Wall request stands. POST is idempotent.
 */
export interface ShareState {
  slug: string;
  /** Full public link, `…/s/{slug}`. */
  url: string;
  onWall: boolean;
  wallStatus: WallStatus;
  /** Optional name under the strip on the wall (≤ 20 characters). */
  displayName?: string;
}

/** `PATCH /sessions/{id}/share`. Turning it on (again) sends the strip for review. */
export interface UpdateShareBody {
  onWall: boolean;
  displayName?: string;
}

/** `GET /shares/{slug}` (§5, shape proposed in Q14): the public strip. */
export interface SharedStrip {
  slug: string;
  /** The latest saved strip PNG. */
  imageUrl: string;
  caption?: string;
  createdAt: string;
  /** Strips are deleted after 30 days; the link stops working then. */
  expiresAt: string;
}

/* ---------- Admin (API_CONTRACT.md §7, phase 6) ---------- */

/** A frame as the admin sees it: unpublished ones too. `thumbnailUrl` is empty until art is uploaded. */
export interface AdminFrame extends Frame {
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

/** `POST /admin/frames` and `PATCH /admin/frames/{id}`; the art goes up separately (proposal Q17). */
export type AdminFrameBody = Omit<Frame, "thumbnailUrl"> & { published: boolean };

export type ModerationStatus = "pending" | "approved" | "rejected";

/** `GET /admin/wall?status=`: one strip someone switched the wall on for. */
export interface AdminWallItem {
  id: string;
  slug: string;
  imageUrl: string;
  caption: string;
  displayName?: string;
  status: ModerationStatus;
  requestedAt: string;
  decidedAt?: string;
}

export type TransactionStatus = OrderStatus | "flagged";

/** `GET /admin/transactions?from=&to=` (shape proposed in Q18). */
export interface Transaction {
  orderId: string;
  sessionId: string;
  amount: number;
  status: TransactionStatus;
  itemLabel: string;
  email: string;
  createdAt: string;
  paidAt?: string;
}

/** Inclusive day range, `YYYY-MM-DD` (local day of the admin). */
export interface DateRange {
  from?: string;
  to?: string;
}

/* ---------- Together rooms (API_CONTRACT.md §6, phase 7) ---------- */

/** `POST /sessions/{id}/room` body (names + message proposed in Q25). */
export interface CreateRoomBody {
  /** Shown on the strip under the host's photos and in the lobby (≤ 20). */
  hostName: string;
  /** Who the host is inviting; pre-fills the guest's "Join as" (≤ 20). */
  partnerName?: string;
  /** Short note shown on the guest's Join screen (≤ 80). */
  message?: string;
}

export interface RoomCreated {
  code: string;
  joinUrl: string;
  expiresAt: string;
}

export type RoomStatus = "open" | "full" | "expired";

/** `GET /rooms/{code}` (shape proposed in Q26): what the Join screen and the lobby show. */
export interface RoomInfo {
  code: string;
  hostName: string;
  partnerName?: string;
  /** Set once the guest has joined. */
  guestName?: string;
  message?: string;
  messageAt?: string;
  tier: Tier;
  settings: SessionSettings;
  /** Name of the Premium frame, for "Premium · Together · Retro Film". */
  frameName?: string;
  status: RoomStatus;
  seatsLeft: number;
  expiresAt: string;
}

/** `POST /rooms/{code}/join`. */
export interface JoinRoomResponse {
  guestToken: string;
  room: RoomInfo;
}
