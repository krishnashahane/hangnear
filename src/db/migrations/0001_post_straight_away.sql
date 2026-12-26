ALTER TABLE "events" DROP CONSTRAINT "events_status";--> statement-breakpoint
UPDATE "events" SET "status" = 'approved' WHERE "status" = 'pending';--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "status" SET DEFAULT 'approved';--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "locked_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_status" CHECK ("events"."status" in ('approved','rejected'));