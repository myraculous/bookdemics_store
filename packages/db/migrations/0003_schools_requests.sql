CREATE TABLE "invitation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"request_id" uuid,
	"contact_name" text NOT NULL,
	"phone" text,
	"email" text,
	"roles" text[] NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"opened_at" timestamp with time zone,
	"accepted_by_user_id" text,
	"accepted_at" timestamp with time zone,
	"created_by_staff_id" text,
	"intake_source" text DEFAULT 'whatsapp' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitation_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "invitation_contact" CHECK ("invitation"."phone" IS NOT NULL OR "invitation"."email" IS NOT NULL),
	CONSTRAINT "invitation_accept_consistent" CHECK (("invitation"."status" = 'accepted') = ("invitation"."accepted_by_user_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "membership" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"roles" text[] NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"job_title" text,
	"verified_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organisation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" text DEFAULT 'school' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"school_levels" text[] DEFAULT '{}'::text[] NOT NULL,
	"phone" text,
	"email" text,
	"address" jsonb,
	"city" text,
	"pod_eligible" boolean DEFAULT false NOT NULL,
	"coupon_eligible" boolean DEFAULT false NOT NULL,
	"org_discount_bp" integer DEFAULT 0 NOT NULL,
	"first_touch" jsonb,
	"referred_by_organisation_id" uuid,
	"created_by_type" text NOT NULL,
	"created_by" text,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_discount_range" CHECK ("organisation"."org_discount_bp" BETWEEN 0 AND 5000)
);
--> statement-breakpoint
CREATE TABLE "term" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	CONSTRAINT "term_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "internal_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"body" text NOT NULL,
	"author_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" text NOT NULL,
	"organisation_id" uuid NOT NULL,
	"title" text NOT NULL,
	"term_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by_type" text NOT NULL,
	"created_by_user_id" text,
	"intake_source" text NOT NULL,
	"source_request_id" uuid,
	"source_text" text,
	"delivery_deadline" date,
	"revision" integer DEFAULT 1 NOT NULL,
	"assigned_staff_id" text,
	"submitted_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"welcome_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "request_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"body" text,
	"from_status" text,
	"to_status" text,
	"actor_id" text,
	"actor_type" text NOT NULL,
	"attachment_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"section_id" uuid,
	"sort" integer DEFAULT 0 NOT NULL,
	"orig_text" text NOT NULL,
	"orig_title" text,
	"orig_author" text,
	"orig_publisher" text,
	"orig_edition" text,
	"orig_isbn" text,
	"orig_qty" integer,
	"orig_class" text,
	"orig_notes" text,
	"source_attachment_id" uuid,
	"import_row_id" uuid,
	"edition_id" uuid,
	"qty_requested" integer NOT NULL,
	"match_status" text DEFAULT 'unmatched' NOT NULL,
	"match_candidates" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"line_status" text DEFAULT 'open' NOT NULL,
	"accept_alternatives" boolean DEFAULT true NOT NULL,
	"qty_accepted" integer DEFAULT 0 NOT NULL,
	"repeat_group_key" text,
	"flags" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_line_import_row_id_unique" UNIQUE("import_row_id"),
	CONSTRAINT "request_line_qty_positive" CHECK ("request_line"."qty_requested" > 0 AND "request_line"."qty_requested" <= 100000),
	CONSTRAINT "request_line_qty_accepted" CHECK (0 <= "request_line"."qty_accepted" AND "request_line"."qty_accepted" <= "request_line"."qty_requested")
);
--> statement-breakpoint
CREATE TABLE "request_line_change" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_line_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"field" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"reason" text,
	"source" text NOT NULL,
	"attachment_id" uuid,
	"audio_offset_s" integer,
	"actor_id" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_section" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_fallback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"request_id" uuid,
	"step" text NOT NULL,
	"reason_code" text NOT NULL,
	"note" text,
	"staff_id" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_batch" ADD COLUMN "sheet" text;--> statement-breakpoint
ALTER TABLE "import_batch" ADD COLUMN "header_row" integer;--> statement-breakpoint
ALTER TABLE "import_batch" ADD COLUMN "mapping" jsonb;--> statement-breakpoint
ALTER TABLE "import_row" ADD COLUMN "resolution" text DEFAULT 'keep' NOT NULL;--> statement-breakpoint
ALTER TABLE "import_row" ADD COLUMN "committed_line_id" uuid;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_note" ADD CONSTRAINT "internal_note_request_id_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_event" ADD CONSTRAINT "request_event_request_id_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_line" ADD CONSTRAINT "request_line_request_id_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_line" ADD CONSTRAINT "request_line_section_id_request_section_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."request_section"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_line" ADD CONSTRAINT "request_line_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_line_change" ADD CONSTRAINT "request_line_change_request_line_id_request_line_id_fk" FOREIGN KEY ("request_line_id") REFERENCES "public"."request_line"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_section" ADD CONSTRAINT "request_section_request_id_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitation_org_idx" ON "invitation" USING btree ("organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "membership_user_org_uq" ON "membership" USING btree ("user_id","organisation_id");--> statement-breakpoint
CREATE INDEX "membership_org_idx" ON "membership" USING btree ("organisation_id");--> statement-breakpoint
CREATE INDEX "organisation_name_idx" ON "organisation" USING btree ("name");--> statement-breakpoint
CREATE INDEX "internal_note_request_idx" ON "internal_note" USING btree ("request_id","at");--> statement-breakpoint
CREATE INDEX "request_org_idx" ON "request" USING btree ("organisation_id","updated_at");--> statement-breakpoint
CREATE INDEX "request_status_idx" ON "request" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "request_event_request_idx" ON "request_event" USING btree ("request_id","at");--> statement-breakpoint
CREATE INDEX "request_line_request_idx" ON "request_line" USING btree ("request_id","sort");--> statement-breakpoint
CREATE INDEX "request_line_change_line_idx" ON "request_line_change" USING btree ("request_line_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "request_section_name_uq" ON "request_section" USING btree ("request_id","name");