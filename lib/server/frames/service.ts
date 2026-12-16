import { z } from "zod";
import type { AdminFrame, Frame } from "@/lib/api/types";
import { FRAME_CANVAS } from "@/lib/frames/schema";
import { getDb, type Database, type FrameRow } from "../db";
import {
  countSessionsUsingFrame,
  createFrame,
  deleteFrameById,
  getFrameByPublicId,
  getFrameBySlug,
  listAllFramesAdmin,
  listPublishedFrames,
  updateFrameById,
} from "../db/repositories/frames";
import type { ServiceResult } from "../sessions/service";
import {
  createSignedStorageUrl,
  getFramesBucket,
  uploadStorageObject,
  type SignedUrlResult,
} from "../storage/supabase";
import { buildFrameStoragePath, makeFrameThumbnail, validateFrameUploadFile, validateOverlayPng } from "./upload";

export interface FrameServiceDeps {
  db?: Database;
  createSignedUrl?: (params: {
    bucket: string;
    path: string;
    expiresInSec: number;
  }) => Promise<SignedUrlResult>;
  uploadObject?: (params: {
    bucket: string;
    path: string;
    body: Uint8Array | Buffer;
    contentType: string;
    upsert?: boolean;
  }) => Promise<string>;
}

/** `AdminFrame` from API_CONTRACT §7: a Frame plus its publish state. */
export type AdminFrameDto = AdminFrame;

/** Categories the frontend knows (lib/frames/schema.ts). */
const FRAME_CATEGORIES = ["classic", "seasonal", "celebration"] as const;
const kebabIdSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "id must be kebab-case");

const publicFilterSchema = z.object({
  tier: z.enum(["free", "premium"]).optional(),
  category: z.enum(FRAME_CATEGORIES).optional(),
});

const slotSchema = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
});

const captionStyleSchema = z
  .object({
    font: z.string().min(1),
    color: z.string().regex(/^#[0-9a-f]{6}$/i, "caption color must be 6-digit hex"),
    y: z.number().int().nonnegative(),
  })
  .nullable();

// Body = AdminFrameBody (API_CONTRACT §7): the frame's `id` is its kebab-case id.
// `slug` is still accepted as an alias for older clients.
const adminFrameCreateSchema = z.object({
  id: kebabIdSchema.optional(),
  slug: kebabIdSchema.optional(),
  name: z.string().trim().min(1).max(80),
  category: z.enum(FRAME_CATEGORIES),
  tag: z.enum(["best-seller", "new"]).nullable().optional(),
  tier: z.enum(["free", "premium"]),
  booth: z.enum(["free", "premium", "frame", "filter", "together"]).optional(),
  layout: z.string().regex(/^\d+x\d+$/, 'layout must look like "1x4"'),
  slots: z.array(slotSchema).min(1),
  caption: captionStyleSchema.optional(),
  description: z.string().trim().max(500).nullable().optional(),
  published: z.boolean().default(false),
}).refine((d) => Boolean(d.id ?? d.slug), { message: "id is required.", path: ["id"] });

const adminFramePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    category: z.enum(FRAME_CATEGORIES).optional(),
    tag: z.enum(["best-seller", "new"]).nullable().optional(),
    tier: z.enum(["free", "premium"]).optional(),
    booth: z.enum(["free", "premium", "frame", "filter", "together"]).optional(),
    layout: z.string().regex(/^\d+x\d+$/, 'layout must look like "1x4"').optional(),
    slots: z.array(slotSchema).min(1).optional(),
    caption: captionStyleSchema.optional(),
    description: z.string().trim().max(500).nullable().optional(),
    published: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: "At least one field must be provided.",
  });

function validateSlotsAndLayout(
  layout: string,
  slots: { x: number; y: number; w: number; h: number }[],
): string | null {
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    if (slot.x + slot.w > FRAME_CANVAS.width || slot.y + slot.h > FRAME_CANVAS.height) {
      return `slot ${i + 1} falls outside the ${FRAME_CANVAS.width}×${FRAME_CANVAS.height} canvas`;
    }
  }
  const [cols, rows] = layout.split("x").map(Number);
  if (cols * rows !== slots.length) {
    return `layout ${layout} expects ${cols * rows} slots, got ${slots.length}`;
  }
  return null;
}


