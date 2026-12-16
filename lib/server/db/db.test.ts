import { getTableColumns, getTableName } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FRAMES } from "@/lib/frames/catalog";
import { frameSchema } from "@/lib/frames/schema";
import {
  admins,
  frames,
  getDb,
  photos,
  rooms,
  sessions,
  shares,
  transactions,
  type Database,
} from "./index";
import { buildInitialFramesSeed } from "./seed-frames";
import { runSeed } from "./seed";

describe("database schema foundation", () => {
  it("defines all seven core tables with expected columns", () => {
    expect(getTableName(frames)).toBe("frames");
    expect(getTableName(transactions)).toBe("transactions");
    expect(getTableName(sessions)).toBe("sessions");
    expect(getTableName(rooms)).toBe("rooms");
    expect(getTableName(photos)).toBe("photos");
    expect(getTableName(shares)).toBe("shares");
    expect(getTableName(admins)).toBe("admins");

    expect(Object.keys(getTableColumns(sessions))).toEqual(
      expect.arrayContaining([
        "id",
        "transactionId",
        "tier",
        "mode",
        "booth",
        "frameId",
        "frameColor",
        "filter",
        "filterIntensity",
        "layout",
        "caption",
        "countdown",
        "shutterSound",
        "retakes",
        "email",
        "privacyConsentAt",
        "sessionTokenHash",
        "status",
        "createdAt",
      ]),
    );
    expect(Object.keys(getTableColumns(transactions))).toEqual(
      expect.arrayContaining([
        "id",
        "orderId",
        "sessionId",
        "amount",
        "status",
        "qrisUrl",
        "qrisString",
        "qrisExpiredAt",
        "paidAt",
        "rawWebhook",
        "createdAt",
      ]),
    );
  });

  it("throws a clear error when DATABASE_URL is missing", () => {
    const prev = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      expect(() => getDb()).toThrow(/DATABASE_URL is not configured/);
    } finally {
      if (prev !== undefined) process.env.DATABASE_URL = prev;
    }
  });
});

describe("initial Figma frames seed", () => {
  it("covers all 6 premium frames from the catalog without fabricating asset paths", () => {
    const catalogPremiumSlugs = FRAMES.filter((f) => f.group === "premium").map((f) => f.slug);
    const seedRows = buildInitialFramesSeed();

    expect(seedRows).toHaveLength(6);
    expect(seedRows.map((r) => r.slug)).toEqual(catalogPremiumSlugs);
    for (const row of seedRows) {
      expect(row.tier).toBe("premium");
      expect(row.overlayPath).toBeNull();
      expect(row.thumbnailPath).toBeNull();
      expect(row.published).toBe(false);
    }
  });

  it("validates every seeded frame against the Figma frame.json schema when overlayPath is supplied", () => {
    const seedRows = buildInitialFramesSeed({
      assets: {
        "retro-film": { overlayPath: "frames/retro-film/overlay.png", thumbnailPath: "frames/retro-film/thumb.png" },
        "ketupat-lebaran": { overlayPath: "frames/ketupat-lebaran/overlay.png" },
        "prom-night": { overlayPath: "frames/prom-night/overlay.png" },
        "confetti-birthday": { overlayPath: "frames/confetti-birthday/overlay.png" },
        "love-letter": { overlayPath: "frames/love-letter/overlay.png" },
        "polaroid-classic": { overlayPath: "frames/polaroid-classic/overlay.png" },
      },
    });

    for (const row of seedRows) {
      expect(row.published).toBe(true);
      const parsed = frameSchema.safeParse({
        id: row.slug,
        name: row.name,
        category: row.category,
        ...(row.tag ? { tag: row.tag } : {}),
        tier: row.tier,
        layout: row.layout,
        overlay: row.overlayPath,
        slots: row.slots,
        caption: row.captionStyle,
        published: row.published,
      });
      expect(parsed.success, `frame ${row.slug} should satisfy frameSchema`).toBe(true);
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("runs seed idempotently via upsert for all 6 frames", async () => {
    const inserted: unknown[] = [];
    const returning = vi.fn(async () => [inserted[inserted.length - 1]]);
    const onConflictDoUpdate = vi.fn(() => ({ returning }));
    const values = vi.fn((data: unknown) => {
      inserted.push(data);
      return { onConflictDoUpdate };
    });
    const insert = vi.fn(() => ({ values }));
    const mockDb = { insert } as unknown as Database;

    const first = await runSeed(mockDb);
    const second = await runSeed(mockDb);

    expect(first).toHaveLength(6);
    expect(second).toHaveLength(6);
    expect(insert).toHaveBeenCalledTimes(12);
    expect(onConflictDoUpdate).toHaveBeenCalledTimes(12);
  });
});
