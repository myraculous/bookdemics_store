import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./client";
import { IdempotencyConflictError, withIdempotency } from "./idempotency";
import { emitServerEvent, publishOutboxBatch } from "./outbox";
import { analyticsEvent, auditLog } from "./schema";
import { freshTestDb, testDatabaseUrl } from "./testing";

describe.skipIf(!testDatabaseUrl)("platform primitives (integration)", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await freshTestDb());
  });
  afterAll(async () => close?.());

  it("runs the work once for 20 concurrent identical requests", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        withIdempotency(db, "test.accept", "key-1", { quote: "q1" }, async (tx) => {
          await tx.insert(auditLog).values({ action: "accept", entityType: "quote", entityId: "q1" });
          return { orderId: "o-1" };
        }),
      ),
    );
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(new Set(results.map((r) => r.result.orderId))).toEqual(new Set(["o-1"]));
    const [{ n }] = (await db.execute(sql`select count(*)::int as n from audit_log where entity_id = 'q1'`)) as unknown as [{ n: number }];
    expect(n).toBe(1);
  });

  it("rejects key reuse with a different body", async () => {
    await withIdempotency(db, "test.pay", "k2", { amount: 1 }, async () => ({ ok: true }));
    await expect(withIdempotency(db, "test.pay", "k2", { amount: 2 }, async () => ({ ok: true }))).rejects.toBeInstanceOf(
      IdempotencyConflictError,
    );
  });

  it("lets a retry run again after the first attempt rolled back", async () => {
    await expect(
      withIdempotency(db, "test.rb", "k3", {}, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    const r = await withIdempotency(db, "test.rb", "k3", {}, async () => ({ ok: 1 }));
    expect(r.replayed).toBe(false);
  });

  it("publishes analytics from the outbox exactly once and strips private fields", async () => {
    for (let i = 0; i < 3; i++) {
      await emitServerEvent(db, {
        name: "order_confirmed",
        eventId: "order_confirmed:o-9",
        channel: "public",
        props: {
          order_id: "o-9",
          order_type: "public",
          value_kobo: 850_000n,
          discount_kobo: 0n,
          payment_method: "test",
          is_repeat: false,
          customer_phone: "+2348000000000",
        },
        attribution: { first_touch: { source: "whatsapp" } },
      });
    }
    await Promise.all([publishOutboxBatch(db, {}), publishOutboxBatch(db, {})]);
    const rows = await db.select().from(analyticsEvent);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.props).not.toHaveProperty("customer_phone");
    expect(rows[0]!.firstTouch).toEqual({ source: "whatsapp" });
  });
});
