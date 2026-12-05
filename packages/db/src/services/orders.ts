/**
 * Order lifecycle (ORD-004…009): checkout placement, payment confirmation, expiry,
 * fulfilment, cancellation and returns. Each public function runs in one transaction.
 */
import {
  computeTotals,
  diffCart,
  formatNaira,
  podEligibility,
  POD_REASON_TEXT,
  type PodIneligibleReason,
  type PriceChange,
} from "@bookdemics/core";
import { and, asc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { Db, Tx } from "../client";
import { withIdempotency } from "../idempotency";
import { emitServerEvent, writeAudit } from "../outbox";
import {
  deliveryZone,
  order,
  orderLine,
  orderStatusHistory,
  payment,
  paymentAllocation,
  contactVerification,
  shipment,
  shipmentLine,
  type OrderStatus,
  type PaymentMethod,
} from "../schema";
import { markCartOrdered } from "./cart";
import { editionsByIds } from "./catalogue";
import { DomainError, InvalidTransitionError, OutOfStockError } from "./errors";
import * as inventory from "./inventory";
import { newOrderRef } from "./refs";
import { getSetting } from "./settings";

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ["confirmed", "expired", "cancelled", "payment_review"],
  payment_review: ["confirmed", "cancelled"],
  confirmed: ["preparing", "partially_dispatched", "dispatched", "cancelled"],
  preparing: ["partially_dispatched", "dispatched", "cancelled"],
  partially_dispatched: ["partially_dispatched", "dispatched", "cancelled"],
  dispatched: ["delivered"],
  delivered: [],
  cancelled: [],
  expired: ["confirmed", "payment_review"],
};

async function moveStatus(tx: Tx, o: { id: string; status: OrderStatus }, to: OrderStatus, actorId: string | null, reason?: string) {
  if (o.status === to && to !== "partially_dispatched") return;
  if (!TRANSITIONS[o.status].includes(to)) throw new InvalidTransitionError("Order", o.status, to);
  await tx
    .update(order)
    .set({
      status: to,
      updatedAt: new Date(),
      ...(to === "confirmed" ? { confirmedAt: new Date(), reservationExpiresAt: null } : {}),
      ...(to === "delivered" ? { deliveredAt: new Date() } : {}),
      ...(to === "cancelled" ? { cancelledReason: reason ?? null } : {}),
    })
    .where(eq(order.id, o.id));
  await tx.insert(orderStatusHistory).values({ orderId: o.id, fromStatus: o.status, toStatus: to, actorId, reason });
  o.status = to;
}

async function lockOrder(tx: Tx, where: ReturnType<typeof eq>) {
  const [o] = await tx.select().from(order).where(where).for("update");
  if (!o) throw new DomainError("not_found", "Order not found");
  return o;
}

async function emitOrderConfirmed(tx: Tx, o: typeof order.$inferSelect) {
  const priorOrders = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(order)
    .where(and(eq(order.contactPhone, o.contactPhone), inArray(order.status, ["confirmed", "preparing", "partially_dispatched", "dispatched", "delivered"]), sql`${order.id} <> ${o.id}`));
  await emitServerEvent(tx, {
    name: "order_confirmed",
    eventId: `order_confirmed:${o.id}`,
    anonymousId: o.anonymousId,
    userId: o.customerUserId,
    organisationId: o.organisationId,
    channel: o.type === "school" ? "portal" : "public",
    props: {
      order_id: o.id,
      order_type: o.type,
      value_kobo: o.totalKobo,
      discount_kobo: o.discountKobo,
      payment_method: o.paymentMethod,
      is_repeat: (priorOrders[0]?.n ?? 0) > 0,
      term_id: o.termId,
    },
    attribution: (o.attribution as { first_touch?: object; last_touch?: object } | null) ?? undefined,
  });
}

// ───────────────────────────── Checkout ─────────────────────────────

export interface CheckoutInput {
  idempotencyKey: string;
  anonymousId: string;
  userId: string | null;
  cartId: string | null;
  lines: Array<{ editionId: string; qty: number; unitPriceKobo: bigint }>;
  contact: { name: string; phone: string; email?: string | null };
  zoneId: string;
  address: { line1?: string; area?: string; city?: string; landmark?: string } | null;
  paymentMethod: PaymentMethod;
  expectedTotalKobo: bigint;
  attribution?: { first_touch?: object; last_touch?: object };
  paystackConfigured: boolean;
  allowTestPayments: boolean;
}

