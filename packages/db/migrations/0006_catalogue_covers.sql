ALTER TABLE "curated_list" ADD COLUMN "sort" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "edition" ADD COLUMN "cover_image" text;--> statement-breakpoint
ALTER TABLE "edition" ADD COLUMN "source_ref" text;