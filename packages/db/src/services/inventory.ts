/**
 * Inventory service (ADR-007). The only code allowed to change stock_level.
 * Every change writes a stock_movement row in the same transaction.
 * Lock order: stock_level rows sorted by edition_id (avoids deadlocks).
 */
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import type { Tx } from "../client";
import { allocation, location, stockLevel, stockMovement } from "../schema";
import { DomainError, OutOfStockError } from "./errors";

export const DEFAULT_LOCATION_SLUG = "abuja-main";

export async function defaultLocationId(tx: Tx): Promise<string> {
  const [row] = await tx.select({ id: location.id }).from(location).where(eq(location.slug, DEFAULT_LOCATION_SLUG));
  if (!row) throw new DomainError("no_location", "Default stock location is missing (run the seed)");
  return row.id;
}

async function lockLevels(tx: Tx, locationId: string, editionIds: string[]) {
  const ids = [...new Set(editionIds)].sort();
  if (ids.length === 0) return new Map<string, { onHand: number; reserved: number }>();
  // Make sure rows exist so we can lock them (new editions start at zero).
  await tx
    .insert(stockLevel)
    .values(ids.map((editionId) => ({ editionId, locationId })))
    .onConflictDoNothing();
  const rows = await tx
    .select()
    .from(stockLevel)
    .where(and(eq(stockLevel.locationId, locationId), inArray(stockLevel.editionId, ids)))
    .orderBy(asc(stockLevel.editionId))
    .for("update");
  return new Map(rows.map((r) => [r.editionId, { onHand: r.onHand, reserved: r.reserved }]));
}

export interface ReserveLine {
  orderLineId: string;
  editionId: string;
  qty: number;
}

/**
 * Reserve stock for order lines. All-or-nothing: if any line is short, nothing is reserved
 * and OutOfStockError lists every shortage (AC-02).
 * `expiresAt` set → checkout hold (state reserved); null → firm allocation (state allocated).
 */
export async function reserve(
  tx: Tx,
  lines: ReserveLine[],
  opts: { expiresAt: Date | null; actorId?: string | null; refType: string; refId: string },
): Promise<void> {
  const locationId = await defaultLocationId(tx);
  const levels = await lockLevels(
    tx,
    locationId,
    lines.map((l) => l.editionId),
  );
  const need = new Map<string, number>();
  for (const l of lines) need.set(l.editionId, (need.get(l.editionId) ?? 0) + l.qty);
  const shortages = [...need].flatMap(([editionId, requested]) => {
    const lv = levels.get(editionId)!;
    const available = lv.onHand - lv.reserved;
    return available >= requested ? [] : [{ editionId, requested, available: Math.max(0, available) }];
  });
  if (shortages.length) throw new OutOfStockError(shortages);

  for (const [editionId, qty] of need) {
    await tx
      .update(stockLevel)
      .set({ reserved: sql`${stockLevel.reserved} + ${qty}`, updatedAt: new Date() })
      .where(and(eq(stockLevel.editionId, editionId), eq(stockLevel.locationId, locationId)));
    await tx.insert(stockMovement).values({
      editionId,
      locationId,
      type: "reservation",
      reservedDelta: qty,
      actorId: opts.actorId ?? null,
      refType: opts.refType,
      refId: opts.refId,
    });
  }
  await tx.insert(allocation).values(
    lines.map((l) => ({
      orderLineId: l.orderLineId,
      editionId: l.editionId,
      locationId,
      qty: l.qty,
      state: opts.expiresAt ? ("reserved" as const) : ("allocated" as const),
      expiresAt: opts.expiresAt,
    })),
  );
}

/** Turn checkout holds into firm allocations once payment is verified. */
export async function confirmHolds(tx: Tx, orderLineIds: string[], refId: string): Promise<number> {
  if (orderLineIds.length === 0) return 0;
  const rows = await tx
    .update(allocation)
    .set({ state: "allocated", expiresAt: null })
    .where(and(inArray(allocation.orderLineId, orderLineIds), eq(allocation.state, "reserved")))
    .returning();
  for (const r of rows) {
    await tx.insert(stockMovement).values({
      editionId: r.editionId,
      locationId: r.locationId,
      type: "allocation_confirm",
      refType: "order",
      refId,
    });
  }
  return rows.length;
}

/** Release every undispatched quantity on these order lines (cancel, expiry). */
export async function releaseLines(
  tx: Tx,
  orderLineIds: string[],
  opts: { actorId?: string | null; reason: string; refId: string },
): Promise<number> {
  if (orderLineIds.length === 0) return 0;
  const active = await tx
    .select()
    .from(allocation)
    .where(and(inArray(allocation.orderLineId, orderLineIds), inArray(allocation.state, ["reserved", "allocated"])))
    .for("update");
  if (active.length === 0) return 0;
  const locationId = active[0]!.locationId;
  await lockLevels(
    tx,
    locationId,
    active.map((a) => a.editionId),
  );
  let released = 0;
  for (const a of active) {
    const qty = a.qty - a.qtyDispatched;
    await tx
      .update(allocation)
      .set({ state: a.qtyDispatched > 0 ? "dispatched" : "released", qty: a.qtyDispatched > 0 ? a.qtyDispatched : a.qty })
      .where(eq(allocation.id, a.id));
    if (qty <= 0) continue;
    await tx
      .update(stockLevel)
      .set({ reserved: sql`${stockLevel.reserved} - ${qty}`, updatedAt: new Date() })
      .where(and(eq(stockLevel.editionId, a.editionId), eq(stockLevel.locationId, a.locationId)));
    await tx.insert(stockMovement).values({
      editionId: a.editionId,
      locationId: a.locationId,
      type: "reservation_release",
      reservedDelta: -qty,
      reasonCode: opts.reason,
      actorId: opts.actorId ?? null,
      refType: "order",
      refId: opts.refId,
    });
    released += qty;
  }
  return released;
}