export type CheckoutResult =
  | { status: "placed"; orderId: string; orderRef: string; paymentMethod: PaymentMethod; totalKobo: string }
  | { status: "changed"; changes: PriceChange[] }
  | { status: "rejected"; reason: string };

export async function paymentOptions(
  db: Db | Tx,
  facts: {
    zoneId: string | null;
    totalKobo: bigint;
    allLinesInStock: boolean;
    phone: string | null;
    /** Email the buyer confirmed with a code (pay on delivery). */
    email: string | null;
    anonymousId: string;
    paystackConfigured: boolean;
    allowTestPayments: boolean;
  },
) {
  const [podEnabled, capStr, testEnabled, manualEnabled] = await Promise.all([
    getSetting(db, "pod.enabled"),
    getSetting(db, "pod.capKobo"),
    getSetting(db, "payments.testEnabled"),
    getSetting(db, "payments.manualTransferEnabled"),
  ]);
  const capKobo = BigInt(capStr);
  const zone = facts.zoneId ? (await db.select().from(deliveryZone).where(eq(deliveryZone.id, facts.zoneId)))[0] : undefined;
  const contactVerified = facts.email ? await isContactVerified(db, facts.anonymousId, facts.email) : false;
  const recentFailedPod = facts.phone
    ? (
        await db
          .select({ n: sql<number>`count(*)::int` })
          .from(order)
          .where(
            and(
              eq(order.contactPhone, facts.phone),
              eq(order.paymentMethod, "pod"),
              eq(order.status, "cancelled"),
              sql`${order.cancelledReason} = 'failed_delivery'`,
              gt(order.createdAt, new Date(Date.now() - 90 * 86_400_000)),
            ),
          )
      )[0]!.n > 0
    : false;
  const pod = podEligibility({
    methodEnabled: podEnabled,
    zonePodEligible: zone?.podEligible ?? false,
    totalKobo: facts.totalKobo,
    capKobo,
    allLinesInStock: facts.allLinesInStock,
    contactVerified,
    recentFailedPod,
  });
  const methods: Array<{ id: PaymentMethod; label: string; available: boolean; note?: string; reason?: PodIneligibleReason }> = [];
  if (facts.paystackConfigured) methods.push({ id: "paystack", label: "Pay now with card, bank transfer or USSD (Paystack)", available: true });
  if (facts.allowTestPayments && testEnabled)
    methods.push({ id: "test", label: "Test payment (not a real payment)", available: true, note: "Only for testing. No money moves." });
  if (manualEnabled) methods.push({ id: "manual_transfer", label: "Bank transfer", available: true, note: "We hold your books for 24 hours while we confirm your transfer." });
  methods.push({
    id: "pod",
    label: "Pay on delivery",
    available: pod.eligible,
    reason: pod.eligible ? undefined : pod.reason,
    note: pod.eligible ? "Pay the rider by transfer, POS or cash." : POD_REASON_TEXT[pod.reason](formatNaira(capKobo)),
  });
  return { methods, contactVerified, zone };
}

