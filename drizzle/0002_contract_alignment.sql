ALTER TABLE "frames" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "host_name" text;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "partner_name" text;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "message_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "glow" integer;