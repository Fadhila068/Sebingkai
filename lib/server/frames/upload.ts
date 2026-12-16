import { randomBytes } from "node:crypto";

export const MAX_OVERLAY_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024; // 2 MB

export type FrameAssetKind = "overlay" | "thumbnail";

export interface ValidatedUploadFile {
  bytes: Buffer;
  contentType: "image/png" | "image/jpeg" | "image/webp";
  ext: "png" | "jpg" | "webp";
}

function isPng(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function isJpeg(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isWebp(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

export async function validateFrameUploadFile(
  file: File,
  kind: FrameAssetKind,
): Promise<
  | { ok: true; file: ValidatedUploadFile }
  | { ok: false; status: number; code: string; message: string }
> {
  const maxBytes = kind === "overlay" ? MAX_OVERLAY_BYTES : MAX_THUMBNAIL_BYTES;
  if (file.size <= 0) {
    return {
      ok: false,
      status: 400,
      code: "EMPTY_FILE",
      message: `${kind} file cannot be empty.`,
    };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      status: 400,
      code: "FILE_TOO_LARGE",
      message: `${kind} file exceeds maximum size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  if (kind === "overlay") {
    if (!isPng(bytes) || (file.type && file.type !== "image/png")) {
      return {
        ok: false,
        status: 400,
        code: "INVALID_FILE_TYPE",
        message: "Overlay must be a valid PNG file.",
      };
    }
    return { ok: true, file: { bytes, contentType: "image/png", ext: "png" } };
  }

  if (isPng(bytes)) {
    return { ok: true, file: { bytes, contentType: "image/png", ext: "png" } };
  }
  if (isJpeg(bytes)) {
    return { ok: true, file: { bytes, contentType: "image/jpeg", ext: "jpg" } };
  }
  if (isWebp(bytes)) {
    return { ok: true, file: { bytes, contentType: "image/webp", ext: "webp" } };
  }

  return {
    ok: false,
    status: 400,
    code: "INVALID_FILE_TYPE",
    message: "Thumbnail must be a valid PNG, JPEG, or WebP image.",
  };
}

export function buildFrameStoragePath(
  slug: string,
  kind: FrameAssetKind,
  ext: "png" | "jpg" | "webp",
): string {
  const suffix = randomBytes(6).toString("hex");
  return `frames/${slug}/${kind}-${Date.now()}-${suffix}.${ext}`;
}

/** Sizes an overlay may have (API_CONTRACT Q17): the 600×1800 base canvas or its 2× version. */
export const OVERLAY_SIZES = [
  { width: 600, height: 1800 },
  { width: 1200, height: 3600 },
] as const;

/** Reads width/height from a PNG's IHDR chunk without decoding the image. */
export function readPngSize(buf: Buffer): { width: number; height: number } | null {
  if (!isPng(buf) || buf.length < 24 || buf.subarray(12, 16).toString("ascii") !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/**
 * Checks the raw body of `PUT /admin/frames/{id}/overlay`: a PNG of an allowed size,
 * at most MAX_OVERLAY_BYTES.
 */
export function validateOverlayPng(
  bytes: Buffer,
  contentType: string | null,
): { ok: true } | { ok: false; status: number; code: string; message: string } {
  if (bytes.length === 0) {
    return { ok: false, status: 400, code: "EMPTY_FILE", message: "Overlay file cannot be empty." };
  }
  if (bytes.length > MAX_OVERLAY_BYTES) {
    return {
      ok: false,
      status: 413,
      code: "FILE_TOO_LARGE",
      message: `Overlay exceeds the maximum size of ${MAX_OVERLAY_BYTES / (1024 * 1024)} MB.`,
    };
  }
  const size = readPngSize(bytes);
  if (!size || (contentType && !contentType.toLowerCase().startsWith("image/png"))) {
    return { ok: false, status: 400, code: "INVALID_FILE_TYPE", message: "Overlay must be a PNG file." };
  }
  if (!OVERLAY_SIZES.some((s) => s.width === size.width && s.height === size.height)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OVERLAY_SIZE",
      message: `Overlay must be 600×1800 or 1200×3600 px (got ${size.width}×${size.height}).`,
    };
  }
  return { ok: true };
}

/** Low-res thumbnail (200 px wide PNG, transparency kept) for the public frame list. */
export async function makeFrameThumbnail(png: Buffer): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  return sharp(png).resize({ width: 200 }).png({ compressionLevel: 9 }).toBuffer();
}