export async function placeOrder(db: Db, input: CheckoutInput): Promise<CheckoutResult> {
  const { result } = await withIdempotency(db, "checkout.submit", input.idempotencyKey, { ...input, paystackConfigured: undefined, allowTestPayments: undefined }, async (tx) => {
    if (input.lines.length === 0) return { status: "rejected", reason: "Your cart is empty." } as CheckoutResult;
    const cards = await editionsByIds(
      tx,
      input.lines.map((l) => l.editionId),
    );
    const current = new Map(cards.map((c) => [c.editionId, { unitPriceKobo: c.priceKobo, available: c.available, active: c.status === "active" }]));
    const changes = diffCart(input.lines, current);
    if (changes.length) return { status: "changed", changes } as CheckoutResult;

    const [zone] = await tx.select().from(deliveryZone).where(and(eq(deliveryZone.id, input.zoneId), eq(deliveryZone.active, true)));
    if (!zone) return { status: "rejected", reason: "Choose a delivery option." } as CheckoutResult;
    if (zone.kind === "quote") return { status: "rejected", reason: "We'll quote delivery to other states. Contact us on WhatsApp to arrange it." } as CheckoutResult;
    if (zone.kind === "delivery" && !input.address?.line1) return { status: "rejected", reason: "Enter a delivery address." } as CheckoutResult;

    const totals = computeTotals(input.lines, zone.feeKobo);
    if (totals.totalKobo !== input.expectedTotalKobo) {
      return { status: "rejected", reason: "Your total changed. Please review your order again." } as CheckoutResult;
    }
    const opts = await paymentOptions(tx, {
      zoneId: zone.id,
      totalKobo: totals.totalKobo,
      allLinesInStock: true,
      phone: input.contact.phone,
      email: input.contact.email ?? null,
      anonymousId: input.anonymousId,
      paystackConfigured: input.paystackConfigured,
      allowTestPayments: input.allowTestPayments,
    });
    const method = opts.methods.find((m) => m.id === input.paymentMethod);
    if (!method?.available) return { status: "rejected", reason: method?.note ?? "That payment method isn't available for this order." } as CheckoutResult;

    const now = new Date();
    const holdMinutes =
      input.paymentMethod === "pod"
        ? 0
        : input.paymentMethod === "manual_transfer"
          ? (await getSetting(tx, "checkout.manualTransferHoldHours")) * 60
          : await getSetting(tx, "checkout.reservationMinutes");
    const expiresAt = holdMinutes ? new Date(now.getTime() + holdMinutes * 60_000) : null;
    const ref = await newOrderRef(tx, now);
    const [o] = await tx
      .insert(order)
      .values({
        ref,
        type: "public",
        customerUserId: input.userId,
        anonymousId: input.anonymousId,
        contactName: input.contact.name,
        contactPhone: input.contact.phone,
        contactEmail: input.contact.email ?? null,
        status: "pending_payment",
        paymentMethod: input.paymentMethod,
        ...totals,
        deliveryZoneId: zone.id,
        deliveryAddress: zone.kind === "pickup" ? { pickup: zone.name } : input.address,
        attribution: input.attribution ?? null,
        paymentReference: input.paymentMethod === "pod" ? null : `${ref}-${crypto.randomUUID().slice(0, 8)}`,
        idempotencyKey: input.idempotencyKey,
        reservationExpiresAt: expiresAt,
      })
      .returning();
    await tx.insert(orderStatusHistory).values({ orderId: o!.id, fromStatus: null, toStatus: "pending_payment", actorId: input.userId });
    const lineRows = await tx
      .insert(orderLine)
      .values(
        input.lines.map((l) => {
          const c = cards.find((x) => x.editionId === l.editionId)!;
          return {
            orderId: o!.id,
            editionId: l.editionId,
            snapshot: { title: c.titleName, edition: c.editionLabel, format: c.format, isbn13: c.isbn13, publisher: c.publisherName, sku: c.sku, year: c.publicationYear },
            qty: l.qty,
            unitPriceKobo: c.priceKobo,
            lineTotalKobo: c.priceKobo * BigInt(l.qty),
            qtyAllocated: l.qty,
          };
        }),
      )
      .returning({ id: orderLine.id, editionId: orderLine.editionId, qty: orderLine.qty });
    await inventory.reserve(
      tx,
      lineRows.map((l) => ({ orderLineId: l.id, editionId: l.editionId, qty: l.qty })),
      { expiresAt, actorId: input.userId, refType: "order", refId: o!.id },
    );
    if (input.paymentMethod === "pod") {
      await moveStatus(tx, o!, "confirmed", input.userId);
      await emitOrderConfirmed(tx, { ...o!, status: "confirmed" });
    }
    if (input.cartId) await markCartOrdered(tx, input.cartId);
    return { status: "placed", orderId: o!.id, orderRef: ref, paymentMethod: input.paymentMethod, totalKobo: totals.totalKobo.toString() } as CheckoutResult;
  });
  return result;
}

// ───────────────────────────── Contact verification (BR-POD, D-019) ─────────────────────────────
// Pay on delivery needs a confirmed contact. Codes go by email (cheaper than SMS); `contact` is the lower-cased address.

import { createHash, randomInt } from "node:crypto";
const hashCode = (contact: string, code: string) => createHash("sha256").update(`${contact}:${code}`).digest("hex");
const contactKey = (contact: string) => contact.trim().toLowerCase();

