/**
 * Inventory (DATA_MODEL §3, ADR-007). Stock changes only through services/inventory.ts.
 * INV-RULE-01: 0 ≤ reserved ≤ on_hand, enforced by CHECK constraints.
 */
import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { edition } from "./catalogue";

export const location = pgTable("location", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
});

export const stockLevel = pgTable(
  "stock_level",
  {
    editionId: uuid("edition_id").notNull().references(() => edition.id),
    locationId: uuid("location_id").notNull().references(() => location.id),
    onHand: integer("on_hand").notNull().default(0),
    reserved: integer("reserved").notNull().default(0),
    inboundSourced: integer("inbound_sourced").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.editionId, t.locationId] }),
    check("stock_reserved_nonneg", sql`${t.reserved} >= 0`),
    check("stock_no_oversell", sql`${t.onHand} >= ${t.reserved}`),
    check("stock_inbound_nonneg", sql`${t.inboundSourced} >= 0`),
  ],
);

export const MOVEMENT_TYPES = [
  "receipt",
  "adjustment",
  "reservation",
  "reservation_release",
  "allocation_confirm",
  "dispatch",
  "return",
  "import",
] as const;

export const stockMovement = pgTable(
  "stock_movement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionId: uuid("edition_id").notNull().references(() => edition.id),
    locationId: uuid("location_id").notNull().references(() => location.id),
    type: text("type", { enum: MOVEMENT_TYPES }).notNull(),
    onHandDelta: integer("on_hand_delta").notNull().default(0),
    reservedDelta: integer("reserved_delta").notNull().default(0),
    reasonCode: text("reason_code"),
    note: text("note"),
    actorId: text("actor_id"),
    refType: text("ref_type"),
    refId: text("ref_id"),
    idempotencyKey: text("idempotency_key").unique(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("stock_movement_edition_idx").on(t.editionId, t.at)],
);

export const ALLOCATION_STATES = ["reserved", "allocated", "dispatched", "released"] as const;

export const allocation = pgTable(
  "allocation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderLineId: uuid("order_line_id").notNull(),
    editionId: uuid("edition_id").notNull().references(() => edition.id),
    locationId: uuid("location_id").notNull().references(() => location.id),
    qty: integer("qty").notNull(),
    qtyDispatched: integer("qty_dispatched").notNull().default(0),
    state: text("state", { enum: ALLOCATION_STATES }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("allocation_line_idx").on(t.orderLineId),
    index("allocation_expiry_idx").on(t.expiresAt).where(sql`${t.state} = 'reserved'`),
    check("allocation_qty_positive", sql`${t.qty} > 0`),
    check("allocation_dispatch_le_qty", sql`${t.qtyDispatched} >= 0 AND ${t.qtyDispatched} <= ${t.qty}`),
  ],
);
