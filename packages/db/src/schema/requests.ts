/** Requests and intake (DATA_MODEL §5). Every table here is organisation-owned except internal_note (staff-only). */
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { edition } from "./catalogue";
import { organisation } from "./schools";

export const REQUEST_STATUSES = [
  "draft",
  "submitted",
  "in_review",
  "needs_clarification",
  "awaiting_school_confirmation",
  "confirmed",
  "partially_quoted",
  "quoted",
  "closed",
  "cancelled",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const INTAKE_SOURCES = ["portal", "whatsapp", "phone", "email", "walk_in", "recommendation", "duplicate"] as const;
export type IntakeSource = (typeof INTAKE_SOURCES)[number];
export const MATCH_STATUSES = ["unmatched", "suggested", "ambiguous", "matched", "needs_review", "unavailable"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];
export const LINE_STATUSES = ["open", "confirmed", "awaiting_sourcing", "alternative_proposed", "excluded", "cancelled"] as const;

export const request = pgTable(
  "request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ref: text("ref").notNull().unique(),
    organisationId: uuid("organisation_id").notNull().references(() => organisation.id),
    title: text("title").notNull(),
    termId: uuid("term_id"),
    status: text("status", { enum: REQUEST_STATUSES }).notNull().default("draft"),
    createdByType: text("created_by_type", { enum: ["school", "staff"] }).notNull(),
    createdByUserId: text("created_by_user_id"),
    intakeSource: text("intake_source", { enum: INTAKE_SOURCES }).notNull(),
    sourceRequestId: uuid("source_request_id"),
    sourceText: text("source_text"),
    deliveryDeadline: date("delivery_deadline"),
    revision: integer("revision").notNull().default(1),
    assignedStaffId: text("assigned_staff_id"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    welcomeSeenAt: timestamp("welcome_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("request_org_idx").on(t.organisationId, t.updatedAt), index("request_status_idx").on(t.status, t.updatedAt)],
);

export const requestSection = pgTable(
  "request_section",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull().references(() => request.id, { onDelete: "cascade" }),
    organisationId: uuid("organisation_id").notNull(),
    name: text("name").notNull(),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("request_section_name_uq").on(t.requestId, t.name)],
);

export const requestLine = pgTable(
  "request_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull().references(() => request.id, { onDelete: "cascade" }),
    organisationId: uuid("organisation_id").notNull(),
    sectionId: uuid("section_id").references(() => requestSection.id),
    sort: integer("sort").notNull().default(0),
    // Original content — immutable after insert (INV-RULE-12, trigger in 0004).
    origText: text("orig_text").notNull(),
    origTitle: text("orig_title"),
    origAuthor: text("orig_author"),
    origPublisher: text("orig_publisher"),
    origEdition: text("orig_edition"),
    origIsbn: text("orig_isbn"),
    origQty: integer("orig_qty"),
    origClass: text("orig_class"),
    origNotes: text("orig_notes"),
    sourceAttachmentId: uuid("source_attachment_id"),
    importRowId: uuid("import_row_id").unique(),
    // Current values
    editionId: uuid("edition_id").references(() => edition.id),
    qtyRequested: integer("qty_requested").notNull(),
    matchStatus: text("match_status", { enum: MATCH_STATUSES }).notNull().default("unmatched"),
    matchCandidates: uuid("match_candidates").array().notNull().default(sql`'{}'::uuid[]`),
    lineStatus: text("line_status", { enum: LINE_STATUSES }).notNull().default("open"),
    acceptAlternatives: boolean("accept_alternatives").notNull().default(true),
    qtyAccepted: integer("qty_accepted").notNull().default(0),
    repeatGroupKey: text("repeat_group_key"),
    /** Open problems a person must look at: qty_missing, possible_repeat. */
    flags: text("flags").array().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("request_line_request_idx").on(t.requestId, t.sort),
    check("request_line_qty_positive", sql`${t.qtyRequested} > 0 AND ${t.qtyRequested} <= 100000`),
    check("request_line_qty_accepted", sql`0 <= ${t.qtyAccepted} AND ${t.qtyAccepted} <= ${t.qtyRequested}`),
  ],
);

export const requestLineChange = pgTable(
  "request_line_change",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestLineId: uuid("request_line_id").notNull().references(() => requestLine.id, { onDelete: "cascade" }),
    organisationId: uuid("organisation_id").notNull(),
    field: text("field").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    reason: text("reason"),
    source: text("source", { enum: ["school", "staff", "voice_note", "document"] }).notNull(),
    attachmentId: uuid("attachment_id"),
    audioOffsetS: integer("audio_offset_s"),
    actorId: text("actor_id"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("request_line_change_line_idx").on(t.requestLineId, t.at)],
);

/** Timeline entries visible to the school (messages and system events). */
export const requestEvent = pgTable(
  "request_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull().references(() => request.id, { onDelete: "cascade" }),
    organisationId: uuid("organisation_id").notNull(),
    kind: text("kind", { enum: ["status", "message", "attachment", "correction", "invite"] }).notNull(),
    body: text("body"),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    actorId: text("actor_id"),
    actorType: text("actor_type", { enum: ["school", "staff", "system"] }).notNull(),
    attachmentId: uuid("attachment_id"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("request_event_request_idx").on(t.requestId, t.at)],
);

/** Staff-only. Kept in its own table so no school query can ever select it. */
export const internalNote = pgTable(
  "internal_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").notNull().references(() => request.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    authorId: text("author_id").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("internal_note_request_idx").on(t.requestId, t.at)],
);

export const FALLBACK_STEPS = ["sign_in", "review_list", "upload", "quote", "payment", "other"] as const;

export const whatsappFallback = pgTable("whatsapp_fallback", {
  id: uuid("id").primaryKey().defaultRandom(),
  organisationId: uuid("organisation_id").notNull(),
  requestId: uuid("request_id"),
  step: text("step", { enum: FALLBACK_STEPS }).notNull(),
  reasonCode: text("reason_code").notNull(),
  note: text("note"),
  staffId: text("staff_id").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});