export async function startContactVerification(db: Db, anonymousId: string, contactInput: string, fixedCode?: string) {
  const contact = contactKey(contactInput);
  const code = fixedCode ?? String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db.insert(contactVerification).values({ anonymousId, contact, codeHash: hashCode(contact, code), expiresAt: new Date(Date.now() + 10 * 60_000) });
  return code; // caller emails it
}

export async function confirmContactVerification(db: Db, anonymousId: string, contactInput: string, code: string): Promise<boolean> {
  const contact = contactKey(contactInput);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(contactVerification)
      .where(and(eq(contactVerification.anonymousId, anonymousId), eq(contactVerification.contact, contact), gt(contactVerification.expiresAt, new Date())))
      .orderBy(sql`${contactVerification.createdAt} desc`)
      .limit(1)
      .for("update");
    if (!row || row.attempts >= 5) return false;
    if (row.codeHash !== hashCode(contact, code)) {
      await tx.update(contactVerification).set({ attempts: row.attempts + 1 }).where(eq(contactVerification.id, row.id));
      return false;
    }
    await tx.update(contactVerification).set({ verifiedAt: new Date() }).where(eq(contactVerification.id, row.id));
    return true;
  });
}

export async function isContactVerified(db: Db | Tx, anonymousId: string, contactInput: string): Promise<boolean> {
  const rows = await db
    .select({ id: contactVerification.id })
    .from(contactVerification)
    .where(and(eq(contactVerification.anonymousId, anonymousId), eq(contactVerification.contact, contactKey(contactInput)), sql`${contactVerification.verifiedAt} > now() - interval '24 hours'`))
    .limit(1);
  return rows.length > 0;
}

// ───────────────────────────── Payments ─────────────────────────────

async function paidSum(tx: Tx, orderId: string): Promise<bigint> {
  const [r] = await tx
    .select({ s: sql<string>`coalesce(sum(${paymentAllocation.amountKobo}), 0)` })
    .from(paymentAllocation)
    .where(eq(paymentAllocation.orderId, orderId));
  return BigInt(r!.s);
}

/** Make sure every line holds a firm allocation; re-reserves lines whose hold expired. */
async function firmUpAllocations(tx: Tx, orderId: string, actorId: string | null) {
  const lines = await tx.select().from(orderLine).where(eq(orderLine.orderId, orderId));
  await inventory.confirmHolds(
    tx,
    lines.map((l) => l.id),
    orderId,
  );
  const missing = lines.filter((l) => l.qtyAllocated < l.qty);
  if (missing.length) {
    await inventory.reserve(
      tx,
      missing.map((l) => ({ orderLineId: l.id, editionId: l.editionId, qty: l.qty - l.qtyAllocated })),
      { expiresAt: null, actorId, refType: "order", refId: orderId },
    );
    for (const l of missing) await tx.update(orderLine).set({ qtyAllocated: l.qty }).where(eq(orderLine.id, l.id));
  }
}

async function applyPaidState(tx: Tx, o: typeof order.$inferSelect, actorId: string | null) {
  const paid = await paidSum(tx, o.id);
  const paymentStatus = paid <= 0n ? "unpaid" : paid >= o.totalKobo ? "paid" : "partially_paid";
  await tx.update(order).set({ paymentStatus, updatedAt: new Date() }).where(eq(order.id, o.id));
  if (paymentStatus === "paid" && (o.status === "pending_payment" || o.status === "expired" || o.status === "payment_review")) {
    try {
      await tx.execute(sql`SAVEPOINT firm_up`);
      await firmUpAllocations(tx, o.id, actorId);
      await tx.execute(sql`RELEASE SAVEPOINT firm_up`);
      await moveStatus(tx, o, "confirmed", actorId);
      await emitOrderConfirmed(tx, { ...o, status: "confirmed" });
    } catch (err) {
      if (!(err instanceof OutOfStockError)) throw err;
      await tx.execute(sql`ROLLBACK TO SAVEPOINT firm_up`);
      // Paid after the hold expired and stock has gone: staff must source or refund.
      if (o.status !== "payment_review") await moveStatus(tx, o, "payment_review", actorId, "paid_after_hold_expired_out_of_stock");
    }
  }
  return paymentStatus;
}

/**
 * Record a verified online payment (PAY-002). Idempotent on (provider, providerReference):
 * webhook retries and the browser redirect can all call this safely (SC-PUB-07).
 */
