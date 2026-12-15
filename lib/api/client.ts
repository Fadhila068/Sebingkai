import { type Api, ApiError, ERROR_CODES } from "./api";
import type { ApiErrorBody } from "./types";

/** Live client for the backend's Route Handlers under `/api` (same origin, API_CONTRACT.md). */

type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

async function request<T>(method: Method, path: string, opts: { token?: string; body?: unknown } = {}): Promise<T> {
  const raw = opts.body instanceof Blob;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = raw ? (opts.body as Blob).type : "application/json";
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : raw ? (opts.body as Blob) : JSON.stringify(opts.body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, ERROR_CODES.network, "Can't reach the booth server. Check your connection and try again.");
  }

  if (res.status === 202 || res.status === 204) {
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as ApiErrorBody | null)?.error;
    throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? "Something went wrong. Please try again.");
  }
  return data as T;
}

const enc = encodeURIComponent;

const rangeQuery = (r: { from?: string; to?: string }, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams(extra);
  if (r.from) q.set("from", r.from);
  if (r.to) q.set("to", r.to);
  const s = q.toString();
  return s ? `?${s}` : "";
};

export const liveApi: Api = {
  getFrames: (query) => request("GET", `/frames${query?.tier ? `?tier=${enc(query.tier)}` : ""}`),
  createOrder: (id, token) => request("POST", `/sessions/${enc(id)}/orders`, { token, body: {} }),
  getOrder: (orderId, token) => request("GET", `/orders/${enc(orderId)}`, { token }),

  createSession: (body) => request("POST", "/sessions", { body }),
  getSession: (id, token) => request("GET", `/sessions/${enc(id)}`, { token }),
  updateSession: (id, token, body) => request("PATCH", `/sessions/${enc(id)}`, { token, body }),

  createUploadUrl: (id, token, body) => request("POST", `/sessions/${enc(id)}/photos/upload-url`, { token, body }),
  async uploadFile(uploadUrl, file) {
    let res: Response;
    try {
      res = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
    } catch {
      throw new ApiError(0, ERROR_CODES.network, "Upload interrupted. Check your connection and try again.");
    }
    if (!res.ok) throw new ApiError(res.status, ERROR_CODES.uploadFailed, "We couldn't save your strip. Please try again.");
  },
  completeUpload: (id, token, photoId) =>
    request("POST", `/sessions/${enc(id)}/photos/${enc(photoId)}/complete`, { token, body: {} }),

  sendEmail: (id, token) => request("POST", `/sessions/${enc(id)}/email`, { token, body: {} }),
  getEmailStatus: (id, token) => request("GET", `/sessions/${enc(id)}/email`, { token }),

  createShare: (id, token) => request("POST", `/sessions/${enc(id)}/share`, { token, body: {} }),
  getShareState: (id, token) => request("GET", `/sessions/${enc(id)}/share`, { token }),
  updateShare: (id, token, body) => request("PATCH", `/sessions/${enc(id)}/share`, { token, body }),
  getShare: (slug) => request("GET", `/shares/${enc(slug)}`),
  getWall: (limit) => request("GET", `/wall?limit=${limit}`),
  getFrameOverlay: (id, token, frameId) => request("GET", `/sessions/${enc(id)}/frames/${enc(frameId)}/overlay`, { token }),

  // Admin: the httpOnly cookie rides along (same origin), no token.
  adminLogin: (email, password) => request("POST", "/admin/login", { body: { email, password } }),
  adminLogout: () => request("POST", "/admin/logout", { body: {} }),
  adminMe: () => request("GET", "/admin/me"),
  adminListFrames: () => request("GET", "/admin/frames"),
  adminCreateFrame: (body) => request("POST", "/admin/frames", { body }),
  adminUpdateFrame: (id, body) => request("PATCH", `/admin/frames/${enc(id)}`, { body }),
  adminDeleteFrame: (id) => request("DELETE", `/admin/frames/${enc(id)}`),
  adminUploadOverlay: (id, png) => request("PUT", `/admin/frames/${enc(id)}/overlay`, { body: png }),
  adminListWall: (status) => request("GET", `/admin/wall${status ? `?status=${enc(status)}` : ""}`),
  adminSetWallStatus: (id, status) => request("PATCH", `/admin/wall/${enc(id)}`, { body: { status } }),
  adminListTransactions: (range) => request("GET", `/admin/transactions${rangeQuery(range)}`),
  async adminExportTransactions(range, format) {
    let res: Response;
    try {
      res = await fetch(`/api/admin/transactions/export${rangeQuery(range, { format })}`, { cache: "no-store" });
    } catch {
      throw new ApiError(0, ERROR_CODES.network, "Can't reach the booth server. Check your connection and try again.");
    }
    if (!res.ok) {
      const err = ((await res.json().catch(() => null)) as ApiErrorBody | null)?.error;
      throw new ApiError(res.status, err?.code ?? `HTTP_${res.status}`, err?.message ?? "The export failed. Please try again.");
    }
    return res.blob();
  },

  createRoom: (id, token, body) => request("POST", `/sessions/${enc(id)}/room`, { token, body }),
  getRoom: (code) => request("GET", `/rooms/${enc(code.toUpperCase())}`),
  joinRoom: (code, guestName) => request("POST", `/rooms/${enc(code.toUpperCase())}/join`, { body: { guestName } }),
  getIceServers: (code) => request("GET", `/rooms/${enc(code.toUpperCase())}/turn`),
};