async function resolveThumbnailUrl(
  thumbnailPath: string | null,
  deps: FrameServiceDeps,
): Promise<string> {
  if (!thumbnailPath) return "";
  if (thumbnailPath.startsWith("http://") || thumbnailPath.startsWith("https://")) {
    return thumbnailPath;
  }
  try {
    const signFn = deps.createSignedUrl ?? createSignedStorageUrl;
    const signed = await signFn({
      bucket: getFramesBucket(),
      path: thumbnailPath,
      expiresInSec: 3600,
    });
    return signed.signedUrl;
  } catch {
    return "";
  }
}

async function toPublicFrameDto(row: FrameRow, deps: FrameServiceDeps): Promise<Frame> {
  const thumbnailUrl = await resolveThumbnailUrl(row.thumbnailPath, deps);
  return {
    // The API's frame id is the kebab-case id (stored as `slug`), not the DB UUID.
    id: row.slug,
    name: row.name,
    // "color" exists in the DB enum but cannot be created through the API any more.
    category: row.category === "color" ? "classic" : row.category,
    ...(row.tag ? { tag: row.tag } : {}),
    tier: row.tier,
    layout: row.layout,
    slots: row.slots,
    caption: row.captionStyle ?? null,
    thumbnailUrl,
    ...(row.description ? { description: row.description } : {}),
  };
}

async function toAdminFrameDto(row: FrameRow, deps: FrameServiceDeps): Promise<AdminFrameDto> {
  return {
    ...(await toPublicFrameDto(row, deps)),
    published: row.published,
    createdAt: row.createdAt.toISOString(),
    updatedAt: (row.updatedAt ?? row.createdAt).toISOString(),
  };
}

const FRAME_NOT_FOUND = {
  ok: false as const,
  status: 404,
  code: "FRAME_NOT_FOUND",
  message: "Frame not found.",
};

export async function listPublicFrames(
  query: { tier?: string | null; category?: string | null },
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frames: Frame[] }>> {
  const parsed = publicFilterSchema.safeParse({
    tier: query.tier || undefined,
    category: query.category || undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FILTER",
      message: "Invalid tier or category filter.",
    };
  }

  const db = deps.db ?? getDb();
  const rows = await listPublishedFrames(parsed.data, db);
  const frames = await Promise.all(rows.map((r) => toPublicFrameDto(r, deps)));

  return {
    ok: true,
    status: 200,
    data: { frames },
  };
}

export async function getPublicFrameDetail(
  slugOrId: string,
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frame: Frame }>> {
  const db = deps.db ?? getDb();
  const row = await getFrameByPublicId(slugOrId, db);
  if (!row || !row.published) {
    return {
      ok: false,
      status: 404,
      code: "FRAME_NOT_FOUND",
      message: "Frame not found.",
    };
  }

  return {
    ok: true,
    status: 200,
    data: { frame: await toPublicFrameDto(row, deps) },
  };
}

export async function listAdminFrames(
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frames: AdminFrameDto[] }>> {
  const db = deps.db ?? getDb();
  const rows = await listAllFramesAdmin(db);
  return {
    ok: true,
    status: 200,
    data: { frames: await Promise.all(rows.map((r) => toAdminFrameDto(r, deps))) },
  };
}

export async function getAdminFrame(
  id: string,
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frame: AdminFrameDto }>> {
  const db = deps.db ?? getDb();
  const row = await getFrameByPublicId(id, db);
  if (!row) {
    return {
      ok: false,
      status: 404,
      code: "FRAME_NOT_FOUND",
      message: "Frame not found.",
    };
  }
  return {
    ok: true,
    status: 200,
    data: { frame: await toAdminFrameDto(row, deps) },
  };
}

