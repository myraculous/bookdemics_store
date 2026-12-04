import { orderRef, toLagosDate } from "@bookdemics/core";
import { sql } from "drizzle-orm";
import type { Tx } from "../client";

/** Next per-Lagos-day sequence number for a scope (row-locked upsert). */
export async function nextDailySeq(tx: Tx, scope: string, at = new Date()): Promise<number> {
  const day = toLagosDate(at);
  const rows = (await tx.execute(sql`
    INSERT INTO daily_counter (scope, day, value) VALUES (${scope}, ${day}, 1)
    ON CONFLICT (scope, day) DO UPDATE SET value = daily_counter.value + 1
    RETURNING value
  `)) as unknown as Array<{ value: number }>;
  return Number(rows[0]!.value);
}

export async function newOrderRef(tx: Tx, at = new Date()): Promise<string> {
  return orderRef(await nextDailySeq(tx, "order", at), at);
}