export async function confirmOnlinePayment(
  db: Db,
  input: { paymentReference: string; provider: "paystack" | "test"; providerReference: string; amountKobo: bigint; paidAt: Date },
) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, eq(order.paymentReference, input.paymentReference));
    const inserted = await tx
      .insert(payment)
      .values({
        method: input.provider === "test" ? "test" : "online",
        provider: input.provider,
        amountKobo: input.amountKobo,
        paidAt: input.paidAt,
        reference: o.ref,
        providerReference: input.providerReference,
      })
      .onConflictDoNothing()
      .returning();
    if (inserted.length === 0) return { orderRef: o.ref, status: o.status, duplicate: true };
    const p = inserted[0]!;
    await tx.insert(paymentAllocation).values({ paymentId: p.id, orderId: o.id, amountKobo: p.amountKobo });
    await writeAudit(tx, { actorId: null, action: "payment.verified", entityType: "order", entityId: o.id, after: { paymentId: p.id, amountKobo: p.amountKobo.toString(), provider: input.provider } });
    await emitServerEvent(tx, {
      name: "payment_verified",
      eventId: `payment_verified:${p.id}`,
      anonymousId: o.anonymousId,
      channel: "public",
      props: { order_id: o.id, amount_kobo: p.amountKobo, provider: input.provider },
    });
    if (input.amountKobo !== o.totalKobo) {
      await moveStatus(tx, o, "payment_review", null, "amount_mismatch");
      return { orderRef: o.ref, status: o.status, duplicate: false };
    }
    await applyPaidState(tx, o, null);
    return { orderRef: o.ref, status: o.status, duplicate: false };
  });
}

/** Finance records a payment made outside the site (PAY-003). Idempotent per form submission. */
export async function recordManualPayment(
  db: Db,
  input: {
    idempotencyKey: string;
    orderId: string;
    amountKobo: bigint;
    method: "transfer" | "cash" | "pos" | "cheque";
    reference: string | null;
    paidAt: Date;
    note?: string | null;
    actorId: string;
  },
) {
  if (input.amountKobo <= 0n) throw new DomainError("invalid_amount", "Enter an amount above zero");
  const { result } = await withIdempotency(db, "payment.record", input.idempotencyKey, { ...input, amountKobo: input.amountKobo.toString() }, async (tx) => {
    const o = await lockOrder(tx, eq(order.id, input.orderId));
    const [p] = await tx
      .insert(payment)
      .values({
        method: input.method,
        amountKobo: input.amountKobo,
        paidAt: input.paidAt,
        reference: input.reference,
        note: input.note ?? null,
        recordedBy: input.actorId,
        idempotencyKey: input.idempotencyKey,
      })
      .returning();
    await tx.insert(paymentAllocation).values({ paymentId: p!.id, orderId: o.id, amountKobo: p!.amountKobo });
    await writeAudit(tx, {
      actorId: input.actorId,
      action: "payment.recorded",
      entityType: "order",
      entityId: o.id,
      after: { paymentId: p!.id, amountKobo: input.amountKobo.toString(), method: input.method, reference: input.reference },
    });
    await emitServerEvent(tx, {
      name: "payment_recorded",
      eventId: `payment_recorded:${p!.id}`,
      userId: input.actorId,
      organisationId: o.organisationId,
      channel: "staff",
      props: { payment_id: p!.id, order_id: o.id, amount_kobo: input.amountKobo, method: input.method, is_reversal: false },
    });
    const paymentStatus = await applyPaidState(tx, o, input.actorId);
    return { paymentId: p!.id, paymentStatus, orderStatus: o.status };
  });
  return result;
}

/** Release checkout holds that ran out (ORD-003, SC-PUB-08). Safe to run concurrently. */
export async function expireUnpaidOrders(db: Db, now = new Date()): Promise<number> {
  const due = await db
    .select({ id: order.id })
    .from(order)
    .where(and(eq(order.status, "pending_payment"), lte(order.reservationExpiresAt, now)))
    .limit(200);
  let n = 0;
  for (const { id } of due) {
    await db.transaction(async (tx) => {
      const [o] = await tx.select().from(order).where(eq(order.id, id)).for("update", { skipLocked: true });
      if (!o || o.status !== "pending_payment" || !o.reservationExpiresAt || o.reservationExpiresAt > now) return;
      const lines = await tx.select({ id: orderLine.id }).from(orderLine).where(eq(orderLine.orderId, o.id));
      await inventory.releaseLines(
        tx,
        lines.map((l) => l.id),
        { reason: "hold_expired", refId: o.id },
      );
      await tx.update(orderLine).set({ qtyAllocated: 0 }).where(eq(orderLine.orderId, o.id));
      await moveStatus(tx, o, "expired", null, "payment_not_received");
      n++;
    });
  }
  return n;
}

