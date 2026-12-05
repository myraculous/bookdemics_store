-- D-019: pay-on-delivery codes go by email instead of SMS. Keep existing rows; rename to a channel-neutral name.
ALTER TABLE "phone_verification" RENAME TO "contact_verification";--> statement-breakpoint
ALTER TABLE "contact_verification" RENAME COLUMN "phone" TO "contact";--> statement-breakpoint
ALTER INDEX "phone_verification_lookup_idx" RENAME TO "contact_verification_lookup_idx";--> statement-breakpoint
ALTER TABLE "contact_verification" RENAME CONSTRAINT "phone_verification_pkey" TO "contact_verification_pkey";
