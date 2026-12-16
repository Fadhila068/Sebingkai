CREATE TYPE "public"."booth" AS ENUM('free', 'premium', 'frame', 'filter', 'together');--> statement-breakpoint
CREATE TYPE "public"."email_status" AS ENUM('queued', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."frame_category" AS ENUM('classic', 'seasonal', 'celebration', 'color');--> statement-breakpoint
CREATE TYPE "public"."frame_tag" AS ENUM('best-seller', 'new');--> statement-breakpoint
CREATE TYPE "public"."mode" AS ENUM('single', 'together');--> statement-breakpoint
CREATE TYPE "public"."photo_kind" AS ENUM('strip_png', 'gif', 'pdf');--> statement-breakpoint
CREATE TYPE "public"."room_status" AS ENUM('waiting', 'ready', 'active', 'completed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('draft', 'awaiting_payment', 'active', 'completed', 'expired');--> statement-breakpoint
CREATE TYPE "public"."tier" AS ENUM('free', 'premium');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('pending', 'paid', 'expired', 'failed', 'flagged');--> statement-breakpoint
CREATE TYPE "public"."wall_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "admins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admins_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "frames" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"category" "frame_category" NOT NULL,
	"tag" "frame_tag",
	"tier" "tier" NOT NULL,
	"booth" "booth" DEFAULT 'premium' NOT NULL,
	"layout" text NOT NULL,
	"slots" jsonb NOT NULL,
	"caption_style" jsonb,
	"description" text,
	"overlay_path" text,
	"thumbnail_path" text,
	"published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "frames_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"kind" "photo_kind" NOT NULL,
	"storage_path" text NOT NULL,
	"mime_type" text,
	"size_bytes" integer,
	"uploaded_at" timestamp with time zone,
	"emailed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rooms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"host_session_id" uuid NOT NULL,
	"guest_name" text,
	"guest_token_hash" text,
	"host_message" text,
	"expires_at" timestamp with time zone NOT NULL,
	"status" "room_status" DEFAULT 'waiting' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rooms_code_unique" UNIQUE("code"),
	CONSTRAINT "rooms_guest_name_length" CHECK ("rooms"."guest_name" IS NULL OR char_length("rooms"."guest_name") <= 20)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid,
	"tier" "tier" DEFAULT 'free' NOT NULL,
	"mode" "mode" DEFAULT 'single' NOT NULL,
	"booth" "booth" NOT NULL,
	"frame_id" uuid,
	"frame_color" text,
	"filter" text DEFAULT 'warm' NOT NULL,
	"filter_intensity" integer DEFAULT 100 NOT NULL,
	"layout" text DEFAULT '1x4' NOT NULL,
	"caption" text DEFAULT '' NOT NULL,
	"countdown" integer DEFAULT 3 NOT NULL,
	"shutter_sound" boolean DEFAULT true NOT NULL,
	"retakes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"email" text NOT NULL,
	"privacy_consent_at" timestamp with time zone NOT NULL,
	"session_token_hash" text NOT NULL,
	"email_status" "email_status",
	"email_sent_at" timestamp with time zone,
	"email_attempts" integer DEFAULT 0 NOT NULL,
	"status" "session_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_filter_intensity_range" CHECK ("sessions"."filter_intensity" >= 0 AND "sessions"."filter_intensity" <= 100),
	CONSTRAINT "sessions_countdown_valid" CHECK ("sessions"."countdown" IN (3, 5, 10)),
	CONSTRAINT "sessions_caption_length" CHECK (char_length("sessions"."caption") <= 30)
);
--> statement-breakpoint
CREATE TABLE "shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"photo_id" uuid NOT NULL,
	"on_wall" boolean DEFAULT false NOT NULL,
	"wall_status" "wall_status" DEFAULT 'pending' NOT NULL,
	"display_name" text,
	"host_consent" boolean DEFAULT false NOT NULL,
	"guest_consent" boolean DEFAULT false NOT NULL,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shares_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" text NOT NULL,
	"session_id" uuid,
	"amount" integer NOT NULL,
	"status" "transaction_status" DEFAULT 'pending' NOT NULL,
	"qris_url" text,
	"qris_string" text,
	"qris_expired_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"raw_webhook" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_order_id_unique" UNIQUE("order_id"),
	CONSTRAINT "transactions_amount_positive" CHECK ("transactions"."amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_host_session_id_sessions_id_fk" FOREIGN KEY ("host_session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_frame_id_frames_id_fk" FOREIGN KEY ("frame_id") REFERENCES "public"."frames"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_photo_id_photos_id_fk" FOREIGN KEY ("photo_id") REFERENCES "public"."photos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "frames_published_tier_idx" ON "frames" USING btree ("published","tier");--> statement-breakpoint
CREATE INDEX "frames_category_idx" ON "frames" USING btree ("category");--> statement-breakpoint
CREATE INDEX "photos_session_kind_idx" ON "photos" USING btree ("session_id","kind");--> statement-breakpoint
CREATE INDEX "photos_expires_at_idx" ON "photos" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "rooms_host_session_idx" ON "rooms" USING btree ("host_session_id");--> statement-breakpoint
CREATE INDEX "rooms_status_expires_idx" ON "rooms" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "sessions_transaction_id_idx" ON "sessions" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "sessions_frame_id_idx" ON "sessions" USING btree ("frame_id");--> statement-breakpoint
CREATE INDEX "sessions_status_created_idx" ON "sessions" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "shares_photo_id_idx" ON "shares" USING btree ("photo_id");--> statement-breakpoint
CREATE INDEX "shares_wall_idx" ON "shares" USING btree ("on_wall","wall_status","approved_at");--> statement-breakpoint
CREATE INDEX "transactions_session_id_idx" ON "transactions" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "transactions_status_created_idx" ON "transactions" USING btree ("status","created_at");