export async function createAdminFrame(
  rawBody: unknown,
  files: { overlay?: File | null; thumbnail?: File | null } = {},
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frame: AdminFrameDto }>> {
  const parsed = adminFrameCreateSchema.safeParse(rawBody);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: first ? `${first.path.join(".")}: ${first.message}` : "Invalid frame payload.",
    };
  }

  const input = { ...parsed.data, slug: (parsed.data.id ?? parsed.data.slug) as string };
  const booth = input.booth ?? (input.tier === "free" ? "free" : "premium");
  const geometryError = validateSlotsAndLayout(input.layout, input.slots);
  if (geometryError) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FRAME_GEOMETRY",
      message: geometryError,
    };
  }

  const db = deps.db ?? getDb();
  const existing = await getFrameBySlug(input.slug, db);
  if (existing) {
    return {
      ok: false,
      status: 409,
      code: "FRAME_SLUG_EXISTS",
      message: `A frame with id "${input.slug}" already exists.`,
    };
  }

  let overlayPath: string | null = null;
  let thumbnailPath: string | null = null;
  const uploadFn = deps.uploadObject ?? uploadStorageObject;
  const bucket = getFramesBucket();

  if (files.overlay) {
    const check = await validateFrameUploadFile(files.overlay, "overlay");
    if (!check.ok) return check;
    const path = buildFrameStoragePath(input.slug, "overlay", check.file.ext);
    overlayPath = await uploadFn({
      bucket,
      path,
      body: check.file.bytes,
      contentType: check.file.contentType,
    });
  }

  if (files.thumbnail) {
    const check = await validateFrameUploadFile(files.thumbnail, "thumbnail");
    if (!check.ok) return check;
    const path = buildFrameStoragePath(input.slug, "thumbnail", check.file.ext);
    thumbnailPath = await uploadFn({
      bucket,
      path,
      body: check.file.bytes,
      contentType: check.file.contentType,
    });
  }

  if (input.published && !overlayPath) {
    return {
      ok: false,
      status: 400,
      code: "OVERLAY_REQUIRED",
      message: "Cannot publish a frame without an overlay PNG asset.",
    };
  }

  const created = await createFrame(
    {
      slug: input.slug,
      name: input.name,
      category: input.category,
      tag: input.tag ?? null,
      tier: input.tier,
      booth,
      layout: input.layout,
      slots: input.slots,
      captionStyle: input.caption ?? null,
      description: input.description ?? null,
      overlayPath,
      thumbnailPath,
      published: input.published,
    },
    db,
  );

  return {
    ok: true,
    status: 201,
    data: { frame: await toAdminFrameDto(created, deps) },
  };
}

export async function updateAdminFrame(
  id: string,
  rawBody: unknown,
  files: { overlay?: File | null; thumbnail?: File | null } = {},
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frame: AdminFrameDto }>> {

  const hasFiles = Boolean(files.overlay || files.thumbnail);
  const parsed = adminFramePatchSchema.safeParse(rawBody);
  if (!parsed.success && !hasFiles) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      status: 400,
      code: "VALIDATION_ERROR",
      message: first ? `${first.path.join(".")}: ${first.message}` : "Invalid frame update payload.",
    };
  }

  const db = deps.db ?? getDb();
  const existing = await getFrameByPublicId(id, db);
  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "FRAME_NOT_FOUND",
      message: "Frame not found.",
    };
  }

  const input = parsed.success ? parsed.data : {};
  const nextLayout = input.layout ?? existing.layout;
  const nextSlots = input.slots ?? existing.slots;
  const geometryError = validateSlotsAndLayout(nextLayout, nextSlots);
  if (geometryError) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FRAME_GEOMETRY",
      message: geometryError,
    };
  }

  let overlayPath = existing.overlayPath;
  let thumbnailPath = existing.thumbnailPath;
  const uploadFn = deps.uploadObject ?? uploadStorageObject;
  const bucket = getFramesBucket();

  if (files.overlay) {
    const check = await validateFrameUploadFile(files.overlay, "overlay");
    if (!check.ok) return check;
    const path = buildFrameStoragePath(existing.slug, "overlay", check.file.ext);
    overlayPath = await uploadFn({
      bucket,
      path,
      body: check.file.bytes,
      contentType: check.file.contentType,
    });
  }

  if (files.thumbnail) {
    const check = await validateFrameUploadFile(files.thumbnail, "thumbnail");
    if (!check.ok) return check;
    const path = buildFrameStoragePath(existing.slug, "thumbnail", check.file.ext);
    thumbnailPath = await uploadFn({
      bucket,
      path,
      body: check.file.bytes,
      contentType: check.file.contentType,
    });
  }

  const nextPublished = input.published ?? existing.published;
  if (nextPublished && !overlayPath) {
    return {
      ok: false,
      status: 400,
      code: "OVERLAY_REQUIRED",
      message: "Cannot publish a frame without an overlay PNG asset.",
    };
  }

  const updated = await updateFrameById(
    existing.id,
    {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.tag !== undefined ? { tag: input.tag } : {}),
      ...(input.tier !== undefined ? { tier: input.tier } : {}),
      ...(input.booth !== undefined ? { booth: input.booth } : {}),
      ...(input.layout !== undefined ? { layout: input.layout } : {}),
      ...(input.slots !== undefined ? { slots: input.slots } : {}),
      ...(input.caption !== undefined ? { captionStyle: input.caption } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      overlayPath,
      thumbnailPath,
      published: nextPublished,
    },
    db,
  );

  if (!updated) {
    return {
      ok: false,
      status: 404,
      code: "FRAME_NOT_FOUND",
      message: "Frame not found.",
    };
  }

  return {
    ok: true,
    status: 200,
    data: { frame: await toAdminFrameDto(updated, deps) },
  };
}

