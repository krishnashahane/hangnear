CREATE TABLE "answers" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "area_names" (
	"key" text NOT NULL,
	"area_id" integer NOT NULL,
	"weight" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "areas" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"cc" char(2) NOT NULL,
	"state" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"population" integer NOT NULL,
	"tz" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countries" (
	"cc" char(2) PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	"continent" char(2) NOT NULL,
	"currency" char(3) NOT NULL,
	"population" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spots" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"thumb" text NOT NULL,
	"file" text NOT NULL,
	"image" text,
	"about" text,
	"author" text,
	"license" text,
	"license_url" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "states" (
	"code" text PRIMARY KEY NOT NULL,
	"cc" char(2) NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL
);
--> statement-breakpoint
DROP INDEX "events_public";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "state" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "cc" char(2) DEFAULT 'IN' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "cc" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "country" text DEFAULT 'India' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "country" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "tz" text DEFAULT 'Asia/Kolkata' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "tz" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "currency" char(3) DEFAULT 'INR' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "currency" DROP DEFAULT;--> statement-breakpoint
CREATE INDEX "area_names_key" ON "area_names" USING btree ("key" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "areas_at" ON "areas" USING btree ("lat","lng");--> statement-breakpoint
CREATE INDEX "areas_state" ON "areas" USING btree ("cc","state","population");--> statement-breakpoint
CREATE INDEX "states_cc" ON "states" USING btree ("cc");--> statement-breakpoint
CREATE INDEX "states_key" ON "states" USING btree ("key" text_pattern_ops);--> statement-breakpoint
CREATE INDEX "events_near" ON "events" USING btree ("status","lat","lng");--> statement-breakpoint
CREATE INDEX "events_country" ON "events" USING btree ("cc","status","ends_at");--> statement-breakpoint
UPDATE "events" SET "city" = initcap("city") WHERE "city" IN ('pune','mumbai','bengaluru','delhi');