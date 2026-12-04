/**
 * Transactional outbox (ADR-004). Business writes enqueue events in the same
 * transaction; the worker publishes them. Duplicate (topic, dedupe_key) is ignored.
 */
import { sanitiseEvent, type AnalyticsEventInput } from "@bookdemics/core";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { DbOrTx } from "./client";
import { analyticsEvent, auditLog, outboxEvent } from "./schema";

export async function enqueueOutbox(tx: DbOrTx, topic: string, dedupeKey: string, payload: unknown): Promise<void> {
  await tx
    .insert(outboxEvent)
    .values({ topic, dedupeKey, payload: payload as object })
    .onConflictDoNothing({ target: [outboxEvent.topic, outboxEvent.dedupeKey] });
}

/** Emit a server-side business event: validated now, written by the outbox publisher. */
export async function emitServerEvent(tx: DbOrTx, event: AnalyticsEventInput): Promise<void> {
  const clean = sanitiseEvent(event, "server");
  await enqueueOutbox(tx, "analytics", clean.eventId, {
    ...clean,
    occurredAt: (clean.occurredAt ?? new Date()).toISOString(),
  });
}

export async function writeAudit(
  tx: DbOrTx,
  entry: { actorId: string | null; action: string; entityType: string; entityId: string; before?: unknown; after?: unknown; ip?: string },
): Promise<void> {
  await tx.insert(auditLog).values({
    actorId: entry.actorId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    before: (entry.before ?? null) as object | null,
    after: (entry.after ?? null) as object | null,
    ip: entry.ip,
  });
}

/**
 * Publish a batch of unpublished outbox rows. Uses SKIP LOCKED so several workers
 * can run safely. Analytics rows are inserted idempotently by event_id.
 */
export async function publishOutboxBatch(
  db: import("./client").Db,
  handlers: Record<string, (payload: unknown, tx: import("./client").Tx) => Promise<void>>,
  limit = 100,
): Promise<number> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(outboxEvent)
      .where(isNull(outboxEvent.publishedAt))
      .orderBy(asc(outboxEvent.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    for (const row of rows) {
      const handler = row.topic === "analytics" ? writeAnalytics : handlers[row.topic];
      try {
        if (!handler) throw new Error(`No handler for topic ${row.topic}`);
        await tx.execute(sql`SAVEPOINT outbox_row`);
        await handler(row.payload, tx);
        await tx.execute(sql`RELEASE SAVEPOINT outbox_row`);
        await tx.update(outboxEvent).set({ publishedAt: new Date(), attempts: row.attempts + 1 }).where(eq(outboxEvent.id, row.id));
      } catch (err) {
        await tx.execute(sql`ROLLBACK TO SAVEPOINT outbox_row`);
        await tx
          .update(outboxEvent)
          .set({ attempts: row.attempts + 1, lastError: String(err).slice(0, 500) })
          .where(and(eq(outboxEvent.id, row.id)));
      }
    }
    return rows.length;
  });
}

async function writeAnalytics(payload: unknown, tx: import("./client").Tx): Promise<void> {
  const p = payload as {
    eventId: string;
    name: string;
    occurredAt: string;
    anonymousId?: string | null;
    userId?: string | null;
    organisationId?: string | null;
    channel: "public" | "portal" | "staff";
    device?: "mobile" | "desktop";
    props: Record<string, unknown>;
    attribution?: { first_touch?: object; last_touch?: object };
  };
  await tx
    .insert(analyticsEvent)
    .values({
      eventId: p.eventId,
      name: p.name,
      occurredAt: new Date(p.occurredAt),
      anonymousId: p.anonymousId ?? null,
      userId: p.userId ?? null,
      organisationId: p.organisationId ?? null,
      channel: p.channel,
      device: p.device,
      props: p.props,
      firstTouch: p.attribution?.first_touch ?? null,
      lastTouch: p.attribution?.last_touch ?? null,
    })
    .onConflictDoNothing({ target: analyticsEvent.eventId });
}
