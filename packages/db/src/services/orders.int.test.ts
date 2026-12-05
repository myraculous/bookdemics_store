import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../client";
import { analyticsEvent, order, stockLevel, stockMovement } from "../schema";
import { publishOutboxBatch } from "../outbox";
import { baseFixtures, makeEdition } from "../testing-fixtures";
import { freshTestDb, testDatabaseUrl } from "../testing";
import { OutOfStockError } from "./errors";
import * as inventory from "./inventory";
import {
  cancelOrder,
  confirmOnlinePayment,
  dispatchShipment,
  expireUnpaidOrders,
  markShipmentDelivered,
  placeOrder,
  recordManualPayment,
  recordReturn,
  startContactVerification,
  confirmContactVerification,
  type CheckoutInput,
} from "./orders";

describe.skipIf(!testDatabaseUrl)("orders and inventory (integration)", () => {
  let db: Db;
  let close: () => Promise<void>;
  let fx: Awaited<ReturnType<typeof baseFixtures>>;

  beforeAll(async () => {
    ({ db, close } = await freshTestDb(30));
    fx = await baseFixtures(db);
  });
  afterAll(async () => close?.());

  const checkout = (editionId: string, priceKobo: bigint, over: Partial<CheckoutInput> = {}): CheckoutInput => ({
    idempotencyKey: randomUUID(),
    anonymousId: randomUUID(),
    userId: null,
    cartId: null,
    lines: [{ editionId, qty: 1, unitPriceKobo: priceKobo }],
    contact: { name: "Test Parent", phone: "+2348000000101" },
    zoneId: fx.zoneId,
    address: { line1: "1 Demo Close", area: "Wuse 2", city: "Abuja" },
    paymentMethod: "test",
    expectedTotalKobo: priceKobo + 200_000n,
    paystackConfigured: false,
    allowTestPayments: true,
    ...over,
  });

  const level = async (editionId: string) => (await db.select().from(stockLevel).where(eq(stockLevel.editionId, editionId)))[0]!;

  it("AC-02: 20 shoppers race for the last copy; exactly one gets it", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "The Harmattan Bridge", priceKobo: 350_000n, onHand: 1 });
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => placeOrder(db, checkout(e.id, 350_000n))));
    const placed = results.filter((r) => r.status === "fulfilled" && r.value.status === "placed");
    const outOfStock = results.filter((r) => r.status === "rejected" && r.reason instanceof OutOfStockError);
    expect(placed).toHaveLength(1);
    expect(outOfStock).toHaveLength(19);
    const lv = await level(e.id);
    expect(lv).toMatchObject({ onHand: 1, reserved: 1 });
  });

  it("AC-01 flow: test payment confirms once even when verified three times (SC-PUB-07)", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "New Horizon Mathematics for JSS 1", priceKobo: 650_000n, onHand: 12 });
    const r = await placeOrder(db, checkout(e.id, 650_000n));
    expect(r.status).toBe("placed");
    if (r.status !== "placed") return;
    const [o] = await db.select().from(order).where(eq(order.id, r.orderId));
    expect(o!.totalKobo).toBe(850_000n);
    const pay = () =>
      confirmOnlinePayment(db, { paymentReference: o!.paymentReference!, provider: "test", providerReference: `test-${o!.ref}`, amountKobo: 850_000n, paidAt: new Date() });
    const outcomes = await Promise.all([pay(), pay(), pay()]);
    expect(outcomes.filter((x) => !x.duplicate)).toHaveLength(1);
    const [after] = await db.select().from(order).where(eq(order.id, r.orderId));
    expect(after).toMatchObject({ status: "confirmed", paymentStatus: "paid" });
    expect(await level(e.id)).toMatchObject({ onHand: 12, reserved: 1 });
    while ((await publishOutboxBatch(db, {})) > 0);
    const events = await db.select().from(analyticsEvent).where(sql`props->>'order_id' = ${r.orderId}`);
    expect(events.map((x) => x.name).sort()).toEqual(["order_confirmed", "payment_verified"]);
  });

  it("re-submitting the same checkout returns the same order", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "Retry Reader", priceKobo: 100_000n, onHand: 5 });
    const input = checkout(e.id, 100_000n);
    const [a, b] = await Promise.all([placeOrder(db, input), placeOrder(db, input)]);
    expect(a).toEqual(b);
    expect(await level(e.id)).toMatchObject({ reserved: 1 });
  });

  it("SC-PUB-06: a price change since the shopper looked blocks the order and reports it", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "Price Mover", priceKobo: 700_000n, onHand: 5 });
    const r = await placeOrder(db, checkout(e.id, 650_000n, { expectedTotalKobo: 850_000n }));
    expect(r).toMatchObject({ status: "changed", changes: [{ kind: "price_changed" }] });
    expect(await level(e.id)).toMatchObject({ reserved: 0 });
  });

  it("SC-PUB-08: unpaid holds expire and stock returns", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "Slow Payer", priceKobo: 100_000n, onHand: 2 });
    const r = await placeOrder(db, checkout(e.id, 100_000n));
    expect(await level(e.id)).toMatchObject({ reserved: 1 });
    const n = await expireUnpaidOrders(db, new Date(Date.now() + 16 * 60_000));
    expect(n).toBeGreaterThanOrEqual(1);
    expect(await level(e.id)).toMatchObject({ onHand: 2, reserved: 0 });
    if (r.status === "placed") expect((await db.select().from(order).where(eq(order.id, r.orderId)))[0]!.status).toBe("expired");
  });

  it("SC-PUB-05: pay on delivery needs an email confirmed by code (D-019), then confirms immediately", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "POD Primer", priceKobo: 500_000n, onHand: 3 });
    const anonymousId = randomUUID();
    const base = checkout(e.id, 500_000n, { anonymousId, paymentMethod: "pod", expectedTotalKobo: 700_000n, contact: { name: "Ngozi Okafor", phone: "+2348000000101", email: "ngozi@example.test" } });
    expect(await placeOrder(db, base)).toMatchObject({ status: "rejected", reason: expect.stringContaining("Confirm your email") });
    const code = await startContactVerification(db, anonymousId, "Ngozi@Example.test", "000000");
    expect(await confirmContactVerification(db, anonymousId, "ngozi@example.test", "111111")).toBe(false);
    expect(await confirmContactVerification(db, anonymousId, "ngozi@example.test", code)).toBe(true);
    const r = await placeOrder(db, { ...base, idempotencyKey: randomUUID() });
    expect(r.status).toBe("placed");
    if (r.status === "placed") expect((await db.select().from(order).where(eq(order.id, r.orderId)))[0]!.status).toBe("confirmed");
  });

  it("SC-STF-05/06/07: partial dispatch, delivery, return and cancellation keep stock consistent", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "Fulfilment Facts", priceKobo: 100_000n, onHand: 10 });
    const r = await placeOrder(db, { ...checkout(e.id, 100_000n), lines: [{ editionId: e.id, qty: 4, unitPriceKobo: 100_000n }], expectedTotalKobo: 600_000n });
    if (r.status !== "placed") throw new Error(JSON.stringify(r));
    const [o] = await db.select().from(order).where(eq(order.id, r.orderId));
    await confirmOnlinePayment(db, { paymentReference: o!.paymentReference!, provider: "test", providerReference: `t-${o!.ref}`, amountKobo: 600_000n, paidAt: new Date() });
    const lineId = (await db.execute(sql`select id from order_line where order_id = ${o!.id}`))[0]!.id as string;
    const s1 = await dispatchShipment(db, { orderId: o!.id, actorId: "staff", lines: [{ orderLineId: lineId, qty: 3 }] });
    expect(s1.orderStatus).toBe("partially_dispatched");
    expect(await level(e.id)).toMatchObject({ onHand: 7, reserved: 1 });
    await expect(dispatchShipment(db, { orderId: o!.id, actorId: "staff", lines: [{ orderLineId: lineId, qty: 2 }] })).rejects.toThrow();
    const s2 = await dispatchShipment(db, { orderId: o!.id, actorId: "staff" });
    expect(s2.orderStatus).toBe("dispatched");
    await markShipmentDelivered(db, { shipmentId: s1.shipmentId, actorId: "staff" });
    const done = await markShipmentDelivered(db, { shipmentId: s2.shipmentId, actorId: "staff" });
    expect(done.orderStatus).toBe("delivered");
    await recordReturn(db, { orderLineId: lineId, qty: 2, resaleable: true, reason: "wrong_edition", actorId: "staff" });
    expect(await level(e.id)).toMatchObject({ onHand: 8, reserved: 0 });
    await expect(recordReturn(db, { orderLineId: lineId, qty: 3, resaleable: true, reason: "x", actorId: "staff" })).rejects.toThrow();

    const r2 = await placeOrder(db, checkout(e.id, 100_000n, { paymentMethod: "manual_transfer" }));
    if (r2.status !== "placed") throw new Error();
    expect(await level(e.id)).toMatchObject({ reserved: 1 });
    await cancelOrder(db, { orderId: r2.orderId, actorId: "staff", reason: "customer_request" });
    expect(await level(e.id)).toMatchObject({ onHand: 8, reserved: 0 });
  });

  it("SC-PUB-04 / AC-08 basis: manual payments are idempotent and partial payments leave a balance", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "Transfer Tales", priceKobo: 1_000_000n, onHand: 2 });
    const r = await placeOrder(db, checkout(e.id, 1_000_000n, { paymentMethod: "manual_transfer", expectedTotalKobo: 1_200_000n }));
    if (r.status !== "placed") throw new Error();
    const key = randomUUID();
    const pay = { idempotencyKey: key, orderId: r.orderId, amountKobo: 500_000n, method: "transfer" as const, reference: "TRF-1", paidAt: new Date(), actorId: "finance" };
    const [a, b] = await Promise.all([recordManualPayment(db, pay), recordManualPayment(db, pay)]);
    expect(a).toEqual(b);
    expect(a.paymentStatus).toBe("partially_paid");
    const c = await recordManualPayment(db, { ...pay, idempotencyKey: randomUUID(), amountKobo: 700_000n, reference: "TRF-2" });
    expect(c).toMatchObject({ paymentStatus: "paid", orderStatus: "confirmed" });
  });

  it("stock movements are append-only and on-hand can't drop below reserved", async () => {
    const e = await makeEdition(db, { publisherId: fx.publisherId, name: "Ledger Lessons", priceKobo: 100_000n, onHand: 2 });
    await placeOrder(db, checkout(e.id, 100_000n));
    await expect(
      db.transaction((tx) => inventory.adjustOnHand(tx, { editionId: e.id, delta: -2, type: "adjustment", reasonCode: "damaged", actorId: "staff" })),
    ).rejects.toThrow(/reserved/);
    const err = await db.execute(sql`update stock_movement set on_hand_delta = 99`).catch((x: unknown) => x as Error & { cause?: Error });
    expect(String((err as { cause?: Error }).cause?.message)).toMatch(/append-only/);
    const [{ n }] = (await db.execute(sql`select count(*)::int as n from ${stockMovement} where edition_id = ${e.id}`)) as unknown as [{ n: number }];
    expect(n).toBeGreaterThan(0);
  });
});
