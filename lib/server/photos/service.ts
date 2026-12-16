import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getDb, type Database, type PhotoRow, type SessionRow } from "../db";
import {
  createPhoto,
  getPhotoById,
  listPhotosBySessionId,
  updatePhotoById,
} from "../db/repositories/photos";
import { updateSessionById } from "../db/repositories/sessions";
import { syncShareAfterStripUpload } from "../shares/sync";
import { getTransactionsBySessionId } from "../db/repositories/transactions";
import { uuidSchema } from "../sessions/schemas";
import { authorizeSession, type ServiceResult } from "../sessions/service";
import {
  createSignedStorageUrl,
  createSignedUploadStorageUrl,
  getPhotosBucket,
  type SignedUploadUrlResult,
  type SignedUrlResult,
} from "../storage/supabase";

export const PHOTO_RETENTION_DAYS = 30;
export const MAX_PHOTOS_PER_SESSION = 6;

export const ALLOWED_MIME_BY_KIND = {
  strip_png: "image/png",
  gif: "image/gif",
  pdf: "application/pdf",
} as const;

export const MAX_BYTES_BY_KIND = {
  strip_png: 20 * 1024 * 1024, // 20 MB
  gif: 25 * 1024 * 1024, // 25 MB
  pdf: 20 * 1024 * 1024, // 20 MB
} as const;

const EXT_BY_KIND = {
  strip_png: "png",
  gif: "gif",
  pdf: "pdf",
} as const;

export interface PhotoServiceDeps {
  db?: Database;
  createSignedUploadUrl?: (params: {
    bucket: string;
    path: string;
  }) => Promise<SignedUploadUrlResult>;
  createSignedDownloadUrl?: (params: {
    bucket: string;
    path: string;
    expiresInSec: number;
  }) => Promise<SignedUrlResult>;
}

export interface PhotoDto {
  id: string;
  sessionId: string;
  kind: PhotoRow["kind"];
  mimeType: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
  emailedAt: string | null;
  expiresAt: string;
}

