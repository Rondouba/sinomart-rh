CREATE TYPE "public"."presence_status" AS ENUM('AVAILABLE', 'MEETING', 'MISSION', 'ABSENT');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "presence_status" "presence_status" DEFAULT 'AVAILABLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "presence_note" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "presence_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "temp_password_enc" text;