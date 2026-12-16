import { NextResponse } from "next/server";

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}

export function apiOk<T>(data: T, status = 200, headers?: HeadersInit): NextResponse<T> {
  return NextResponse.json(data, { status, headers });
}

export function apiError(
  status: number,
  code: string,
  message: string,
  headers?: HeadersInit,
): NextResponse<ApiErrorPayload> {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export async function parseJsonBody(
  request: Request,
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const data = await request.json();
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}
