CREATE TABLE "badges" (
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badges_user_id_kind_pk" PRIMARY KEY("user_id","kind"),
	CONSTRAINT "badges_kind" CHECK ("badges"."kind" in ('women','students'))
);
--> statement-breakpoint
CREATE TABLE "checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"place_id" text DEFAULT '' NOT NULL,
	"place_name" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checks_kind" CHECK ("checks"."kind" in ('host','place','women','students')),
	CONSTRAINT "checks_state" CHECK ("checks"."state" in ('open','yes','no')),
	CONSTRAINT "checks_about" CHECK (("checks"."kind" = 'place') = ("checks"."place_id" <> ''))
);
--> statement-breakpoint
CREATE TABLE "crew_people" (
	"crew_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crew_people_crew_id_user_id_pk" PRIMARY KEY("crew_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "crews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"every" text,
	"nudged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crews_name" CHECK (length("crews"."name") between 2 and 40),
	CONSTRAINT "crews_every" CHECK ("crews"."every" in ('week','fortnight','month'))
);
--> statement-breakpoint
CREATE TABLE "home_safe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"friend_id" text NOT NULL,
	"what" text NOT NULL,
	"tz" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"asked_at" timestamp with time zone,
	"late_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "home_safe_two" CHECK ("home_safe"."user_id" <> "home_safe"."friend_id"),
	CONSTRAINT "home_safe_what" CHECK (length("home_safe"."what") between 2 and 80)
);
--> statement-breakpoint
CREATE TABLE "link_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ask_id" uuid NOT NULL,
	"guest" text NOT NULL,
	"name" text NOT NULL,
	"answer" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_answers_answer" CHECK ("link_answers"."answer" in ('yes','no')),
	CONSTRAINT "link_answers_name" CHECK (length("link_answers"."name") between 2 and 40)
);
--> statement-breakpoint
CREATE TABLE "link_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"from_id" text NOT NULL,
	"code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_asks_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "plan_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"event_id" uuid,
	"place_id" text,
	"name" text NOT NULL,
	"n" integer NOT NULL,
	CONSTRAINT "plan_options_one" CHECK (("plan_options"."event_id" is null) <> ("plan_options"."place_id" is null))
);
--> statement-breakpoint
CREATE TABLE "plan_people" (
	"plan_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"out" boolean DEFAULT false NOT NULL,
	CONSTRAINT "plan_people_plan_id_user_id_pk" PRIMARY KEY("plan_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "plan_votes" (
	"plan_id" uuid NOT NULL,
	"option_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_votes_option_id_user_id_pk" PRIMARY KEY("option_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"crew_id" uuid,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"tz" text NOT NULL,
	"goal" integer DEFAULT 4 NOT NULL,
	"chosen_id" uuid,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_title" CHECK (length("plans"."title") between 2 and 80),
	CONSTRAINT "plans_goal" CHECK ("plans"."goal" between 2 and 20)
);
--> statement-breakpoint
CREATE TABLE "solos" (
	"event_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"n" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "solos_event_id_user_id_pk" PRIMARY KEY("event_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "split_people" (
	"split_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"amount" integer NOT NULL,
	"paid_at" timestamp with time zone,
	CONSTRAINT "split_people_split_id_user_id_pk" PRIMARY KEY("split_id","user_id"),
	CONSTRAINT "split_people_amount" CHECK ("split_people"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "splits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"what" text NOT NULL,
	"total" integer NOT NULL,
	"upi" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "splits_what" CHECK (length("splits"."what") between 2 and 80),
	CONSTRAINT "splits_total" CHECK ("splits"."total" between 100 and 50000000)
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "audience" text DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "badges" ADD CONSTRAINT "badges_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crew_people" ADD CONSTRAINT "crew_people_crew_id_crews_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crew_people" ADD CONSTRAINT "crew_people_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crews" ADD CONSTRAINT "crews_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_safe" ADD CONSTRAINT "home_safe_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_safe" ADD CONSTRAINT "home_safe_friend_id_user_id_fk" FOREIGN KEY ("friend_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_answers" ADD CONSTRAINT "link_answers_ask_id_link_asks_id_fk" FOREIGN KEY ("ask_id") REFERENCES "public"."link_asks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_asks" ADD CONSTRAINT "link_asks_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_asks" ADD CONSTRAINT "link_asks_from_id_user_id_fk" FOREIGN KEY ("from_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_options" ADD CONSTRAINT "plan_options_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_options" ADD CONSTRAINT "plan_options_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_people" ADD CONSTRAINT "plan_people_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_people" ADD CONSTRAINT "plan_people_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_votes" ADD CONSTRAINT "plan_votes_option_id_plan_options_id_fk" FOREIGN KEY ("option_id") REFERENCES "public"."plan_options"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_votes" ADD CONSTRAINT "plan_votes_plan_id_user_id_plan_people_plan_id_user_id_fk" FOREIGN KEY ("plan_id","user_id") REFERENCES "public"."plan_people"("plan_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_crew_id_crews_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solos" ADD CONSTRAINT "solos_event_id_user_id_going_event_id_user_id_fk" FOREIGN KEY ("event_id","user_id") REFERENCES "public"."going"("event_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_people" ADD CONSTRAINT "split_people_split_id_splits_id_fk" FOREIGN KEY ("split_id") REFERENCES "public"."splits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "split_people" ADD CONSTRAINT "split_people_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "splits" ADD CONSTRAINT "splits_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "checks_once" ON "checks" USING btree ("user_id","kind","place_id");--> statement-breakpoint
CREATE UNIQUE INDEX "checks_place" ON "checks" USING btree ("place_id") WHERE "checks"."kind" = 'place' and "checks"."state" = 'yes';--> statement-breakpoint
CREATE INDEX "checks_open" ON "checks" USING btree ("state","created_at");--> statement-breakpoint
CREATE INDEX "crew_people_user" ON "crew_people" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "crews_owner" ON "crews" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "home_safe_one" ON "home_safe" USING btree ("user_id") WHERE "home_safe"."done_at" is null;--> statement-breakpoint
CREATE INDEX "home_safe_due" ON "home_safe" USING btree ("due_at") WHERE "home_safe"."done_at" is null;--> statement-breakpoint
CREATE INDEX "home_safe_friend" ON "home_safe" USING btree ("friend_id");--> statement-breakpoint
CREATE UNIQUE INDEX "link_answers_once" ON "link_answers" USING btree ("ask_id","guest");--> statement-breakpoint
CREATE UNIQUE INDEX "link_asks_once" ON "link_asks" USING btree ("event_id","from_id");--> statement-breakpoint
CREATE INDEX "link_asks_from" ON "link_asks" USING btree ("from_id");--> statement-breakpoint
CREATE UNIQUE INDEX "plan_options_order" ON "plan_options" USING btree ("plan_id","n");--> statement-breakpoint
CREATE INDEX "plan_options_event" ON "plan_options" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "plan_people_user" ON "plan_people" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "plan_votes_person" ON "plan_votes" USING btree ("plan_id","user_id");--> statement-breakpoint
CREATE INDEX "plans_owner" ON "plans" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "plans_crew" ON "plans" USING btree ("crew_id","starts_at");--> statement-breakpoint
CREATE INDEX "plans_soon" ON "plans" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "solos_group" ON "solos" USING btree ("event_id","n");--> statement-breakpoint
CREATE INDEX "split_people_user" ON "split_people" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "splits_owner" ON "splits" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_audience" CHECK ("events"."audience" in ('all','women','students'));