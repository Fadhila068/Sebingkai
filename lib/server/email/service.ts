import type { EmailStatusResponse } from "@/lib/api/types";
import { getDb, type Database } from "../db";
import { listPhotosBySessionId, updatePhotoById } from "../db/repositories/photos";
import { updateSessionById } from "../db/repositories/sessions";
import { verifySessionCanAccessResults } from "../photos/service";
import { authorizeSession, type ServiceResult } from "../sessions/service";
import { createSignedStorageUrl, getPhotosBucket, type SignedUrlResult } from "../storage/supabase";
import {
  sendStripEmailWithResend,
  sendWithRetry,
  type SendEmailResult,
  type SendStripEmailInput,
} from "./resend";

const EMAIL_RESEND_COOLDOWN_MS = 60 * 1000;
const EMAIL_DOWNLOAD_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface EmailServiceDeps {
  db?: Database;
  sendEmail?: (input: SendStripEmailInput) => Promise<SendEmailResult>;
  createSignedDownloadUrl?: (params: {
    bucket: string;
    path: string;
    expiresInSec: number;
  }) => Promise<SignedUrlResult>;
  retryDelayMs?: number;
}

export async function sendSessionStripEmail(
  sessionId: string,
  bearerToken: string | null,
  deps: EmailServiceDeps = {},
): Promise<ServiceResult<EmailStatusResponse & { idempotent?: boolean }>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const session = auth.session;
  const access = await verifySessionCanAccessResults(session, db);
  if (!access.ok) return access;

  // Prevent duplicate sends within the cooldown window
  if (
    session.emailStatus === "sent" &&
    session.emailSentAt &&
    Date.now() - session.emailSentAt.getTime() < EMAIL_RESEND_COOLDOWN_MS
  ) {
    return {
      ok: true,
      status: 200,
      data: {
        status: "sent",
        sentAt: session.emailSentAt.toISOString(),
        idempotent: true,
      },
    };
  }

  const sessionPhotos = await listPhotosBySessionId(session.id, db);
  const stripPhoto = sessionPhotos.find((p) => p.kind === "strip_png" && p.uploadedAt !== null);
  if (!stripPhoto) {
    return {
      ok: false,
      status: 400,
      code: "PHOTO_NOT_READY",
      message: "Upload the strip PNG before sending an email.",
    };
  }

  if (stripPhoto.expiresAt <= new Date()) {
    return {
      ok: false,
      status: 410,
      code: "PHOTO_EXPIRED",
      message: "This strip has passed its 30-day retention window.",
    };
  }

  const signFn = deps.createSignedDownloadUrl ?? createSignedStorageUrl;
  let signed: SignedUrlResult;
  try {
    signed = await signFn({
      bucket: getPhotosBucket(),
      path: stripPhoto.storagePath,
      expiresInSec: EMAIL_DOWNLOAD_TTL_SECONDS,
    });
  } catch {
    return {
      ok: false,
      status: 503,
      code: "STORAGE_NOT_CONFIGURED",
      message: "Unable to create download link from storage.",
    };
  }

  const sendFn = deps.sendEmail ?? sendStripEmailWithResend;
  const outcome = await sendWithRetry(
    () =>
      sendFn({
        to: session.email,
        caption: session.caption || undefined,
        downloadUrl: signed.signedUrl,
      }),
    { maxAttempts: 3, baseDelayMs: deps.retryDelayMs ?? 200 },
  );

  if (!outcome.ok) {
    await updateSessionById(
      session.id,
      {
        emailStatus: "failed",
        emailAttempts: session.emailAttempts + outcome.attempts,
      },
      db,
    );

    if (outcome.error.message === "EMAIL_NOT_CONFIGURED") {
      return {
        ok: false,
        status: 503,
        code: "EMAIL_NOT_CONFIGURED",
        message: "Email service (Resend) is not configured on the server.",
      };
    }

    return {
      ok: false,
      status: 502,
      code: "EMAIL_SEND_FAILED",
      message: "Could not send email after automatic retries. Please try resending.",
    };
  }

  const sentAt = new Date();
  await updateSessionById(
    session.id,
    {
      emailStatus: "sent",
      emailSentAt: sentAt,
      emailAttempts: session.emailAttempts + outcome.attempts,
    },
    db,
  );
  await updatePhotoById(stripPhoto.id, { emailedAt: sentAt }, db);

  return {
    ok: true,
    status: 202,
    data: {
      status: "sent",
      sentAt: sentAt.toISOString(),
    },
  };
}

export async function getSessionEmailStatus(
  sessionId: string,
  bearerToken: string | null,
  deps: EmailServiceDeps = {},
): Promise<ServiceResult<EmailStatusResponse>> {
  const db = deps.db ?? getDb();
  const auth = await authorizeSession(sessionId, bearerToken, db);
  if (!auth.ok) return auth;

  const session = auth.session;
  return {
    ok: true,
    status: 200,
    data: {
      status: session.emailStatus ?? "queued",
      ...(session.emailSentAt ? { sentAt: session.emailSentAt.toISOString() } : {}),
    },
  };
}
