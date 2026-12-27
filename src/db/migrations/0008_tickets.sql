CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid,
	"user_id" text,
	"host_id" text,
	"amount" integer NOT NULL,
	"fee" integer NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"link_id" text,
	"url" text,
	"payment_id" text,
	"hold_until" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_link_id_unique" UNIQUE("link_id"),
	CONSTRAINT "orders_payment_id_unique" UNIQUE("payment_id"),
	CONSTRAINT "orders_state" CHECK ("orders"."state" in ('open','paid','refund','refunded','kept','expired')),
	CONSTRAINT "orders_amount" CHECK ("orders"."amount" >= 100 and "orders"."fee" between 0 and "orders"."amount")
);
--> statement-breakpoint
CREATE TABLE "payees" (
	"user_id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payees_account" CHECK ("payees"."account_id" ~ '^acc_[A-Za-z0-9]{8,30}$')
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "ticketed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_host_id_user_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payees" ADD CONSTRAINT "payees_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_one" ON "orders" USING btree ("event_id","user_id") WHERE "orders"."state" in ('open','paid');--> statement-breakpoint
CREATE INDEX "orders_event" ON "orders" USING btree ("event_id","state");--> statement-breakpoint
CREATE INDEX "orders_user" ON "orders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "orders_host" ON "orders" USING btree ("host_id");--> statement-breakpoint
CREATE INDEX "orders_todo" ON "orders" USING btree ("state","created_at");