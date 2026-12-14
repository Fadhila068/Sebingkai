import { ApiClientError, isApiErrorBody } from "./error";
import { ERROR_CODES } from "./api";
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
  PhotoUploadUrlRequest,
  PhotoUploadUrlResponse,
  PublicRoomInfo,
  PublicShareResponse,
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

async function requestJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    if (isApiErrorBody(body)) {
      throw new ApiClientError(response.status, body.error.code, body.error.message);
    }
    throw new ApiClientError(
      response.status,
      "HTTP_ERROR",
      `Request failed with status ${response.status}.`,
    );
  }

  return body as T;
}

export function createSession(req: CreateSessionRequest): Promise<CreateSessionResponse> {
  return requestJson<CreateSessionResponse>("/api/sessions", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function getSession(id: string, token: string): Promise<GetSessionResponse> {
  return requestJson<GetSessionResponse>(`/api/sessions/${encodeURIComponent(id)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export function updateSession(
  id: string,
  token: string,
  req: UpdateSessionRequest,
): Promise<UpdateSessionResponse> {
  return requestJson<UpdateSessionResponse>(`/api/sessions/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(req),
  });
}

export function createOrder(sessionId: string, token: string): Promise<CreateOrderResponse> {
  return requestJson<CreateOrderResponse>(`/api/sessions/${encodeURIComponent(sessionId)}/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export function getOrder(orderId: string, token: string): Promise<GetOrderResponse> {
  return requestJson<GetOrderResponse>(`/api/orders/${encodeURIComponent(orderId)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export function getFrameOverlay(
  sessionId: string,
  token: string,
  frameId: string,
): Promise<FrameOverlayResponse> {
  return requestJson<FrameOverlayResponse>(
    `/api/sessions/${encodeURIComponent(sessionId)}/frames/${encodeURIComponent(frameId)}/overlay`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export function getFrames(query?: { tier?: "free" | "premium" }): Promise<{ frames: Frame[] }> {
  const qs = query?.tier ? `?tier=${encodeURIComponent(query.tier)}` : "";
  return requestJson<{ frames: Frame[] }>(`/api/frames${qs}`, { method: "GET" });
}

export function requestPhotoUploadUrl(
  sessionId: string,
  token: string,
  req: PhotoUploadUrlRequest,
): Promise<PhotoUploadUrlResponse> {
  return requestJson<PhotoUploadUrlResponse>(
    `/api/sessions/${encodeURIComponent(sessionId)}/photos/upload-url`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(req),
    },
  );
}

export function completePhotoUpload(
  sessionId: string,
  photoId: string,
  token: string,
): Promise<{ photo: { id: string } }> {
  return requestJson<{ photo: { id: string } }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/photos/${encodeURIComponent(photoId)}/complete`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export function sendSessionEmail(sessionId: string, token: string): Promise<EmailStatusResponse> {
  return requestJson<EmailStatusResponse>(`/api/sessions/${encodeURIComponent(sessionId)}/email`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export function getSessionEmailStatus(
  sessionId: string,
  token: string,
): Promise<EmailStatusResponse> {
  return requestJson<EmailStatusResponse>(`/api/sessions/${encodeURIComponent(sessionId)}/email`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export const createUploadUrl = requestPhotoUploadUrl;

export async function uploadFile(uploadUrl: string, file: Blob): Promise<void> {
  let res: Response;
  try {
    res = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": file.type || "image/png" },
      body: file,
    });
  } catch {
    throw new ApiClientError(0, ERROR_CODES.network, "Upload interrupted. Check your connection and try again.");
  }
  if (!res.ok) {
    throw new ApiClientError(res.status, ERROR_CODES.uploadFailed, "We couldn't save your strip. Please try again.");
  }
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
  const res = await requestJson<ShareLinkResponse & Partial<ShareState>>(
    `/api/sessions/${encodeURIComponent(sessionId)}/share`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
  return {
    ...res,
    onWall: res.onWall ?? false,
    wallStatus: res.wallStatus ?? "off",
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
  const res = await requestJson<WallConsentResponse & Partial<ShareState>>(
    `/api/sessions/${encodeURIComponent(sessionId)}/share`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    },
  );
  return {
    slug: res.slug,
    url: res.url ?? `/s/${res.slug}`,
    onWall: res.onWall,
    wallStatus: res.onWall ? res.wallStatus : "off",
    displayName: res.displayName ?? body.displayName,
  };
}

export function revokeShare(
  sessionId: string,
  token: string,
): Promise<{ revoked: true; slug: string }> {
  return requestJson<{ revoked: true; slug: string }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/share`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function getShare(
  slug: string,
  shareToken?: string,
): Promise<PublicShareResponse & { share: SharedStrip }> {
  const qs = shareToken ? `?t=${encodeURIComponent(shareToken)}` : "";
  const data = await requestJson<PublicShareResponse>(
    `/api/shares/${encodeURIComponent(slug)}${qs}`,
    { method: "GET" },
  );
  return {
    ...data,
    share: {
      slug: data.slug,
      imageUrl: data.imageUrl,
      caption: data.caption || undefined,
      createdAt: data.createdAt,
      expiresAt: data.expiresAt ?? data.createdAt,
    },
  };
}

export function updateWallConsent(
  sessionId: string,
  token: string,
  onWall: boolean,
): Promise<WallConsentResponse> {
  return requestJson<WallConsentResponse>(`/api/sessions/${encodeURIComponent(sessionId)}/share`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ onWall }),
  });
}

export function getWall(limit = 12): Promise<WallResponse> {
  return requestJson<WallResponse>(`/api/wall?limit=${encodeURIComponent(String(limit))}`, {
    method: "GET",
  });
}

export function createRoom(
  sessionId: string,
  token: string,
  hostMessage?: string,
): Promise<CreateRoomResponse> {
  return requestJson<CreateRoomResponse>(`/api/sessions/${encodeURIComponent(sessionId)}/room`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(hostMessage ? { hostMessage } : {}),
  });
}

export function getRoom(code: string): Promise<{ room: PublicRoomInfo }> {
  return requestJson<{ room: PublicRoomInfo }>(`/api/rooms/${encodeURIComponent(code)}`, {
    method: "GET",
  });
}

export function joinRoom(code: string, guestName: string): Promise<JoinRoomResponse> {
  return requestJson<JoinRoomResponse>(`/api/rooms/${encodeURIComponent(code)}/join`, {
    method: "POST",
    body: JSON.stringify({ guestName }),
  });
}

export function getRoomTurn(code: string, token: string): Promise<TurnCredentialsResponse> {
  return requestJson<TurnCredentialsResponse>(`/api/rooms/${encodeURIComponent(code)}/turn`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

function rangeQuery(r: DateRange, extra: Record<string, string> = {}) {
  const q = new URLSearchParams(extra);
  if (r.from) q.set("from", r.from);
  if (r.to) q.set("to", r.to);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export async function adminLogin(email: string, password: string): Promise<void> {
  const response = await fetch("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (isApiErrorBody(body)) {
      throw new ApiClientError(response.status, body.error.code, body.error.message);
    }
    throw new ApiClientError(response.status, "HTTP_ERROR", "Unable to sign in.");
  }
}

export async function adminLogout(): Promise<void> {
  const response = await fetch("/api/admin/logout", { method: "POST" });
  if (!response.ok) {
    throw new ApiClientError(response.status, "HTTP_ERROR", "Unable to sign out.");
  }
}

export function adminMe(): Promise<{ email: string }> {
  return requestJson<{ email: string }>("/api/admin/me", { method: "GET" });
}

export function adminListFrames(): Promise<{ frames: AdminFrame[] }> {
  return requestJson<{ frames: AdminFrame[] }>("/api/admin/frames", { method: "GET" });
}

export function adminCreateFrame(body: AdminFrameBody): Promise<{ frame: AdminFrame }> {
  return requestJson<{ frame: AdminFrame }>("/api/admin/frames", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function adminUpdateFrame(id: string, body: AdminFrameBody): Promise<{ frame: AdminFrame }> {
  return requestJson<{ frame: AdminFrame }>(`/api/admin/frames/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function adminDeleteFrame(id: string): Promise<void> {
  const response = await fetch(`/api/admin/frames/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (isApiErrorBody(body)) {
      throw new ApiClientError(response.status, body.error.code, body.error.message);
    }
    throw new ApiClientError(response.status, "HTTP_ERROR", "Unable to delete frame.");
  }
}

export async function adminUploadOverlay(id: string, png: Blob): Promise<{ frame: AdminFrame }> {
  const form = new FormData();
  form.append("overlay", png, "overlay.png");
  const response = await fetch(`/api/admin/frames/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: form,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorBody(body)) {
      throw new ApiClientError(response.status, body.error.code, body.error.message);
    }
    throw new ApiClientError(response.status, "HTTP_ERROR", "Unable to upload overlay.");
  }
  return body as { frame: AdminFrame };
}

export function adminListWall(status?: ModerationStatus): Promise<{ items: AdminWallItem[] }> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<{ items: AdminWallItem[] }>(`/api/admin/wall${qs}`, { method: "GET" });
}

export function adminSetWallStatus(
  id: string,
  status: "approved" | "rejected",
): Promise<{ item: AdminWallItem }> {
  return requestJson<{ item: AdminWallItem }>(`/api/admin/wall/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}

export function adminListTransactions(range: DateRange): Promise<{ transactions: Transaction[] }> {
  return requestJson<{ transactions: Transaction[] }>(
    `/api/admin/transactions${rangeQuery(range)}`,
    { method: "GET" },
  );
}

export async function adminExportTransactions(
  range: DateRange,
  format: "csv" | "xlsx",
): Promise<Blob> {
  const response = await fetch(
    `/api/admin/transactions/export${rangeQuery(range, { format })}`,
    { cache: "no-store" },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (isApiErrorBody(body)) {
      throw new ApiClientError(response.status, body.error.code, body.error.message);
    }
    throw new ApiClientError(response.status, ERROR_CODES.exportUnavailable, "The export failed. Please try again.");
  }
  return response.blob();
}