export async function deleteAdminFrame(
  id: string,
  deps: FrameServiceDeps = {},
): Promise<
  ServiceResult<{ deleted: boolean; unpublished: boolean; frame?: AdminFrameDto }>
> {

  const db = deps.db ?? getDb();
  const existing = await getFrameByPublicId(id, db);
  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: "FRAME_NOT_FOUND",
      message: "Frame not found.",
    };
  }

  const inUseCount = await countSessionsUsingFrame(existing.id, db);
  if (inUseCount > 0) {
    const unpublished = await updateFrameById(existing.id, { published: false }, db);
    return {
      ok: true,
      status: 200,
      data: {
        deleted: false,
        unpublished: true,
        frame: await toAdminFrameDto(unpublished ?? existing, deps),
      },
    };
  }

  await deleteFrameById(existing.id, db);
  return {
    ok: true,
    status: 200,
    data: { deleted: true, unpublished: false },
  };
}

/**
 * `PUT /admin/frames/{id}/overlay` (API_CONTRACT §7, Q17): the body is the raw PNG.
 * Stores the full-resolution art (private) and a low-res thumbnail, then returns the frame.
 */
export async function uploadAdminFrameOverlay(
  id: string,
  body: Buffer,
  contentType: string | null,
  deps: FrameServiceDeps & { makeThumbnail?: (png: Buffer) => Promise<Buffer> } = {},
): Promise<ServiceResult<{ frame: AdminFrameDto }>> {
  const check = validateOverlayPng(body, contentType);
  if (!check.ok) return check;

  const db = deps.db ?? getDb();
  const existing = await getFrameByPublicId(id, db);
  if (!existing) return FRAME_NOT_FOUND;

  const uploadFn = deps.uploadObject ?? uploadStorageObject;
  const bucket = getFramesBucket();
  const thumbnail = await (deps.makeThumbnail ?? makeFrameThumbnail)(body);

  const overlayPath = await uploadFn({
    bucket,
    path: buildFrameStoragePath(existing.slug, "overlay", "png"),
    body,
    contentType: "image/png",
  });
  const thumbnailPath = await uploadFn({
    bucket,
    path: buildFrameStoragePath(existing.slug, "thumbnail", "png"),
    body: thumbnail,
    contentType: "image/png",
  });

  const updated = await updateFrameById(existing.id, { overlayPath, thumbnailPath }, db);
  if (!updated) return FRAME_NOT_FOUND;

  return { ok: true, status: 200, data: { frame: await toAdminFrameDto(updated, deps) } };
}