// ───────────────────────────── Fulfilment ─────────────────────────────

export async function markPreparing(db: Db, orderId: string, actorId: string) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, eq(order.id, orderId));
    await moveStatus(tx, o, "preparing", actorId);
  });
}

/** Create a shipment and dispatch it (ORD-009). `lines` omitted → everything still to send. */
export async function dispatchShipment(
  db: Db,
  input: { orderId: string; actorId: string; carrier?: string | null; lines?: Array<{ orderLineId: string; qty: number }> },
) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, eq(order.id, input.orderId));
    if (!["confirmed", "preparing", "partially_dispatched"].includes(o.status)) throw new InvalidTransitionError("Order", o.status, "dispatched");
    const lines = await tx.select().from(orderLine).where(eq(orderLine.orderId, o.id)).orderBy(asc(orderLine.id)).for("update");
    const wanted = (input.lines ?? lines.map((l) => ({ orderLineId: l.id, qty: l.qtyAllocated - l.qtyDispatched }))).filter((l) => l.qty > 0);
    if (wanted.length === 0) throw new DomainError("nothing_to_dispatch", "Nothing is allocated and waiting to be sent");
    for (const w of wanted) {
      const l = lines.find((x) => x.id === w.orderLineId);
      if (!l || w.qty > l.qtyAllocated - l.qtyDispatched) throw new DomainError("too_many", "You can't send more than is allocated");
    }
    const [{ next }] = (await tx.execute(sql`select coalesce(max(seq), 0) + 1 as next from shipment where order_id = ${o.id}`)) as unknown as [{ next: number }];
    const [s] = await tx
      .insert(shipment)
      .values({ orderId: o.id, seq: Number(next), status: "dispatched", carrier: input.carrier ?? null, dispatchedAt: new Date(), createdBy: input.actorId })
      .returning();
    await tx.insert(shipmentLine).values(wanted.map((w) => ({ shipmentId: s!.id, orderLineId: w.orderLineId, qty: w.qty })));
    await inventory.dispatch(tx, wanted, { actorId: input.actorId, refId: s!.id });
    for (const w of wanted) {
      await tx.update(orderLine).set({ qtyDispatched: sql`${orderLine.qtyDispatched} + ${w.qty}` }).where(eq(orderLine.id, w.orderLineId));
    }
    const after = await tx.select().from(orderLine).where(eq(orderLine.orderId, o.id));
    const all = after.every((l) => l.qtyDispatched === l.qty);
    await moveStatus(tx, o, all ? "dispatched" : "partially_dispatched", input.actorId);
    return { shipmentId: s!.id, seq: s!.seq, orderStatus: o.status };
  });
}

export async function markShipmentDelivered(db: Db, input: { shipmentId: string; actorId: string }) {
  return db.transaction(async (tx) => {
    const [s] = await tx.select().from(shipment).where(eq(shipment.id, input.shipmentId)).for("update");
    if (!s) throw new DomainError("not_found", "Shipment not found");
    const o = await lockOrder(tx, eq(order.id, s.orderId));
    if (s.status === "delivered") return { orderStatus: o.status };
    if (s.status !== "dispatched") throw new InvalidTransitionError("Shipment", s.status, "delivered");
    await tx.update(shipment).set({ status: "delivered", deliveredAt: new Date() }).where(eq(shipment.id, s.id));
    const sl = await tx.select().from(shipmentLine).where(eq(shipmentLine.shipmentId, s.id));
    for (const l of sl) await tx.update(orderLine).set({ qtyDelivered: sql`${orderLine.qtyDelivered} + ${l.qty}` }).where(eq(orderLine.id, l.orderLineId));
    const lines = await tx.select().from(orderLine).where(eq(orderLine.orderId, o.id));
    if (o.status === "dispatched" && lines.every((l) => l.qtyDelivered === l.qty)) {
      await moveStatus(tx, o, "delivered", input.actorId);
      await emitServerEvent(tx, {
        name: "order_fulfilled",
        eventId: `order_fulfilled:${o.id}`,
        anonymousId: o.anonymousId,
        organisationId: o.organisationId,
        channel: "staff",
        props: { order_id: o.id, order_type: o.type, value_kobo: o.totalKobo, term_id: o.termId },
        attribution: (o.attribution as object | null) ?? undefined,
      });
    }
    return { orderStatus: o.status };
  });
}

