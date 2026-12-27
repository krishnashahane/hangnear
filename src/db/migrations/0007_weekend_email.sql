CREATE TABLE "digests" (
	"user_id" text PRIMARY KEY NOT NULL,
	"area_id" text NOT NULL,
	"lang" text DEFAULT 'en' NOT NULL,
	"sent_for" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "digests" ADD CONSTRAINT "digests_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "digests_sent" ON "digests" USING btree ("sent_for");