/** Helpers for integration tests against a real Postgres (TEST_DATABASE_URL). */
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { createDb } from "./client";

export const testDatabaseUrl = process.env.TEST_DATABASE_URL;

export async function freshTestDb(poolMax = 25) {
  if (!testDatabaseUrl) throw new Error("TEST_DATABASE_URL not set");
  const admin = postgres(testDatabaseUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
  await admin.end();
  const handle = createDb(testDatabaseUrl, poolMax);
  await migrate(handle.db, { migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
  return handle;
}