export async function cancelOrder(db: Db, input: { orderId: string; actorId: string | null; reason: string }) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, eq(order.id, input.orderId));
    if (o.status === "cancelled") return { orderStatus: o.status };
    if (!TRANSITIONS[o.status].includes("cancelled")) throw new InvalidTransitionError("Order", o.status, "cancelled");
    const lines = await tx.select().from(orderLine).where(eq(orderLine.orderId, o.id));
    await inventory.releaseLines(
      tx,
      lines.map((l) => l.id),
      { actorId: input.actorId, reason: input.reason, refId: o.id },
    );
    for (const l of lines) await tx.update(orderLine).set({ qtyAllocated: l.qtyDispatched }).where(eq(orderLine.id, l.id));
    await moveStatus(tx, o, "cancelled", input.actorId, input.reason);
    await writeAudit(tx, { actorId: input.actorId, action: "order.cancelled", entityType: "order", entityId: o.id, after: { reason: input.reason } });
    return { orderStatus: o.status };
  });
}

export async function recordReturn(db: Db, input: { orderLineId: string; qty: number; resaleable: boolean; reason: string; actorId: string }) {
  return db.transaction(async (tx) => {
    const [l] = await tx.select().from(orderLine).where(eq(orderLine.id, input.orderLineId)).for("update");
    if (!l) throw new DomainError("not_found", "Order line not found");
    if (!Number.isInteger(input.qty) || input.qty < 1 || l.qtyReturned + input.qty > l.qtyDelivered)
      throw new DomainError("too_many", "You can only return delivered copies");
    await tx.update(orderLine).set({ qtyReturned: l.qtyReturned + input.qty }).where(eq(orderLine.id, l.id));
    if (input.resaleable) {
      await inventory.adjustOnHand(tx, {
        editionId: l.editionId,
        delta: input.qty,
        type: "return",
        reasonCode: input.reason,
        actorId: input.actorId,
        refType: "order_line",
        refId: l.id,
      });
    }
    await writeAudit(tx, { actorId: input.actorId, action: "order.return", entityType: "order_line", entityId: l.id, after: input });
  });
}

// ───────────────────────────── Reads ─────────────────────────────

export async function orderDetail(db: Db | Tx, where: { ref?: string; id?: string }) {
  const cond = where.id ? eq(order.id, where.id) : eq(order.ref, where.ref ?? "");
  const [o] = await db.select().from(order).where(cond);
  if (!o) return null;
  const [lines, history, shipments, zone, payments] = await Promise.all([
    db.select().from(orderLine).where(eq(orderLine.orderId, o.id)).orderBy(asc(orderLine.id)),
    db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, o.id)).orderBy(asc(orderStatusHistory.at)),
    db.select().from(shipment).where(eq(shipment.orderId, o.id)).orderBy(asc(shipment.seq)),
    o.deliveryZoneId ? db.select().from(deliveryZone).where(eq(deliveryZone.id, o.deliveryZoneId)) : Promise.resolve([]),
    db
      .select({ id: payment.id, method: payment.method, amountKobo: paymentAllocation.amountKobo, paidAt: payment.paidAt, reference: payment.reference })
      .from(paymentAllocation)
      .innerJoin(payment, eq(payment.id, paymentAllocation.paymentId))
      .where(eq(paymentAllocation.orderId, o.id))
      .orderBy(asc(payment.paidAt)),
  ]);
  const shipmentLines = shipments.length
    ? await db.select().from(shipmentLine).where(inArray(shipmentLine.shipmentId, shipments.map((s) => s.id)))
    : [];
  const paid = payments.reduce((s, p) => s + p.amountKobo, 0n);
  return { order: o, lines, history, shipments, shipmentLines, zone: zone[0] ?? null, payments, paidKobo: paid, balanceKobo: o.totalKobo - paid };
}
