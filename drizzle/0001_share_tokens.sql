ALTER TABLE "shares" ADD COLUMN "token_hash" text;--> statement-breakpoint
ALTER TABLE "shares" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shares" ADD COLUMN "revoked_at" timestamp with time zone;