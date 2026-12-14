import { z } from "zod";
import type { AdminRow, Database } from "../db";
import { getDb } from "../db";
import { getAdminByEmail } from "../db/repositories/admins";
import { checkRateLimit, type RateLimitConfig, type RateLimitResult } from "../http/rate-limit";
import {
  ADMIN_TOKEN_TTL_SECONDS,
  hashPassword,
  isAllowedOrigin,
  signAdminJwt,
  verifyPassword,
} from "../auth/admin";

const ADMIN_LOGIN_LIMIT = 10;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;

// Dummy hash used to equalize timing when email does not exist.
const DUMMY_PASSWORD_HASH = hashPassword("dummy-timing-equalization-secret");

const loginSchema = z.object({
  email: z.string().trim().min(1).max(254).pipe(z.email()),
  password: z.string().min(1).max(256),
});

export interface AdminCookieOptions {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  maxAge: number;
}

export interface AdminLoginDeps {
  db?: Database;
  findAdminByEmail?: (email: string) => Promise<AdminRow | null>;
  rateLimiter?: (config: RateLimitConfig) => RateLimitResult;
  jwtSecret?: string;
}

export function buildAdminCookieOptions(maxAge = ADMIN_TOKEN_TTL_SECONDS): AdminCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export async function loginAdmin(
  request: Request,
  rawBody: unknown,
  clientIp: string,
  deps: AdminLoginDeps = {},
): Promise<
  | { ok: true; status: 204; token: string; cookieOptions: AdminCookieOptions }
  | { ok: false; status: number; code: string; message: string; headers?: HeadersInit }
> {
  if (!isAllowedOrigin(request)) {
    return {
      ok: false,
      status: 403,
      code: "INVALID_ORIGIN",
      message: "Request origin is not allowed.",
    };
  }

  const limiter = deps.rateLimiter ?? checkRateLimit;
  const rate = limiter({
    key: `admin:login:${clientIp}`,
    limit: ADMIN_LOGIN_LIMIT,
    windowMs: ADMIN_LOGIN_WINDOW_MS,
  });
  if (!rate.allowed) {
    return {
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      message: "Too many login attempts. Please try again later.",
      headers: { "Retry-After": String(rate.retryAfterSec) },
    };
  }

  const parsed = loginSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Valid email and password are required.",
    };
  }

  const db = deps.db ?? getDb();
  const findByEmail =
    deps.findAdminByEmail ?? ((email: string) => getAdminByEmail(email, db));
  const admin = await findByEmail(parsed.data.email);

  const hashToVerify = admin?.passwordHash ?? DUMMY_PASSWORD_HASH;
  const passwordValid = verifyPassword(parsed.data.password, hashToVerify);

  if (!admin || !passwordValid) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password.",
    };
  }

  const token = await signAdminJwt(
    { id: admin.id, email: admin.email },
    deps.jwtSecret,
  );

  return {
    ok: true,
    status: 204,
    token,
    cookieOptions: buildAdminCookieOptions(),
  };
}
