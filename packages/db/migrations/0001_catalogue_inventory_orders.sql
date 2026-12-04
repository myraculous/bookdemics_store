CREATE TABLE "curated_list" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	CONSTRAINT "curated_list_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "curated_list_item" (
	"list_id" uuid NOT NULL,
	"edition_id" uuid NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "curated_list_item_list_id_edition_id_pk" PRIMARY KEY("list_id","edition_id")
);
--> statement-breakpoint
CREATE TABLE "curriculum" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "curriculum_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "edition" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"slug" text NOT NULL,
	"isbn13" text,
	"isbn10" text,
	"edition_label" text NOT NULL,
	"format" text DEFAULT 'paperback' NOT NULL,
	"publisher_id" uuid,
	"publication_year" integer,
	"price_kobo" bigint NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"superseded_by_edition_id" uuid,
	"cover_attachment_id" uuid,
	"cover_licence" text,
	"weight_g" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "edition_sku_unique" UNIQUE("sku"),
	CONSTRAINT "edition_slug_unique" UNIQUE("slug"),
	CONSTRAINT "edition_price_positive" CHECK ("edition"."price_kobo" > 0),
	CONSTRAINT "edition_isbn13_format" CHECK ("edition"."isbn13" IS NULL OR "edition"."isbn13" ~ '^[0-9]{13}$')
);
--> statement-breakpoint
CREATE TABLE "edition_class" (
	"edition_id" uuid NOT NULL,
	"class_id" uuid NOT NULL,
	CONSTRAINT "edition_class_edition_id_class_id_pk" PRIMARY KEY("edition_id","class_id")
);
--> statement-breakpoint
CREATE TABLE "edition_curriculum" (
	"edition_id" uuid NOT NULL,
	"curriculum_id" uuid NOT NULL,
	CONSTRAINT "edition_curriculum_edition_id_curriculum_id_pk" PRIMARY KEY("edition_id","curriculum_id")
);
--> statement-breakpoint
CREATE TABLE "edition_subject" (
	"edition_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	CONSTRAINT "edition_subject_edition_id_subject_id_pk" PRIMARY KEY("edition_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "level" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "level_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "publisher" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	CONSTRAINT "publisher_name_unique" UNIQUE("name"),
	CONSTRAINT "publisher_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "school_class" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"level_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "school_class_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "subject" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "subject_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "title" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"subtitle" text,
	"authors" text[] DEFAULT '{}'::text[] NOT NULL,
	"series" text,
	"description" text,
	"category" text NOT NULL,
	"search_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "title_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "allocation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_line_id" uuid NOT NULL,
	"edition_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"qty_dispatched" integer DEFAULT 0 NOT NULL,
	"state" text NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "allocation_qty_positive" CHECK ("allocation"."qty" > 0),
	CONSTRAINT "allocation_dispatch_le_qty" CHECK ("allocation"."qty_dispatched" >= 0 AND "allocation"."qty_dispatched" <= "allocation"."qty")
);
--> statement-breakpoint
CREATE TABLE "location" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "location_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "stock_level" (
	"edition_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"inbound_sourced" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_level_edition_id_location_id_pk" PRIMARY KEY("edition_id","location_id"),
	CONSTRAINT "stock_reserved_nonneg" CHECK ("stock_level"."reserved" >= 0),
	CONSTRAINT "stock_no_oversell" CHECK ("stock_level"."on_hand" >= "stock_level"."reserved"),
	CONSTRAINT "stock_inbound_nonneg" CHECK ("stock_level"."inbound_sourced" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edition_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"type" text NOT NULL,
	"on_hand_delta" integer DEFAULT 0 NOT NULL,
	"reserved_delta" integer DEFAULT 0 NOT NULL,
	"reason_code" text,
	"note" text,
	"actor_id" text,
	"ref_type" text,
	"ref_id" text,
	"idempotency_key" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_movement_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "cart" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"anonymous_id" text,
	"user_id" text,
	"status" text DEFAULT 'open' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cart_line" (
	"cart_id" uuid NOT NULL,
	"edition_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"added_price_kobo" bigint NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cart_line_cart_id_edition_id_pk" PRIMARY KEY("cart_id","edition_id"),
	CONSTRAINT "cart_qty_range" CHECK ("cart_line"."qty" > 0 AND "cart_line"."qty" <= 500)
);
--> statement-breakpoint
CREATE TABLE "daily_counter" (
	"scope" text NOT NULL,
	"day" text NOT NULL,
	"value" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_counter_scope_day_pk" PRIMARY KEY("scope","day")
);
--> statement-breakpoint
CREATE TABLE "delivery_zone" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"city" text NOT NULL,
	"kind" text DEFAULT 'delivery' NOT NULL,
	"fee_kobo" bigint DEFAULT 0 NOT NULL,
	"eta" text NOT NULL,
	"pod_eligible" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "delivery_zone_slug_unique" UNIQUE("slug"),
	CONSTRAINT "zone_fee_nonneg" CHECK ("delivery_zone"."fee_kobo" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref" text NOT NULL,
	"type" text NOT NULL,
	"organisation_id" uuid,
	"customer_user_id" text,
	"anonymous_id" text,
	"contact_name" text NOT NULL,
	"contact_phone" text NOT NULL,
	"contact_email" text,
	"status" text NOT NULL,
	"payment_status" text DEFAULT 'unpaid' NOT NULL,
	"payment_method" text NOT NULL,
	"subtotal_kobo" bigint NOT NULL,
	"discount_kobo" bigint DEFAULT 0 NOT NULL,
	"tax_kobo" bigint DEFAULT 0 NOT NULL,
	"delivery_fee_kobo" bigint DEFAULT 0 NOT NULL,
	"total_kobo" bigint NOT NULL,
	"delivery_zone_id" uuid,
	"delivery_address" jsonb,
	"attribution" jsonb,
	"payment_reference" text,
	"idempotency_key" text,
	"term_id" uuid,
	"confirmed_at" timestamp with time zone,
	"reservation_expires_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"cancelled_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_ref_unique" UNIQUE("ref"),
	CONSTRAINT "order_payment_reference_unique" UNIQUE("payment_reference"),
	CONSTRAINT "order_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "order_total_consistent" CHECK ("order"."total_kobo" = "order"."subtotal_kobo" - "order"."discount_kobo" + "order"."tax_kobo" + "order"."delivery_fee_kobo"),
	CONSTRAINT "order_total_nonneg" CHECK ("order"."total_kobo" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"edition_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"qty" integer NOT NULL,
	"unit_price_kobo" bigint NOT NULL,
	"discount_kobo" bigint DEFAULT 0 NOT NULL,
	"line_total_kobo" bigint NOT NULL,
	"qty_allocated" integer DEFAULT 0 NOT NULL,
	"qty_dispatched" integer DEFAULT 0 NOT NULL,
	"qty_delivered" integer DEFAULT 0 NOT NULL,
	"qty_returned" integer DEFAULT 0 NOT NULL,
	"quote_line_id" uuid,
	CONSTRAINT "order_line_quote_line_id_unique" UNIQUE("quote_line_id"),
	CONSTRAINT "order_line_qty_positive" CHECK ("order_line"."qty" > 0),
	CONSTRAINT "order_line_qty_chain" CHECK (0 <= "order_line"."qty_returned" AND "order_line"."qty_returned" <= "order_line"."qty_delivered" AND "order_line"."qty_delivered" <= "order_line"."qty_dispatched" AND "order_line"."qty_dispatched" <= "order_line"."qty_allocated" AND "order_line"."qty_allocated" <= "order_line"."qty")
);
--> statement-breakpoint
CREATE TABLE "order_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"from_status" text,
	"to_status" text NOT NULL,
	"actor_id" text,
	"reason" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "phone_verification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"anonymous_id" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"status" text DEFAULT 'packed' NOT NULL,
	"carrier" text,
	"dispatched_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_line" (
	"shipment_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "shipment_line_shipment_id_order_line_id_pk" PRIMARY KEY("shipment_id","order_line_id"),
	CONSTRAINT "shipment_line_qty_positive" CHECK ("shipment_line"."qty" > 0)
);
--> statement-breakpoint
CREATE TABLE "sourcing_enquiry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"edition_id" uuid,
	"requested_text" text,
	"qty" integer NOT NULL,
	"needed_by" text,
	"contact_name" text NOT NULL,
	"contact_phone" text NOT NULL,
	"contact_email" text,
	"status" text DEFAULT 'new' NOT NULL,
	"anonymous_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"method" text NOT NULL,
	"provider" text,
	"amount_kobo" bigint NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"reference" text,
	"provider_reference" text,
	"reverses_payment_id" uuid,
	"evidence_attachment_id" uuid,
	"receipt_attachment_id" uuid,
	"note" text,
	"recorded_by" text,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "payment_amount_sign" CHECK (("payment"."method" = 'reversal' AND "payment"."amount_kobo" < 0) OR ("payment"."method" <> 'reversal' AND "payment"."amount_kobo" > 0))
);
--> statement-breakpoint
CREATE TABLE "payment_allocation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_id" uuid NOT NULL,
	"order_id" uuid,
	"external_invoice_id" uuid,
	"amount_kobo" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"result" text
);
--> statement-breakpoint
CREATE TABLE "import_batch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"attachment_id" uuid,
	"file_sha256" text NOT NULL,
	"mapping_hash" text NOT NULL,
	"filename" text NOT NULL,
	"status" text DEFAULT 'staged' NOT NULL,
	"rows_total" integer DEFAULT 0 NOT NULL,
	"rows_valid" integer DEFAULT 0 NOT NULL,
	"rows_error" integer DEFAULT 0 NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"committed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "import_row" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"raw" jsonb NOT NULL,
	"parsed" jsonb,
	"errors" text[] DEFAULT '{}'::text[] NOT NULL,
	"warnings" text[] DEFAULT '{}'::text[] NOT NULL,
	"result" text
);
--> statement-breakpoint
ALTER TABLE "curated_list_item" ADD CONSTRAINT "curated_list_item_list_id_curated_list_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."curated_list"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curated_list_item" ADD CONSTRAINT "curated_list_item_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition" ADD CONSTRAINT "edition_title_id_title_id_fk" FOREIGN KEY ("title_id") REFERENCES "public"."title"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition" ADD CONSTRAINT "edition_publisher_id_publisher_id_fk" FOREIGN KEY ("publisher_id") REFERENCES "public"."publisher"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_class" ADD CONSTRAINT "edition_class_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_class" ADD CONSTRAINT "edition_class_class_id_school_class_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."school_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_curriculum" ADD CONSTRAINT "edition_curriculum_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_curriculum" ADD CONSTRAINT "edition_curriculum_curriculum_id_curriculum_id_fk" FOREIGN KEY ("curriculum_id") REFERENCES "public"."curriculum"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_subject" ADD CONSTRAINT "edition_subject_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edition_subject" ADD CONSTRAINT "edition_subject_subject_id_subject_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subject"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_class" ADD CONSTRAINT "school_class_level_id_level_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."level"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_location_id_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_level" ADD CONSTRAINT "stock_level_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_level" ADD CONSTRAINT "stock_level_location_id_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movement" ADD CONSTRAINT "stock_movement_location_id_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."location"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_line" ADD CONSTRAINT "cart_line_cart_id_cart_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."cart"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_line" ADD CONSTRAINT "cart_line_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order" ADD CONSTRAINT "order_delivery_zone_id_delivery_zone_id_fk" FOREIGN KEY ("delivery_zone_id") REFERENCES "public"."delivery_zone"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_history" ADD CONSTRAINT "order_status_history_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_line" ADD CONSTRAINT "shipment_line_shipment_id_shipment_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_line" ADD CONSTRAINT "shipment_line_order_line_id_order_line_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_line"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_enquiry" ADD CONSTRAINT "sourcing_enquiry_edition_id_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."edition"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_allocation" ADD CONSTRAINT "payment_allocation_order_id_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_batch_id_import_batch_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."import_batch"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "edition_isbn13_uq" ON "edition" USING btree ("isbn13") WHERE "edition"."isbn13" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "edition_title_idx" ON "edition" USING btree ("title_id");--> statement-breakpoint
CREATE INDEX "edition_class_class_idx" ON "edition_class" USING btree ("class_id");--> statement-breakpoint
CREATE INDEX "edition_subject_subject_idx" ON "edition_subject" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "allocation_line_idx" ON "allocation" USING btree ("order_line_id");--> statement-breakpoint
CREATE INDEX "allocation_expiry_idx" ON "allocation" USING btree ("expires_at") WHERE "allocation"."state" = 'reserved';--> statement-breakpoint
CREATE INDEX "stock_movement_edition_idx" ON "stock_movement" USING btree ("edition_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "cart_open_anon_uq" ON "cart" USING btree ("anonymous_id") WHERE "cart"."status" = 'open' AND "cart"."anonymous_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "order_status_idx" ON "order" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "order_phone_idx" ON "order" USING btree ("contact_phone");--> statement-breakpoint
CREATE INDEX "order_line_order_idx" ON "order_line" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_history_order_idx" ON "order_status_history" USING btree ("order_id","at");--> statement-breakpoint
CREATE INDEX "phone_verification_lookup_idx" ON "phone_verification" USING btree ("anonymous_id","phone");--> statement-breakpoint
CREATE UNIQUE INDEX "shipment_order_seq_uq" ON "shipment" USING btree ("order_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_provider_ref_uq" ON "payment" USING btree ("provider","provider_reference") WHERE "payment"."provider_reference" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_reverses_uq" ON "payment" USING btree ("reverses_payment_id") WHERE "payment"."reverses_payment_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "payment_allocation_order_idx" ON "payment_allocation" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_provider_event_uq" ON "webhook_event" USING btree ("provider","event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "import_batch_dedupe_uq" ON "import_batch" USING btree ("target_type","target_id","file_sha256","mapping_hash") WHERE "import_batch"."status" <> 'discarded';--> statement-breakpoint
CREATE UNIQUE INDEX "import_row_batch_row_uq" ON "import_row" USING btree ("batch_id","row_number");--> statement-breakpoint
CREATE INDEX "import_row_batch_idx" ON "import_row" USING btree ("batch_id");