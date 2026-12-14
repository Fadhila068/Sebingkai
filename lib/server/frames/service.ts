import { z } from "zod";
import type { FrameDto } from "@/lib/api/types";
import { FRAME_CANVAS } from "@/lib/frames/schema";
import { getDb, type Database, type FrameRow } from "../db";
import {
  countSessionsUsingFrame,
  createFrame,
  deleteFrameById,
  getFrameById,
  getFrameBySlug,
  listAllFramesAdmin,
  listPublishedFrames,
  updateFrameById,
} from "../db/repositories/frames";
import { uuidSchema } from "../sessions/schemas";
import type { ServiceResult } from "../sessions/service";
import {
  createSignedStorageUrl,
  getFramesBucket,
  uploadStorageObject,
  type SignedUrlResult,
} from "../storage/supabase";
import { buildFrameStoragePath, validateFrameUploadFile } from "./upload";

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

export interface AdminFrameDto {
  id: string;
  slug: string;
  name: string;
  category: FrameRow["category"];
  tag: FrameRow["tag"];
  tier: FrameRow["tier"];
  booth: FrameRow["booth"];
  layout: string;
  slots: FrameRow["slots"];
  caption: FrameRow["captionStyle"];
  description: string | null;
  overlayPath: string | null;
  thumbnailPath: string | null;
  published: boolean;
  createdAt: string;
}

const publicFilterSchema = z.object({
  tier: z.enum(["free", "premium"]).optional(),
  category: z.enum(["classic", "seasonal", "celebration", "color"]).optional(),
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

const adminFrameCreateSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be kebab-case"),
  name: z.string().trim().min(1).max(80),
  category: z.enum(["classic", "seasonal", "celebration", "color"]),
  tag: z.enum(["best-seller", "new"]).nullable().optional(),
  tier: z.enum(["free", "premium"]),
  booth: z.enum(["free", "premium", "frame", "filter", "together"]).default("premium"),
  layout: z.string().regex(/^\d+x\d+$/, 'layout must look like "1x4"'),
  slots: z.array(slotSchema).min(1),
  caption: captionStyleSchema.optional(),
  description: z.string().trim().max(500).nullable().optional(),
  published: z.boolean().default(false),
});

const adminFramePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    category: z.enum(["classic", "seasonal", "celebration", "color"]).optional(),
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

function toAdminFrameDto(row: FrameRow): AdminFrameDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    tag: row.tag,
    tier: row.tier,
    booth: row.booth,
    layout: row.layout,
    slots: row.slots,
    caption: row.captionStyle ?? null,
    description: row.description ?? null,
    overlayPath: row.overlayPath ?? null,
    thumbnailPath: row.thumbnailPath ?? null,
    published: row.published,
    createdAt: row.createdAt.toISOString(),
  };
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

async function toPublicFrameDto(row: FrameRow, deps: FrameServiceDeps): Promise<FrameDto> {
  const thumbnailUrl = await resolveThumbnailUrl(row.thumbnailPath, deps);
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    ...(row.tag ? { tag: row.tag } : {}),
    tier: row.tier,
    layout: row.layout,
    slots: row.slots,
    caption: row.captionStyle ?? null,
    thumbnailUrl,
    ...(row.description ? { description: row.description } : {}),
  };
}

export async function listPublicFrames(
  query: { tier?: string | null; category?: string | null },
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frames: FrameDto[] }>> {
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
): Promise<ServiceResult<{ frame: FrameDto }>> {
  const db = deps.db ?? getDb();
  let row = await getFrameBySlug(slugOrId, db);
  if (!row && uuidSchema.safeParse(slugOrId).success) {
    row = await getFrameById(slugOrId, db);
  }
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
    data: { frames: rows.map(toAdminFrameDto) },
  };
}

export async function getAdminFrame(
  id: string,
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frame: AdminFrameDto }>> {
  if (!uuidSchema.safeParse(id).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FRAME_ID",
      message: "Invalid frame ID format.",
    };
  }
  const db = deps.db ?? getDb();
  const row = await getFrameById(id, db);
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
    data: { frame: toAdminFrameDto(row) },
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

  const input = parsed.data;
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
      message: `Frame with slug "${input.slug}" already exists.`,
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
      booth: input.booth,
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
    data: { frame: toAdminFrameDto(created) },
  };
}

export async function updateAdminFrame(
  id: string,
  rawBody: unknown,
  files: { overlay?: File | null; thumbnail?: File | null } = {},
  deps: FrameServiceDeps = {},
): Promise<ServiceResult<{ frame: AdminFrameDto }>> {
  if (!uuidSchema.safeParse(id).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FRAME_ID",
      message: "Invalid frame ID format.",
    };
  }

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
  const existing = await getFrameById(id, db);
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
    data: { frame: toAdminFrameDto(updated) },
  };
}

export async function deleteAdminFrame(
  id: string,
  deps: FrameServiceDeps = {},
): Promise<
  ServiceResult<{ deleted: boolean; unpublished: boolean; frame?: AdminFrameDto }>
> {
  if (!uuidSchema.safeParse(id).success) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_FRAME_ID",
      message: "Invalid frame ID format.",
    };
  }

  const db = deps.db ?? getDb();
  const existing = await getFrameById(id, db);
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
        frame: unpublished ? toAdminFrameDto(unpublished) : toAdminFrameDto(existing),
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
