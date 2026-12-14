import { layoutOption, MAX_RETAKES, type LayoutId } from "@/lib/booth/options";
import { freeDesign } from "@/lib/frames/design";
import { FRAMES as CATALOG_FRAMES } from "@/lib/frames/catalog";
import { ApiClientError } from "./error";
import type {
  AdminFrame,
  AdminFrameBody,
  AdminWallItem,
  CreateOrderResponse,
  CreateRoomResponse,
  CreateSessionRequest,
  CreateSessionResponse,
  DateRange,
  EmailStatusResponse,
  Frame,
  FrameOverlayResponse,
  GetOrderResponse,
  GetSessionResponse,
  JoinRoomResponse,
  ModerationStatus,
  Order,
  PhotoUploadUrlRequest,
  PhotoUploadUrlResponse,
  PublicRoomInfo,
  PublicShareResponse,
  Session,
  ShareLinkResponse,
  ShareState,
  SharedStrip,
  Transaction,
  TurnCredentialsResponse,
  UpdateSessionRequest,
  UpdateSessionResponse,
  UpdateShareBody,
  WallConsentResponse,
  WallResponse,
} from "./types";

const MOCK_STORAGE_KEY = "photobooth.mock.sessions.v1";

interface StoredMockSession {
  session: Session;
  token: string;
}

const memoryStore = new Map<string, StoredMockSession>();

function readStore(): Record<string, StoredMockSession> {
  if (typeof window === "undefined") {
    return Object.fromEntries(memoryStore.entries());
  }
  try {
    const raw = window.sessionStorage.getItem(MOCK_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, StoredMockSession>) : {};
  } catch {
    return Object.fromEntries(memoryStore.entries());
  }
}

function writeStore(data: Record<string, StoredMockSession>) {
  for (const [k, v] of Object.entries(data)) {
    memoryStore.set(k, v);
  }
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Fallback to in-memory store.
  }
}

function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `mock-${Math.random().toString(36).slice(2, 10)}`;
}

export async function createSession(req: CreateSessionRequest): Promise<CreateSessionResponse> {
  if (!req.privacyConsent) {
    throw new ApiClientError(400, "VALIDATION_ERROR", "Privacy consent must be accepted.");
  }
  const id = randomId();
  const token = `mock-token-${randomId()}`;
  const session: Session = {
    id,
    tier: req.tier,
    mode: req.mode,
    booth: req.booth,
    status: req.tier === "free" ? "active" : "awaiting_payment",
    settings: { ...req.settings },
    retakes: [],
    email: req.email.trim().toLowerCase(),
    createdAt: new Date().toISOString(),
  };

  const store = readStore();
  store[id] = { session, token };
  writeStore(store);

  return { session, sessionToken: token };
}

export async function getSession(id: string, token: string): Promise<GetSessionResponse> {
  const store = readStore();
  const entry = store[id];
  if (!entry) {
    throw new ApiClientError(404, "SESSION_NOT_FOUND", "Session not found.");
  }
  if (!token || entry.token !== token) {
    throw new ApiClientError(403, "FORBIDDEN", "You do not have access to this session.");
  }
  return { session: entry.session };
}

export async function updateSession(
  id: string,
  token: string,
  req: UpdateSessionRequest,
): Promise<UpdateSessionResponse> {
  const store = readStore();
  const entry = store[id];
  if (!entry) {
    throw new ApiClientError(404, "SESSION_NOT_FOUND", "Session not found.");
  }
  if (!token || entry.token !== token) {
    throw new ApiClientError(403, "FORBIDDEN", "You do not have access to this session.");
  }

  const next: Session = {
    ...entry.session,
    settings: req.settings ? { ...entry.session.settings, ...req.settings } : entry.session.settings,
    email: req.email !== undefined ? req.email.trim().toLowerCase() : entry.session.email,
    retakes: [...entry.session.retakes],
  };

  if (req.retakePose !== undefined) {
    const poses = layoutOption((next.settings.layout as LayoutId) ?? "1x4").poses;
    if (req.retakePose < 0 || req.retakePose >= poses) {
      throw new ApiClientError(400, "INVALID_POSE", "Invalid pose index.");
    }
    while (next.retakes.length <= req.retakePose) {
      next.retakes.push(0);
    }
    if (next.retakes[req.retakePose] >= MAX_RETAKES) {
      throw new ApiClientError(
        409,
        "RETAKE_LIMIT_EXCEEDED",
        `Maximum ${MAX_RETAKES} retakes allowed per pose.`,
      );
    }
    next.retakes[req.retakePose] += 1;
  }

  store[id] = { ...entry, session: next };
  writeStore(store);
  return { session: next };
}

const mockOrders = new Map<string, Order>();

