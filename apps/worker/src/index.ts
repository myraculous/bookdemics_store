import { closeDb, databaseUrl, getDb } from "@bookdemics/db";
import { PgBoss } from "pg-boss";
import { QUEUES, SCHEDULES, runExpireHolds, runOutboxPublish } from "./jobs";

const db = getDb();
const boss = new PgBoss({ connectionString: databaseUrl(), schema: "pgboss" });
boss.on("error", (err) => console.error("[worker] pg-boss error", err));

await boss.start();
for (const q of Object.values(QUEUES)) await boss.createQueue(q);
for (const s of SCHEDULES) await boss.schedule(s.queue, s.cron, null, { tz: "Africa/Lagos" });

await boss.work(QUEUES.outboxPublish, async () => {
  const n = await runOutboxPublish(db);
  if (n > 0) console.log(`[worker] published ${n} outbox rows`);
});

await boss.work(QUEUES.expireHolds, async () => {
  const n = await runExpireHolds(db);
  if (n > 0) console.log(`[worker] expired ${n} unpaid orders`);
});

// Fast path: poll the outbox every 5 s so events appear without waiting for the cron minute.
const fast = setInterval(() => {
  runOutboxPublish(db).catch((err) => console.error("[worker] outbox", err));
}, 5_000);

console.log("[worker] started");

async function shutdown() {
  clearInterval(fast);
  await boss.stop({ graceful: true });
  await closeDb();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
