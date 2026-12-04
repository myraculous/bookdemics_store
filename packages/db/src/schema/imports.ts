/** Import staging (ADR-005). SL-1 uses it for catalogue/stock; SL-2 adds request imports. */
import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const importBatch = pgTable(
  "import_batch",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    targetType: text("target_type", { enum: ["catalogue", "request"] }).notNull(),
    targetId: text("target_id").notNull(),
    attachmentId: uuid("attachment_id"),
    sheet: text("sheet"),
    headerRow: integer("header_row"),
    mapping: jsonb("mapping"),
    fileSha256: text("file_sha256").notNull(),
    mappingHash: text("mapping_hash").notNull(),
    filename: text("filename").notNull(),
    status: text("status", { enum: ["staged", "committed", "discarded", "failed"] }).notNull().default("staged"),
    rowsTotal: integer("rows_total").notNull().default(0),
    rowsValid: integer("rows_valid").notNull().default(0),
    rowsError: integer("rows_error").notNull().default(0),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    committedAt: timestamp("committed_at", { withTimezone: true }),
  },
  (t) => [
    // INV-RULE-05: the same file + mapping can't be imported twice into one target.
    uniqueIndex("import_batch_dedupe_uq")
      .on(t.targetType, t.targetId, t.fileSha256, t.mappingHash)
      .where(sql`${t.status} <> 'discarded'`),
  ],
);

export const importRow = pgTable(
  "import_row",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id").notNull().references(() => importBatch.id, { onDelete: "cascade" }),
    rowNumber: integer("row_number").notNull(),
    raw: jsonb("raw").notNull(),
    parsed: jsonb("parsed"),
    errors: text("errors").array().notNull().default(sql`'{}'::text[]`),
    warnings: text("warnings").array().notNull().default(sql`'{}'::text[]`),
    result: text("result"),
    /** Request imports: keep | skip (resolution of flags by the buyer). */
    resolution: text("resolution", { enum: ["keep", "skip"] }).notNull().default("keep"),
    committedLineId: uuid("committed_line_id"),
  },
  (t) => [uniqueIndex("import_row_batch_row_uq").on(t.batchId, t.rowNumber), index("import_row_batch_idx").on(t.batchId)],
);
