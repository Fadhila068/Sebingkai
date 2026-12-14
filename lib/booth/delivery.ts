import type { Api } from "@/lib/api";
import type { EmailStatus } from "@/lib/api/types";
import type { SessionLink } from "./link";

/**
 * Keep: save the finished strip to the backend, then email it (API_CONTRACT.md §4).
 * What was already done survives a refresh (sessionStorage), keyed by the
 * strip `version` from the booth store, so nothing is uploaded or sent twice.
 */

export interface DeliveryRecord {
  sessionId: string;
  /** Strip version whose PNG is saved on the backend. */
  uploadedVersion: number | null;
  /** Strip version that was last emailed. */
  emailedVersion: number | null;
}

/** What Keep should do next for the strip on screen. */
export type DeliveryStep = "upload" | "send" | "check" | "stale";

export function nextStep(rec: DeliveryRecord, version: number): DeliveryStep {
  if (rec.uploadedVersion !== version) return "upload";
  if (rec.emailedVersion === null) return "send";
  // A retake after the email went out: offer to send the new strip, don't spam.
  return rec.emailedVersion === version ? "check" : "stale";
}

const KEY = "photobooth.delivery.v1";

export function readRecord(sessionId: string): DeliveryRecord {
  try {
    const r = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as DeliveryRecord | null;
    if (r && r.sessionId === sessionId) return r;
  } catch {
    // fall through
  }
  return { sessionId, uploadedVersion: null, emailedVersion: null };
}

export function writeRecord(rec: DeliveryRecord) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(rec));
  } catch {
    // Blocked storage: worst case the strip is uploaded again after a refresh.
  }
}

export async function uploadStrip(api: Api, link: SessionLink, png: Blob) {
  const { uploadUrl, photoId } = await api.createUploadUrl(link.id, link.token, {
    kind: "strip_png",
    contentType: "image/png",
    size: png.size,
  });
  await api.uploadFile(uploadUrl, png);
  await api.completeUpload(link.id, link.token, photoId);
}

export const POLL_MS = 1500;
export const POLL_TRIES = 20;

/** Polls `GET /email` until it is sent or failed (or gives up while still queued). */
export async function waitForEmail(
  api: Api,
  link: SessionLink,
  isCancelled: () => boolean,
  sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)),
): Promise<EmailStatus | null> {
  for (let i = 0; i < POLL_TRIES; i++) {
    if (isCancelled()) return null;
    const status = await api.getEmailStatus(link.id, link.token);
    if (status.status !== "queued") return status;
    await sleep(POLL_MS);
  }
  return { status: "queued" };
}
