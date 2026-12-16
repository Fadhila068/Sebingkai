import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import type { AdminRow, Database } from "../db";
import { getAdminById } from "../db/repositories/admins";

export const ADMIN_COOKIE_NAME = "pb_admin_session";
export const ADMIN_TOKEN_TTL_SECONDS = 8 * 60 * 60; // 8 hours (docs/API_CONTRACT.md §7)

export interface AdminPrincipal {
  id: string;
  email: string;
}

function getAdminJwtSecret(overrideSecret?: string): Uint8Array {
  const secret = overrideSecret ?? process.env.ADMIN_JWT_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("ADMIN_JWT_SECRET must be configured with at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function signAdminJwt(
  admin: AdminPrincipal,
  overrideSecret?: string,
): Promise<string> {
  const key = getAdminJwtSecret(overrideSecret);
  return new SignJWT({ email: admin.email, role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(admin.id)
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_TOKEN_TTL_SECONDS}s`)
    .sign(key);
}

export async function verifyAdminJwt(
  token: string,
  overrideSecret?: string,
): Promise<AdminPrincipal | null> {
  if (!token) return null;
  try {
    const key = getAdminJwtSecret(overrideSecret);
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    if (payload.role !== "admin" || typeof payload.sub !== "string" || typeof payload.email !== "string") {
      return null;
    }
    return { id: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase();
  const host = request.headers.get("host")?.trim().toLowerCase();
  if (originHost === forwardedHost || originHost === host) {
    return true;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      if (new URL(appUrl).host.toLowerCase() === originHost) {
        return true;
      }
    } catch {
      // Ignore malformed NEXT_PUBLIC_APP_URL
    }
  }

  return false;
}

export type AdminAuthResult =
  | { ok: true; admin: AdminPrincipal }
  | { ok: false; status: number; code: string; message: string };

export async function requireAdmin(
  request: Request,
  options: {
    checkOrigin?: boolean;
    secret?: string;
    db?: Database;
    findAdminById?: (id: string) => Promise<AdminRow | null>;
  } = {},
): Promise<AdminAuthResult> {
  const method = request.method.toUpperCase();
  const mutating = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  if ((options.checkOrigin ?? mutating) && !isAllowedOrigin(request)) {
    return {
      ok: false,
      status: 403,
      code: "INVALID_ORIGIN",
      message: "Request origin is not allowed.",
    };
  }

  const token = parseCookieValue(request.headers.get("cookie"), ADMIN_COOKIE_NAME);
  if (!token) {
    return {
      ok: false,
      status: 401,
      code: "ADMIN_UNAUTHORIZED",
      message: "Admin authentication required.",
    };
  }

  try {
    const admin = await verifyAdminJwt(token, options.secret);
    if (!admin) {
      return {
        ok: false,
        status: 401,
        code: "ADMIN_UNAUTHORIZED",
        message: "Invalid or expired admin session.",
      };
    }

    const lookup =
      options.findAdminById ?? ((id: string) => getAdminById(id, options.db));
    const dbAdmin = await lookup(admin.id);
    if (!dbAdmin) {
      return {
        ok: false,
        status: 401,
        code: "ADMIN_UNAUTHORIZED",
        message: "Admin account is no longer active.",
      };
    }

    return { ok: true, admin: { id: dbAdmin.id, email: dbAdmin.email } };
  } catch {
    return {
      ok: false,
      status: 500,
      code: "ADMIN_AUTH_MISCONFIGURED",
      message: "Admin authentication is not configured on the server.",
    };
  }
}
