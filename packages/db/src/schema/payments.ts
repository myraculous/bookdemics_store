/** Payments (DATA_MODEL §9, ADR-009). Payments are immutable; reversals are new rows. */
import { sql } from "drizzle-orm";
import { bigint, check, index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { order } from "./orders";

export const payment = pgTable(
  "payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    method: text("method", { enum: ["online", "transfer", "cash", "pos", "cheque", "test", "reversal"] }).notNull(),
    provider: text("provider"),
    amountKobo: bigint("amount_kobo", { mode: "bigint" }).notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
    reference: text("reference"),
    providerReference: text("provider_reference"),
    reversesPaymentId: uuid("reverses_payment_id"),
    evidenceAttachmentId: uuid("evidence_attachment_id"),
    receiptAttachmentId: uuid("receipt_attachment_id"),
    note: text("note"),
    recordedBy: text("recorded_by"),
    idempotencyKey: text("idempotency_key").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payment_provider_ref_uq").on(t.provider, t.providerReference).where(sql`${t.providerReference} IS NOT NULL`),
    uniqueIndex("payment_reverses_uq").on(t.reversesPaymentId).where(sql`${t.reversesPaymentId} IS NOT NULL`),
    check("payment_amount_sign", sql`(${t.method} = 'reversal' AND ${t.amountKobo} < 0) OR (${t.method} <> 'reversal' AND ${t.amountKobo} > 0)`),
  ],
);

export const paymentAllocation = pgTable(
  "payment_allocation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id").notNull().references(() => payment.id),
    orderId: uuid("order_id").references(() => order.id),
    externalInvoiceId: uuid("external_invoice_id"),
    amountKobo: bigint("amount_kobo", { mode: "bigint" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_allocation_order_idx").on(t.orderId)],
);

export const webhookEvent = pgTable(
  "webhook_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    result: text("result"),
  },
  (t) => [uniqueIndex("webhook_provider_event_uq").on(t.provider, t.eventId)],
);
