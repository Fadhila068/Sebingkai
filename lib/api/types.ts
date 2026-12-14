import type { BoothId, Countdown, FrameColor } from "@/lib/booth/options";
import type { FilterId } from "@/lib/filters/matrix";

/**
 * Request/response types shared with the backend, mirroring docs/API_CONTRACT.md.
 */

export type Booth = BoothId;
export type Tier = "free" | "premium";
export type Mode = "single" | "together";
export type Layout = "1x4" | "2x2" | "1x3" | string;
export type SessionStatus = "draft" | "awaiting_payment" | "active" | "completed" | "expired";
export type { FilterId, FrameColor };

export interface Frame {
  id: string;
  slug?: string;
  name: string;
  category: "classic" | "seasonal" | "celebration" | "color";
  tag?: "best-seller" | "new";
  tier: Tier;
  layout: string;
  slots: { x: number; y: number; w: number; h: number }[];
  caption: { font: string; color: string; y: number } | null;
  thumbnailUrl: string;
  description?: string;
}

export interface FrameDto {
  id: string;
  slug: string;
  name: string;
  category: "classic" | "seasonal" | "celebration" | "color";
  tag?: "best-seller" | "new";
  tier: Tier;
  layout: string;
  slots: { x: number; y: number; w: number; h: number }[];
  caption: { font: string; color: string; y: number } | null;
  thumbnailUrl: string;
  description?: string;
}

export type OrderStatus = "pending" | "paid" | "expired" | "failed";

export interface Order {
  orderId: string;
  sessionId: string;
  amount: number;
  status: OrderStatus;
  qrisString: string;
  merchantName: string;
  nmid: string;
  itemLabel: string;
  expiresAt: string;
}

export interface SessionSettings {
  frameId?: string;
  frameColor?: FrameColor;
  filter: FilterId;
  filterIntensity: number;
  glow?: number;
  layout: Layout;
  caption?: string;
  countdown: Countdown;
  shutterSound: boolean;
}

export interface Session {
  id: string;
  number?: number;
  tier: Tier;
  mode: Mode;
  booth: Booth;
  status: SessionStatus;
  settings: SessionSettings;
  retakes: number[];
  email?: string;
  createdAt: string;
}

export interface CreateSessionRequest {
  booth: Booth;
  tier: Tier;
  mode: Mode;
  settings: SessionSettings;
  email: string;
  privacyConsent: true;
}

export type CreateSessionBody = CreateSessionRequest;

export interface CreateSessionResponse {
  session: Session;
  sessionToken: string;
}

export interface GetSessionResponse {
  session: Session;
}

export interface UpdateSessionRequest {
  settings?: Partial<SessionSettings>;
  email?: string;
  retakePose?: number;
}

export type UpdateSessionBody = UpdateSessionRequest;

export interface UpdateSessionResponse {
  session: Session;
}

export interface CreateOrderResponse {
  order: Order;
}

export interface GetOrderResponse {
  order: Order;
}

export interface FramesListResponse {
  frames: FrameDto[];
}

export interface FrameDetailResponse {
  frame: FrameDto;
}

export interface FrameOverlayResponse {
  overlayUrl: string;
  expiresAt: string;
}

export type PhotoKind = "strip_png" | "gif" | "pdf";

export interface PhotoUploadUrlRequest {
  kind: PhotoKind;
  contentType: string;
  size: number;
}

export type UploadUrlBody = PhotoUploadUrlRequest;

export interface PhotoUploadUrlResponse {
  uploadUrl: string;
  photoId: string;
  expiresAt?: string;
}

export type UploadUrlResponse = PhotoUploadUrlResponse;

export type EmailState = "queued" | "sent" | "failed";

export interface EmailStatusResponse {
  status: EmailState;
  sentAt?: string;
}

export type EmailStatus = EmailStatusResponse;

export interface ShareLinkResponse {
  slug: string;
  url: string;
  shareToken: string;
  expiresAt: string;
}

export interface PublicShareResponse {
  slug: string;
  imageUrl: string;
  caption: string;
  createdAt: string;
  expiresAt: string | null;
}

export type WallStatus = "off" | "pending" | "approved" | "rejected";

export interface ShareState {
  slug: string;
  url: string;
  onWall: boolean;
  wallStatus: WallStatus;
  displayName?: string;
  shareToken?: string;
}

export interface UpdateShareBody {
  onWall: boolean;
  displayName?: string;
}

export interface SharedStrip {
  slug: string;
  imageUrl: string;
  caption?: string;
  createdAt: string;
  expiresAt: string;
}

export interface WallConsentResponse {
  slug: string;
  onWall: boolean;
  wallStatus: "pending" | "approved" | "rejected";
  hostConsent: boolean;
  guestConsent: boolean;
}

export interface WallItem {
  id: string;
  imageUrl: string;
  caption: string;
  handle?: string;
  approvedAt: string;
}

export interface WallResponse {
  items: WallItem[];
}

export interface CreateRoomResponse {
  code: string;
  joinUrl: string;
  expiresAt: string;
}

export interface PublicRoomInfo {
  code: string;
  booth: Booth;
  tier: Tier;
  status: "waiting" | "ready" | "active" | "completed" | "expired";
  seatsLeft: number;
  guestJoined: boolean;
  guestName?: string;
  hostMessage?: string;
  settings: SessionSettings;
  expiresAt: string;
}

export interface JoinRoomResponse {
  guestToken: string;
  room: PublicRoomInfo;
}

export interface TurnCredentialsResponse {
  iceServers: { urls: string | string[]; username?: string; credential?: string }[];
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}

export interface AdminFrame extends Frame {
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export type AdminFrameBody = Omit<Frame, "thumbnailUrl"> & { published: boolean };

export type ModerationStatus = "pending" | "approved" | "rejected";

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

export interface DateRange {
  from?: string;
  to?: string;
}