export async function createOrder(sessionId: string, token: string): Promise<CreateOrderResponse> {
  const { session } = await getSession(sessionId, token);
  if (session.tier !== "premium") {
    throw new ApiClientError(400, "INVALID_SESSION_TIER", "Orders require a Premium session.");
  }
  const order: Order = {
    orderId: `MOCK-${Date.now()}`,
    sessionId,
    amount: 15000,
    status: "pending",
    qrisString: "00020101021226610016ID.CO.MOCK.WWW01189360091400000000000215MOCKORDERID00010303UMI51440014ID.CO.QRIS.WWW0215ID10200000000010303UMI5204599953033605405150005802ID5911PHOTO BOOTH6007JAKARTA6105101106304MOCK",
    merchantName: "photo/booth",
    nmid: "MOCKNMID001",
    itemLabel: "Premium session",
    expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  };
  mockOrders.set(order.orderId, order);
  return { order };
}

export async function getOrder(orderId: string, token: string): Promise<GetOrderResponse> {
  const order = mockOrders.get(orderId);
  if (!order) {
    throw new ApiClientError(404, "ORDER_NOT_FOUND", "Order not found.");
  }
  await getSession(order.sessionId, token);
  return { order };
}

export async function getFrameOverlay(
  sessionId: string,
  token: string,
  _frameId: string,
): Promise<FrameOverlayResponse> {
  void _frameId;
  const { session } = await getSession(sessionId, token);
  if (session.tier !== "premium" || session.status !== "active") {
    throw new ApiClientError(403, "PAYMENT_REQUIRED", "Complete payment before accessing overlay.");
  }
  return {
    overlayUrl: "/mock/overlay.png",
    expiresAt: new Date(Date.now() + 120 * 1000).toISOString(),
  };
}

export async function getFrames(query?: { tier?: "free" | "premium" }): Promise<{ frames: Frame[] }> {
  const defaultSlots = freeDesign("1x4", "cream").slots.map((s) => ({
    x: s.x,
    y: s.y,
    w: s.w,
    h: s.h,
  }));
  const frames: Frame[] = CATALOG_FRAMES.filter((f) =>
    query?.tier ? f.group === query.tier : true,
  ).map((f) => ({
    id: f.slug,
    slug: f.slug,
    name: f.name,
    category: f.category,
    ...(f.badge === "BEST SELLER" ? { tag: "best-seller" as const } : f.badge === "NEW" ? { tag: "new" as const } : {}),
    tier: f.group,
    layout: "1x4",
    slots: defaultSlots,
    caption: { font: "Fraunces Italic", color: "#2b211c", y: 1580 },
    thumbnailUrl: "",
    description: f.description,
  }));
  return { frames };
}

export async function requestPhotoUploadUrl(
  sessionId: string,
  token: string,
  req: PhotoUploadUrlRequest,
): Promise<PhotoUploadUrlResponse> {
  void req;
  await getSession(sessionId, token);
  return {
    uploadUrl: "https://mock-storage.local/upload",
    photoId: randomId(),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  };
}

export async function completePhotoUpload(
  sessionId: string,
  photoId: string,
  token: string,
): Promise<{ photo: { id: string } }> {
  await getSession(sessionId, token);
  return { photo: { id: photoId } };
}

export async function sendSessionEmail(
  sessionId: string,
  token: string,
): Promise<EmailStatusResponse> {
  await getSession(sessionId, token);
  return { status: "sent", sentAt: new Date().toISOString() };
}

export async function getSessionEmailStatus(
  sessionId: string,
  token: string,
): Promise<EmailStatusResponse> {
  await getSession(sessionId, token);
  return { status: "sent", sentAt: new Date().toISOString() };
}

export const createUploadUrl = requestPhotoUploadUrl;

export async function uploadFile(): Promise<void> {
  // Mock no-op upload
}

export async function completeUpload(
  sessionId: string,
  token: string,
  photoId: string,
): Promise<void> {
  await completePhotoUpload(sessionId, photoId, token);
}

export async function sendEmail(sessionId: string, token: string): Promise<{ status: "queued" }> {
  await sendSessionEmail(sessionId, token);
  return { status: "queued" };
}

export const getEmailStatus = getSessionEmailStatus;

export async function createShare(
  sessionId: string,
  token: string,
): Promise<ShareLinkResponse & ShareState> {
  await getSession(sessionId, token);
  const slug = `mock-${sessionId.slice(0, 6)}`;
  return {
    slug,
    url: `http://localhost:3000/s/${slug}?t=mock-share-token`,
    shareToken: "mock-share-token",
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    onWall: false,
    wallStatus: "off",
  };
}

export async function getShareState(sessionId: string, token: string): Promise<ShareState> {
  return createShare(sessionId, token);
}