const uploadUrlRequestSchema = z
  .object({
    kind: z.enum(["strip_png", "gif", "pdf"]),
    contentType: z.string().trim().min(1),
    size: z.number().int().positive(),
  })
  .superRefine((val, ctx) => {
    const expectedMime = ALLOWED_MIME_BY_KIND[val.kind];
    if (val.contentType.toLowerCase() !== expectedMime) {
      ctx.addIssue({
        code: "custom",
        path: ["contentType"],
        message: `${val.kind} requires contentType ${expectedMime}.`,
      });
    }
    const maxBytes = MAX_BYTES_BY_KIND[val.kind];
    if (val.size > maxBytes) {
      ctx.addIssue({
        code: "custom",
        path: ["size"],
        message: `${val.kind} exceeds maximum size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      });
    }
  });

export function toPhotoDto(row: PhotoRow): PhotoDto {
  return {
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind,
    mimeType: row.mimeType ?? null,
    sizeBytes: row.sizeBytes ?? null,
    uploadedAt: row.uploadedAt ? row.uploadedAt.toISOString() : null,
    emailedAt: row.emailedAt ? row.emailedAt.toISOString() : null,
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function verifySessionCanAccessResults(
  session: SessionRow,
  db: Database,
): Promise<{ ok: true } | { ok: false; status: number; code: string; message: string }> {
  if (session.status === "expired") {
    return {
      ok: false,
      status: 409,
      code: "SESSION_EXPIRED",
      message: "This session has expired.",
    };
  }
  if (session.status !== "active" && session.status !== "completed") {
    return {
      ok: false,
      status: 403,
      code: "PAYMENT_REQUIRED",
      message:
        session.tier === "premium"
          ? "Complete payment before accessing Premium results."
          : "Session is not active.",
    };
  }
  if (session.tier === "premium") {
    const txs = await getTransactionsBySessionId(session.id, db);
    const hasPaidTx = txs.some((t) => t.status === "paid");
    if (!hasPaidTx) {
      return {
        ok: false,
        status: 403,
        code: "PAYMENT_REQUIRED",
        message: "Verified Midtrans payment is required for Premium results.",
      };
    }
  }
  return { ok: true };
}

export async function requestPhotoUploadUrl(
  sessionId: string,
  bearerToken: string | null,
  rawBody: unknown,
  deps: PhotoServiceDeps = {},
): Promise<ServiceResult<{ uploadUrl: string; photoId: string; expiresAt: string }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const access = await verifySessionCanAccessResults(auth.session, db);
  if (!access.ok) return access;

  const parsed = uploadUrlRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: first ? `${first.path.join(".")}: ${first.message}` : "Invalid upload request.",
    };
  }

  const input = parsed.data;
  const existing = await listPhotosBySessionId(auth.session.id, db);
  if (existing.some((p) => p.kind === input.kind && p.uploadedAt !== null)) {
    return {
      ok: false,
      status: 409,
      code: "PHOTO_ALREADY_EXISTS",
      message: `A ${input.kind} file has already been uploaded for this session.`,
    };
  }
  if (existing.length >= MAX_PHOTOS_PER_SESSION) {
    return {
      ok: false,
      status: 409,
      code: "PHOTO_LIMIT_REACHED",
      message: "Maximum number of photo upload slots reached for this session.",
    };
  }

  const ext = EXT_BY_KIND[input.kind];
  const storagePath = `sessions/${auth.session.id}/${input.kind}-${randomBytes(6).toString("hex")}.${ext}`;
  const expiresAt = new Date(Date.now() + PHOTO_RETENTION_DAYS * 24 * 60 * 60 * 1000);

  const createUploadFn = deps.createSignedUploadUrl ?? createSignedUploadStorageUrl;
  let signed: SignedUploadUrlResult;
  try {
    signed = await createUploadFn({
      bucket: getPhotosBucket(),
      path: storagePath,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Storage error.";
    if (msg.includes("not configured")) {
      return {
        ok: false,
        status: 503,
        code: "STORAGE_NOT_CONFIGURED",
        message: "Supabase Storage is not configured on the server.",
      };
    }
    return {
      ok: false,
      status: 502,
      code: "STORAGE_ERROR",
      message: "Failed to prepare upload URL.",
    };
  }

  const photo = await createPhoto(
    {
      sessionId: auth.session.id,
      kind: input.kind,
      storagePath,
      mimeType: input.contentType.toLowerCase(),
      sizeBytes: input.size,
      expiresAt,
    },
    db,
  );

  return {
    ok: true,
    status: 201,
    data: {
      uploadUrl: signed.signedUrl,
      photoId: photo.id,
      expiresAt: expiresAt.toISOString(),
    },
  };
}

export async function completePhotoUpload(
  sessionId: string,
  photoId: string,
  bearerToken: string | null,
  deps: PhotoServiceDeps = {},
): Promise<ServiceResult<{ photo: PhotoDto }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  if (!uuidSchema.safeParse(photoId).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PHOTO_ID",
      message: "Invalid photo ID format.",
    };
  }

  const photo = await getPhotoById(photoId, db);
  if (!photo) {
    return {
      ok: false,
      status: 404,
      code: "PHOTO_NOT_FOUND",
      message: "Photo not found.",
    };
  }
  if (photo.sessionId !== auth.session.id) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN",
      message: "Photo does not belong to this session.",
    };
  }

  const access = await verifySessionCanAccessResults(auth.session, db);
  if (!access.ok) return access;

  const updated =
    photo.uploadedAt !== null
      ? photo
      : ((await updatePhotoById(photo.id, { uploadedAt: new Date() }, db)) ?? photo);

  if (updated.kind === "strip_png" && auth.session.status === "active") {
    await updateSessionById(auth.session.id, { status: "completed" }, db);
  }

  if (updated.kind === "strip_png") {
    // One share link per session, always showing the newest strip (API_CONTRACT Q12/Q15).
    try {
      await syncShareAfterStripUpload(auth.session.id, db);
    } catch (error) {
      console.error("Share sync after strip upload failed:", error);
    }
  }

  return {
    ok: true,
    status: 200,
    data: { photo: toPhotoDto(updated) },
  };
}

export async function getAuthorizedPhotoDownload(
  photoId: string,
  bearerToken: string | null,
  deps: PhotoServiceDeps = {},
): Promise<ServiceResult<{ photo: PhotoDto; downloadUrl: string; expiresAt: string }>> {
  if (!uuidSchema.safeParse(photoId).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_PHOTO_ID",
      message: "Invalid photo ID format.",
    };
  }
  if (!bearerToken) {
    return {
      ok: false,
      status: 401,
      code: "UNAUTHORIZED",
      message: "Missing or malformed Authorization Bearer token.",
    };
  }

  const db = deps.db ?? getDb();
  const photo = await getPhotoById(photoId, db);
  if (!photo) {
    return {
      ok: false,
      status: 404,
      code: "PHOTO_NOT_FOUND",
      message: "Photo not found.",
    };
  }

  const auth = await authorizeSession(photo.sessionId, bearerToken, db);
  if (!auth.ok) {
    return {
      ok: false,
      status: auth.status === 404 ? 404 : 403,
      code: auth.status === 404 ? "PHOTO_NOT_FOUND" : "FORBIDDEN",
      message: "You do not have access to this photo.",
    };
  }

  const access = await verifySessionCanAccessResults(auth.session, db);
  if (!access.ok) return access;

  if (!photo.uploadedAt) {
    return {
      ok: false,
      status: 404,
      code: "PHOTO_NOT_READY",
      message: "Photo upload has not been completed yet.",
    };
  }

  if (photo.expiresAt <= new Date()) {
    return {
      ok: false,
      status: 410,
      code: "PHOTO_EXPIRED",
      message: "This photo has passed its 30-day retention window.",
    };
  }

  const signFn = deps.createSignedDownloadUrl ?? createSignedStorageUrl;
  const signed = await signFn({
    bucket: getPhotosBucket(),
    path: photo.storagePath,
    expiresInSec: 120,
  });

  return {
    ok: true,
    status: 200,
    data: {
      photo: toPhotoDto(photo),
      downloadUrl: signed.signedUrl,
      expiresAt: signed.expiresAt,
    },
  };
}
