import postgres from "postgres";
import { databaseUrl } from "../src/client";

if (process.env.NODE_ENV === "production" || process.env.APP_ENV === "production") {
  throw new Error("Refusing to reset a production database");
}
const sql = postgres(databaseUrl(), { max: 1 });
await sql.unsafe("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
await sql.end();
console.log("database reset");
