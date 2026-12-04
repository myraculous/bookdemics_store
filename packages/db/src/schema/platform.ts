/**
 * Platform tables shared by every slice: settings, audit, idempotency, outbox,
 * analytics, attribution touches and private attachments (DATA_MODEL §5, §11).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_entity_idx").on(t.entityType, t.entityId)],
);

export const idempotencyKey = pgTable(
  "idempotency_key",
  {
    scope: text("scope").notNull(),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    status: text("status", { enum: ["in_progress", "completed"] }).notNull().default("in_progress"),
    response: jsonb("response"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.scope, t.key] })],
);

export const outboxEvent = pgTable(
  "outbox_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    topic: text("topic").notNull(),
    payload: jsonb("payload").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
  },
  (t) => [
    uniqueIndex("outbox_dedupe_uq").on(t.topic, t.dedupeKey),
    index("outbox_unpublished_idx").on(t.createdAt).where(sql`${t.publishedAt} IS NULL`),
  ],
);

export const analyticsEvent = pgTable(
  "analytics_event",
  {
    eventId: text("event_id").primaryKey(),
    name: text("name").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    anonymousId: text("anonymous_id"),
    userId: text("user_id"),
    organisationId: uuid("organisation_id"),
    channel: text("channel", { enum: ["public", "portal", "staff"] }).notNull(),
    device: text("device", { enum: ["mobile", "desktop"] }),
    props: jsonb("props").notNull(),
    firstTouch: jsonb("first_touch"),
    lastTouch: jsonb("last_touch"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("analytics_name_time_idx").on(t.name, t.occurredAt), index("analytics_org_idx").on(t.organisationId)],
);

export const touch = pgTable(
  "touch",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    anonymousId: text("anonymous_id").notNull(),
    sessionId: text("session_id").notNull(),
    userId: text("user_id"),
    source: text("source"),
    medium: text("medium"),
    campaign: text("campaign"),
    referralCode: text("referral_code"),
    inviteId: uuid("invite_id"),
    landingPath: text("landing_path").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("touch_session_uq").on(t.sessionId), index("touch_anon_idx").on(t.anonymousId, t.at)],
);

export const ATTACHMENT_KINDS = ["document", "spreadsheet", "audio", "image", "pdf", "invoice_pdf", "receipt", "cover"] as const;

export const attachment = pgTable(
  "attachment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organisationId: uuid("organisation_id"),
    ownerType: text("owner_type"),
    ownerId: text("owner_id"),
    storageKey: text("storage_key").notNull().unique(),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    bytes: bigint("bytes", { mode: "number" }).notNull(),
    sha256: text("sha256"),
    status: text("status", { enum: ["pending_upload", "pending_scan", "clean", "infected", "rejected"] })
      .notNull()
      .default("pending_upload"),
    kind: text("kind", { enum: ATTACHMENT_KINDS }).notNull(),
    transcriptDraft: text("transcript_draft"),
    transcriptConfirmed: text("transcript_confirmed"),
    uploadedBy: text("uploaded_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finalisedAt: timestamp("finalised_at", { withTimezone: true }),
  },
  (t) => [
    index("attachment_owner_idx").on(t.ownerType, t.ownerId),
    index("attachment_org_idx").on(t.organisationId),
    check("attachment_bytes_positive", sql`${t.bytes} > 0`),
  ],
);