export async function updateShare(
  sessionId: string,
  token: string,
  body: UpdateShareBody,
): Promise<ShareState> {
  await getSession(sessionId, token);
  const slug = `mock-${sessionId.slice(0, 6)}`;
  return {
    slug,
    url: `/s/${slug}`,
    onWall: body.onWall,
    wallStatus: body.onWall ? "pending" : "off",
    displayName: body.displayName,
  };
}

export async function revokeShare(
  sessionId: string,
  token: string,
): Promise<{ revoked: true; slug: string }> {
  await getSession(sessionId, token);
  return { revoked: true, slug: `mock-${sessionId.slice(0, 6)}` };
}

export async function getShare(
  slug: string,
): Promise<PublicShareResponse & { share: SharedStrip }> {
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  return {
    slug,
    imageUrl: "/wall/sample-01.svg",
    caption: "dua kota",
    createdAt,
    expiresAt: null,
    share: {
      slug,
      imageUrl: "/wall/sample-01.svg",
      caption: "dua kota",
      createdAt,
      expiresAt,
    },
  };
}

export async function updateWallConsent(
  sessionId: string,
  token: string,
  onWall: boolean,
): Promise<WallConsentResponse> {
  await getSession(sessionId, token);
  return {
    slug: `mock-${sessionId.slice(0, 6)}`,
    onWall,
    wallStatus: "pending",
    hostConsent: onWall,
    guestConsent: false,
  };
}

export async function getWall(): Promise<WallResponse> {
  return { items: [] };
}

export async function createRoom(
  sessionId: string,
  token: string,
): Promise<CreateRoomResponse> {
  await getSession(sessionId, token);
  const code = "MOCKRM01";
  return {
    code,
    joinUrl: `http://localhost:3000/join?code=${code}`,
    expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
  };
}

export async function getRoom(code: string): Promise<{ room: PublicRoomInfo }> {
  return {
    room: {
      code,
      booth: "together",
      tier: "premium",
      status: "waiting",
      seatsLeft: 1,
      guestJoined: false,
      settings: {
        filter: "warm",
        filterIntensity: 100,
        layout: "1x4",
        countdown: 3,
        shutterSound: true,
      },
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    },
  };
}

export async function joinRoom(code: string, guestName: string): Promise<JoinRoomResponse> {
  const { room } = await getRoom(code);
  return {
    guestToken: `mock-guest-${randomId()}`,
    room: { ...room, status: "active", seatsLeft: 0, guestJoined: true, guestName },
  };
}

export async function getRoomTurn(): Promise<TurnCredentialsResponse> {
  return { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
}

export async function adminLogin(): Promise<void> {
  throw new ApiClientError(401, "UNAUTHORIZED", "Admin login requires live backend mode.");
}

export async function adminLogout(): Promise<void> {}

export async function adminMe(): Promise<{ email: string }> {
  throw new ApiClientError(401, "UNAUTHORIZED", "Admin session requires live backend mode.");
}

export async function adminListFrames(): Promise<{ frames: AdminFrame[] }> {
  return { frames: [] };
}

export async function adminCreateFrame(body: AdminFrameBody): Promise<{ frame: AdminFrame }> {
  const now = new Date().toISOString();
  return { frame: { ...body, thumbnailUrl: "", createdAt: now, updatedAt: now } };
}

export async function adminUpdateFrame(
  id: string,
  body: AdminFrameBody,
): Promise<{ frame: AdminFrame }> {
  const now = new Date().toISOString();
  return { frame: { ...body, id, thumbnailUrl: "", createdAt: now, updatedAt: now } };
}

export async function adminDeleteFrame(): Promise<void> {}

export async function adminUploadOverlay(id: string): Promise<{ frame: AdminFrame }> {
  throw new ApiClientError(404, "NOT_FOUND", `Frame ${id} requires live backend mode.`);
}

export async function adminListWall(status?: ModerationStatus): Promise<{ items: AdminWallItem[] }> {
  void status;
  return { items: [] };
}

export async function adminSetWallStatus(
  id: string,
  status: "approved" | "rejected",
): Promise<{ item: AdminWallItem }> {
  return {
    item: {
      id,
      slug: id,
      imageUrl: "/wall/sample-01.svg",
      caption: "",
      status,
      requestedAt: new Date().toISOString(),
      decidedAt: new Date().toISOString(),
    },
  };
}

export async function adminListTransactions(
  range: DateRange,
): Promise<{ transactions: Transaction[] }> {
  void range;
  return { transactions: [] };
}

export async function adminExportTransactions(
  range: DateRange,
  format: "csv" | "xlsx",
): Promise<Blob> {
  void range;
  void format;
  return new Blob([], { type: "text/csv" });
}
