import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export interface FrameSlot {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameCaptionStyle {
  font: string;
  color: string;
  y: number;
}

export const tierEnum = pgEnum("tier", ["free", "premium"]);
export const modeEnum = pgEnum("mode", ["single", "together"]);
export const boothEnum = pgEnum("booth", ["free", "premium", "frame", "filter", "together"]);
export const sessionStatusEnum = pgEnum("session_status", [
  "draft",
  "awaiting_payment",
  "active",
  "completed",
  "expired",
]);
export const transactionStatusEnum = pgEnum("transaction_status", [
  "pending",
  "paid",
  "expired",
  "failed",
  "flagged",
]);
export const roomStatusEnum = pgEnum("room_status", [
  "waiting",
  "ready",
  "active",
  "completed",
  "expired",
]);
export const photoKindEnum = pgEnum("photo_kind", ["strip_png", "gif", "pdf"]);
export const wallStatusEnum = pgEnum("wall_status", ["pending", "approved", "rejected"]);
export const emailStatusEnum = pgEnum("email_status", ["queued", "sent", "failed"]);
export const frameCategoryEnum = pgEnum("frame_category", [
  "classic",
  "seasonal",
  "celebration",
  "color",
]);
export const frameTagEnum = pgEnum("frame_tag", ["best-seller", "new"]);

export const frames = pgTable(
  "frames",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    category: frameCategoryEnum("category").notNull(),
    tag: frameTagEnum("tag"),
    tier: tierEnum("tier").notNull(),
    booth: boothEnum("booth").notNull().default("premium"),
    layout: text("layout").notNull(),
    slots: jsonb("slots").$type<FrameSlot[]>().notNull(),
    captionStyle: jsonb("caption_style").$type<FrameCaptionStyle | null>(),
    description: text("description"),
    overlayPath: text("overlay_path"),
    thumbnailPath: text("thumbnail_path"),
    published: boolean("published").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("frames_published_tier_idx").on(table.published, table.tier),
    index("frames_category_idx").on(table.category),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: text("order_id").notNull().unique(),
    sessionId: uuid("session_id").references((): AnyPgColumn => sessions.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    status: transactionStatusEnum("status").notNull().default("pending"),
    qrisUrl: text("qris_url"),
    qrisString: text("qris_string"),
    qrisExpiredAt: timestamp("qris_expired_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    rawWebhook: jsonb("raw_webhook").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("transactions_session_id_idx").on(table.sessionId),
    index("transactions_status_created_idx").on(table.status, table.createdAt),
    check("transactions_amount_positive", sql`${table.amount} > 0`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    transactionId: uuid("transaction_id").references(() => transactions.id, { onDelete: "set null" }),
    tier: tierEnum("tier").notNull().default("free"),
    mode: modeEnum("mode").notNull().default("single"),
    booth: boothEnum("booth").notNull(),
    frameId: uuid("frame_id").references(() => frames.id, { onDelete: "set null" }),
    frameColor: text("frame_color"),
    filter: text("filter").notNull().default("warm"),
    filterIntensity: integer("filter_intensity").notNull().default(100),
    layout: text("layout").notNull().default("1x4"),
    caption: text("caption").notNull().default(""),
    countdown: integer("countdown").notNull().default(3),
    shutterSound: boolean("shutter_sound").notNull().default(true),
    /** Glow (beauty) strength 0–100; null = off (API_CONTRACT SessionSettings.glow). */
    glow: integer("glow"),
    retakes: jsonb("retakes").$type<number[]>().notNull().default(sql`'[]'::jsonb`),
    email: text("email").notNull(),
    privacyConsentAt: timestamp("privacy_consent_at", { withTimezone: true }).notNull(),
    sessionTokenHash: text("session_token_hash").notNull(),
    emailStatus: emailStatusEnum("email_status"),
    emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
    emailAttempts: integer("email_attempts").notNull().default(0),
    status: sessionStatusEnum("status").notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("sessions_transaction_id_idx").on(table.transactionId),
    index("sessions_frame_id_idx").on(table.frameId),
    index("sessions_status_created_idx").on(table.status, table.createdAt),
    check(
      "sessions_filter_intensity_range",
      sql`${table.filterIntensity} >= 0 AND ${table.filterIntensity} <= 100`,
    ),
    check("sessions_countdown_valid", sql`${table.countdown} IN (3, 5, 10)`),
    check("sessions_caption_length", sql`char_length(${table.caption}) <= 30`),
  ],
);

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    hostSessionId: uuid("host_session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    /** Host's name, shown in the lobby and under their photos (≤ 20, API_CONTRACT Q25). */
    hostName: text("host_name"),
    /** Who the host invites; pre-fills the guest's name (≤ 20). */
    partnerName: text("partner_name"),
    guestName: text("guest_name"),
    guestTokenHash: text("guest_token_hash"),
    /** The host's short note for the guest (≤ 80); `message` in the API. */
    hostMessage: text("host_message"),
    messageAt: timestamp("message_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    status: roomStatusEnum("status").notNull().default("waiting"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("rooms_host_session_idx").on(table.hostSessionId),
    index("rooms_status_expires_idx").on(table.status, table.expiresAt),
    check(
      "rooms_guest_name_length",
      sql`${table.guestName} IS NULL OR char_length(${table.guestName}) <= 20`,
    ),
  ],
);

export const photos = pgTable(
  "photos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    kind: photoKindEnum("kind").notNull(),
    storagePath: text("storage_path").notNull(),
    mimeType: text("mime_type"),
    sizeBytes: integer("size_bytes"),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("photos_session_kind_idx").on(table.sessionId, table.kind),
    index("photos_expires_at_idx").on(table.expiresAt),
  ],
);

export const shares = pgTable(
  "shares",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    photoId: uuid("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    onWall: boolean("on_wall").notNull().default(false),
    wallStatus: wallStatusEnum("wall_status").notNull().default("pending"),
    displayName: text("display_name"),
    hostConsent: boolean("host_consent").notNull().default(false),
    guestConsent: boolean("guest_consent").notNull().default(false),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("shares_photo_id_idx").on(table.photoId),
    index("shares_wall_idx").on(table.onWall, table.wallStatus, table.approvedAt),
  ],
);

export const admins = pgTable("admins", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type FrameRow = typeof frames.$inferSelect;
export type NewFrameRow = typeof frames.$inferInsert;
export type TransactionRow = typeof transactions.$inferSelect;
export type NewTransactionRow = typeof transactions.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
export type RoomRow = typeof rooms.$inferSelect;
export type NewRoomRow = typeof rooms.$inferInsert;
export type PhotoRow = typeof photos.$inferSelect;
export type NewPhotoRow = typeof photos.$inferInsert;
export type ShareRow = typeof shares.$inferSelect;
export type NewShareRow = typeof shares.$inferInsert;
export type AdminRow = typeof admins.$inferSelect;
export type NewAdminRow = typeof admins.$inferInsert;
