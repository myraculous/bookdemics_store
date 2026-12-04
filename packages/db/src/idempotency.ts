/**
 * Idempotent execution for externally retried operations (ADR-007, AGENTS.md §5):
 * checkout submit, quote acceptance, payment recording, invoice linking, import commit.
 *
 * The key row is inserted inside the same transaction as the work. A concurrent
 * duplicate blocks on the primary key until the first transaction commits, then
 * sees the stored response. A rolled-back attempt leaves no row, so a retry runs again.
 */
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db, Tx } from "./client";
import { idempotencyKey } from "./schema";

export class IdempotencyConflictError extends Error {
  constructor(scope: string) {
    super(`Idempotency key reused with a different request in scope ${scope}`);
  }
}

export function hashRequest(body: unknown): string {
  return createHash("sha256").update(stableStringify(body)).digest("hex");
}

function stableStringify(v: unknown): string {
  if (typeof v === "bigint") return JSON.stringify(v.toString());
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const entries = Object.entries(v as Record<string, unknown>)
    .filter(([, x]) => x !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([k, x]) => `${JSON.stringify(k)}:${stableStringify(x)}`).join(",")}}`;
}

export async function withIdempotency<T>(
  db: Db,
  scope: string,
  key: string,
  request: unknown,
  work: (tx: Tx) => Promise<T>,
): Promise<{ result: T; replayed: boolean }> {
  const requestHash = hashRequest(request);
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(idempotencyKey)
      .values({ scope, key, requestHash })
      .onConflictDoNothing()
      .returning({ key: idempotencyKey.key });

    if (inserted.length === 0) {
      const [existing] = await tx
        .select()
        .from(idempotencyKey)
        .where(and(eq(idempotencyKey.scope, scope), eq(idempotencyKey.key, key)));
      if (!existing) throw new Error("idempotency row vanished");
      if (existing.requestHash !== requestHash) throw new IdempotencyConflictError(scope);
      return { result: existing.response as T, replayed: true };
    }

    const result = await work(tx);
    await tx
      .update(idempotencyKey)
      .set({ status: "completed", response: sql`${JSON.stringify(result, bigintReplacer)}::jsonb` })
      .where(and(eq(idempotencyKey.scope, scope), eq(idempotencyKey.key, key)));
    return { result, replayed: false };
  });
}

function bigintReplacer(_k: string, v: unknown) {
  return typeof v === "bigint" ? v.toString() : v;
}
