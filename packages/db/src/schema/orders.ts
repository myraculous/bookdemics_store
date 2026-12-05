/** Orders, carts, delivery, shipments, enquiries (DATA_MODEL §9–10). */
import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { edition } from "./catalogue";

export const deliveryZone = pgTable(
  "delivery_zone",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    kind: text("kind", { enum: ["delivery", "pickup", "quote"] }).notNull().default("delivery"),
    feeKobo: bigint("fee_kobo", { mode: "bigint" }).notNull().default(sql`0`),
    eta: text("eta").notNull(),
    podEligible: boolean("pod_eligible").notNull().default(false),
    active: boolean("active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [check("zone_fee_nonneg", sql`${t.feeKobo} >= 0`)],
);

export const cart = pgTable(
  "cart",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    anonymousId: text("anonymous_id"),
    userId: text("user_id"),
    status: text("status", { enum: ["open", "ordered", "merged"] }).notNull().default("open"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cart_open_anon_uq").on(t.anonymousId).where(sql`${t.status} = 'open' AND ${t.anonymousId} IS NOT NULL`),
  ],
);

export const cartLine = pgTable(
  "cart_line",
  {
    cartId: uuid("cart_id").notNull().references(() => cart.id, { onDelete: "cascade" }),
    editionId: uuid("edition_id").notNull().references(() => edition.id),
    qty: integer("qty").notNull(),
    addedPriceKobo: bigint("added_price_kobo", { mode: "bigint" }).notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cartId, t.editionId] }), check("cart_qty_range", sql`${t.qty} > 0 AND ${t.qty} <= 500`)],
);

export const ORDER_STATUSES = [
  "pending_payment",
  "confirmed",
  "preparing",
  "partially_dispatched",
  "dispatched",
  "delivered",
  "cancelled",
  "expired",
  "payment_review",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const PAYMENT_STATUSES = ["unpaid", "partially_paid", "paid", "overdue", "refunded"] as const;
export const PAYMENT_METHODS = ["paystack", "test", "manual_transfer", "pod", "credit"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const order = pgTable(
  "order",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ref: text("ref").notNull().unique(),
    type: text("type", { enum: ["public", "school"] }).notNull(),
    organisationId: uuid("organisation_id"),
    customerUserId: text("customer_user_id"),
    anonymousId: text("anonymous_id"),
    contactName: text("contact_name").notNull(),
    contactPhone: text("contact_phone").notNull(),
    contactEmail: text("contact_email"),
    status: text("status", { enum: ORDER_STATUSES }).notNull(),
    paymentStatus: text("payment_status", { enum: PAYMENT_STATUSES }).notNull().default("unpaid"),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }).notNull(),
    subtotalKobo: bigint("subtotal_kobo", { mode: "bigint" }).notNull(),
    discountKobo: bigint("discount_kobo", { mode: "bigint" }).notNull().default(sql`0`),
    taxKobo: bigint("tax_kobo", { mode: "bigint" }).notNull().default(sql`0`),
    deliveryFeeKobo: bigint("delivery_fee_kobo", { mode: "bigint" }).notNull().default(sql`0`),
    totalKobo: bigint("total_kobo", { mode: "bigint" }).notNull(),
    deliveryZoneId: uuid("delivery_zone_id").references(() => deliveryZone.id),
    deliveryAddress: jsonb("delivery_address"),
    attribution: jsonb("attribution"),
    paymentReference: text("payment_reference").unique(),
    idempotencyKey: text("idempotency_key").unique(),
    termId: uuid("term_id"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    reservationExpiresAt: timestamp("reservation_expires_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    cancelledReason: text("cancelled_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("order_status_idx").on(t.status, t.createdAt),
    index("order_phone_idx").on(t.contactPhone),
    check("order_total_consistent", sql`${t.totalKobo} = ${t.subtotalKobo} - ${t.discountKobo} + ${t.taxKobo} + ${t.deliveryFeeKobo}`),
    check("order_total_nonneg", sql`${t.totalKobo} >= 0`),
  ],
);

export const orderLine = pgTable(
  "order_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => order.id, { onDelete: "cascade" }),
    editionId: uuid("edition_id").notNull().references(() => edition.id),
    snapshot: jsonb("snapshot").notNull(),
    qty: integer("qty").notNull(),
    unitPriceKobo: bigint("unit_price_kobo", { mode: "bigint" }).notNull(),
    discountKobo: bigint("discount_kobo", { mode: "bigint" }).notNull().default(sql`0`),
    lineTotalKobo: bigint("line_total_kobo", { mode: "bigint" }).notNull(),
    qtyAllocated: integer("qty_allocated").notNull().default(0),
    qtyDispatched: integer("qty_dispatched").notNull().default(0),
    qtyDelivered: integer("qty_delivered").notNull().default(0),
    qtyReturned: integer("qty_returned").notNull().default(0),
    quoteLineId: uuid("quote_line_id").unique(),
  },
  (t) => [
    index("order_line_order_idx").on(t.orderId),
    check("order_line_qty_positive", sql`${t.qty} > 0`),
    // INV-RULE-13
    check(
      "order_line_qty_chain",
      sql`0 <= ${t.qtyReturned} AND ${t.qtyReturned} <= ${t.qtyDelivered} AND ${t.qtyDelivered} <= ${t.qtyDispatched} AND ${t.qtyDispatched} <= ${t.qtyAllocated} AND ${t.qtyAllocated} <= ${t.qty}`,
    ),
  ],
);

export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => order.id, { onDelete: "cascade" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    actorId: text("actor_id"),
    reason: text("reason"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_history_order_idx").on(t.orderId, t.at)],
);

export const shipment = pgTable(
  "shipment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull().references(() => order.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    status: text("status", { enum: ["packed", "dispatched", "delivered", "failed"] }).notNull().default("packed"),
    carrier: text("carrier"),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("shipment_order_seq_uq").on(t.orderId, t.seq)],
);

export const shipmentLine = pgTable(
  "shipment_line",
  {
    shipmentId: uuid("shipment_id").notNull().references(() => shipment.id, { onDelete: "cascade" }),
    orderLineId: uuid("order_line_id").notNull().references(() => orderLine.id),
    qty: integer("qty").notNull(),
  },
  (t) => [primaryKey({ columns: [t.shipmentId, t.orderLineId] }), check("shipment_line_qty_positive", sql`${t.qty} > 0`)],
);

export const sourcingEnquiry = pgTable("sourcing_enquiry", {
  id: uuid("id").primaryKey().defaultRandom(),
  editionId: uuid("edition_id").references(() => edition.id),
  requestedText: text("requested_text"),
  qty: integer("qty").notNull(),
  neededBy: text("needed_by"),
  contactName: text("contact_name").notNull(),
  contactPhone: text("contact_phone").notNull(),
  contactEmail: text("contact_email"),
  status: text("status", { enum: ["new", "in_progress", "quoted", "closed"] }).notNull().default("new"),
  anonymousId: text("anonymous_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Phone verification for pay on delivery (BR-POD). Codes stored hashed. */
/** One-time codes confirming a buyer's contact before pay on delivery. `contact` is a lower-cased email (D-019; was a phone number). */
export const contactVerification = pgTable(
  "contact_verification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    contact: text("contact").notNull(),
    anonymousId: text("anonymous_id").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("contact_verification_lookup_idx").on(t.anonymousId, t.contact)],
);

/** Per-day counters for human-readable references (ADR-013). */
export const dailyCounter = pgTable(
  "daily_counter",
  {
    scope: text("scope").notNull(),
    day: text("day").notNull(),
    value: integer("value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.scope, t.day] })],
);
