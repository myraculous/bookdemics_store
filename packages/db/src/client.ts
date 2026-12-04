import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

let cached: { sql: postgres.Sql; db: Db } | undefined;

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  return url;
}

export function getDb(url = databaseUrl()): Db {
  if (!cached) {
    const sql = postgres(url, { max: Number(process.env.DATABASE_POOL_MAX ?? 10), prepare: false });
    cached = { sql, db: drizzle(sql, { schema }) };
  }
  return cached.db;
}

export function createDb(url: string, max = 10): { db: Db; close: () => Promise<void> } {
  const sql = postgres(url, { max, prepare: false });
  return { db: drizzle(sql, { schema }), close: () => sql.end({ timeout: 5 }) };
}

export async function closeDb(): Promise<void> {
  if (cached) {
    await cached.sql.end({ timeout: 5 });
    cached = undefined;
  }
}
