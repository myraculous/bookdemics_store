/**
 * Job registry (ADR-004). Each job is idempotent; slices add jobs here.
 * SL-0: outbox publisher. Later: reservation expiry (SL-1), imports (SL-2),
 * quote expiry and PDFs (SL-3), notifications and overdue checks (SL-4), reports (SL-5).
 */
import { expireUnpaidOrders, publishOutboxBatch, type Db } from "@bookdemics/db";

export const QUEUES = {
  outboxPublish: "outbox-publish",
  expireHolds: "expire-unpaid-orders",
} as const;

export const SCHEDULES: Array<{ queue: string; cron: string }> = [
  { queue: QUEUES.outboxPublish, cron: "* * * * *" },
  { queue: QUEUES.expireHolds, cron: "* * * * *" },
];

/** Drain the outbox until empty (bounded) — also triggered every minute by schedule. */
export async function runOutboxPublish(db: Db, maxBatches = 50): Promise<number> {
  let total = 0;
  for (let i = 0; i < maxBatches; i++) {
    const n = await publishOutboxBatch(db, outboxHandlers);
    total += n;
    if (n === 0) break;
  }
  return total;
}

/** Topic handlers other than analytics (which db handles). Notifications arrive in SL-4. */
export const outboxHandlers: Parameters<typeof publishOutboxBatch>[1] = {};

/** ORD-003: release checkout holds whose time ran out. Idempotent and safe to run concurrently. */
export async function runExpireHolds(db: Db, now = new Date()): Promise<number> {
  let total = 0;
  for (let i = 0; i < 20; i++) {
    const n = await expireUnpaidOrders(db, now);
    total += n;
    if (n === 0) break;
  }
  return total;
}