/** Dispatch quantities from firm allocations: on_hand and reserved both fall. */
export async function dispatch(
  tx: Tx,
  lines: Array<{ orderLineId: string; qty: number }>,
  opts: { actorId: string | null; refId: string },
): Promise<void> {
  for (const line of lines) {
    let remaining = line.qty;
    const allocs = await tx
      .select()
      .from(allocation)
      .where(and(eq(allocation.orderLineId, line.orderLineId), eq(allocation.state, "allocated")))
      .orderBy(asc(allocation.createdAt))
      .for("update");
    for (const a of allocs) {
      if (remaining === 0) break;
      const take = Math.min(remaining, a.qty - a.qtyDispatched);
      if (take <= 0) continue;
      await lockLevels(tx, a.locationId, [a.editionId]);
      const done = a.qtyDispatched + take;
      await tx
        .update(allocation)
        .set({ qtyDispatched: done, state: done === a.qty ? "dispatched" : "allocated" })
        .where(eq(allocation.id, a.id));
      await tx
        .update(stockLevel)
        .set({ onHand: sql`${stockLevel.onHand} - ${take}`, reserved: sql`${stockLevel.reserved} - ${take}`, updatedAt: new Date() })
        .where(and(eq(stockLevel.editionId, a.editionId), eq(stockLevel.locationId, a.locationId)));
      await tx.insert(stockMovement).values({
        editionId: a.editionId,
        locationId: a.locationId,
        type: "dispatch",
        onHandDelta: -take,
        reservedDelta: -take,
        actorId: opts.actorId,
        refType: "shipment",
        refId: opts.refId,
      });
      remaining -= take;
    }
    if (remaining > 0) throw new DomainError("not_allocated", "Cannot dispatch more than is allocated");
  }
}

/**
 * Manual adjustment, goods receipt or resaleable return. on_hand may never fall
 * below reserved (CHECK constraint) — staff must cancel allocations first (SC-STF-03).
 */
export async function adjustOnHand(
  tx: Tx,
  input: {
    editionId: string;
    delta: number;
    type: "adjustment" | "receipt" | "return" | "import";
    reasonCode: string;
    note?: string | null;
    actorId: string | null;
    refType?: string;
    refId?: string;
    idempotencyKey?: string;
  },
): Promise<{ onHand: number; reserved: number; applied: boolean }> {
  if (!Number.isInteger(input.delta) || input.delta === 0) throw new DomainError("invalid_qty", "Quantity change must be a non-zero whole number");
  const locationId = await defaultLocationId(tx);
  const levels = await lockLevels(tx, locationId, [input.editionId]);
  if (input.idempotencyKey) {
    const inserted = await tx
      .insert(stockMovement)
      .values({
        editionId: input.editionId,
        locationId,
        type: input.type,
        onHandDelta: input.delta,
        reasonCode: input.reasonCode,
        note: input.note ?? null,
        actorId: input.actorId,
        refType: input.refType,
        refId: input.refId,
        idempotencyKey: input.idempotencyKey,
      })
      .onConflictDoNothing({ target: stockMovement.idempotencyKey })
      .returning({ id: stockMovement.id });
    if (inserted.length === 0) return { ...levels.get(input.editionId)!, applied: false };
  } else {
    await tx.insert(stockMovement).values({
      editionId: input.editionId,
      locationId,
      type: input.type,
      onHandDelta: input.delta,
      reasonCode: input.reasonCode,
      note: input.note ?? null,
      actorId: input.actorId,
      refType: input.refType,
      refId: input.refId,
    });
  }
  const lv = levels.get(input.editionId)!;
  if (lv.onHand + input.delta < lv.reserved) {
    throw new DomainError(
      "below_reserved",
      `On-hand can't go below the ${lv.reserved} copies already reserved for orders`,
    );
  }
  const [row] = await tx
    .update(stockLevel)
    .set({ onHand: sql`${stockLevel.onHand} + ${input.delta}`, updatedAt: new Date() })
    .where(and(eq(stockLevel.editionId, input.editionId), eq(stockLevel.locationId, locationId)))
    .returning();
  return { onHand: row!.onHand, reserved: row!.reserved, applied: true };
}

/** Holds whose time ran out (ORD-003). */
export async function expiredHoldOrderLineIds(tx: Tx, now = new Date()): Promise<string[]> {
  const rows = await tx
    .select({ orderLineId: allocation.orderLineId })
    .from(allocation)
    .where(and(eq(allocation.state, "reserved"), lte(allocation.expiresAt, now)));
  return [...new Set(rows.map((r) => r.orderLineId))];
}
