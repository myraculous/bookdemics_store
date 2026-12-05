/** Sign the demo admin in once and save the session, so staff tests don't trip the sign-in rate limit. */
import { request, type FullConfig } from "@playwright/test";
import { existsSync } from "node:fs";
import { closeDb, getDb, inventory, schema } from "@bookdemics/db";
import { eq } from "drizzle-orm";
import { latestEmailOtp } from "./otp";

export const ADMIN_STATE = "e2e/.auth/admin.json";
export const AMAKA_STATE = "e2e/.auth/amaka.json";
export const AMAKA_EMAIL = "amaka@greenfield.example.test";

export default async function globalSetup(config: FullConfig) {
  const baseURL = (config.projects[0]?.use.baseURL as string | undefined) ?? "http://localhost:3000";
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const res = await ctx.post("/api/auth/sign-in/email", {
    data: {
      email: process.env.E2E_ADMIN_EMAIL ?? "admin@bookdemics.example.test",
      password: process.env.E2E_ADMIN_PASSWORD ?? "Demo!2345-admin",
    },
  });
  if (!res.ok()) throw new Error(`admin sign-in failed: ${res.status()} ${await res.text()}`);
  await ctx.storageState({ path: ADMIN_STATE });
  await ctx.dispose();
  await signInAmaka(baseURL);
  await topUpDemoStock();
}

/**
 * Each run buys copies of the demo 5th edition. Keep at least 10 available so the suite can be
 * re-run without `pnpm db:reset`. The top-up is a normal, audited stock receipt in the ledger.
 */
async function topUpDemoStock() {
  if (!process.env.DATABASE_URL || process.env.E2E_BASE_URL) return;
  const db = getDb();
  const [row] = await db
    .select({ id: schema.edition.id, onHand: schema.stockLevel.onHand, reserved: schema.stockLevel.reserved })
    .from(schema.edition)
    .innerJoin(schema.stockLevel, eq(schema.stockLevel.editionId, schema.edition.id))
    .where(eq(schema.edition.isbn13, "9780000000026"));
  if (row && row.onHand - row.reserved < 10) {
    await db.transaction((tx) =>
      inventory.adjustOnHand(tx, { editionId: row.id, delta: 10 - (row.onHand - row.reserved), type: "receipt", reasonCode: "e2e_top_up", actorId: null }),
    );
  }
  await closeDb();
}

/** Greenfield's demo buyer signs in by email code once (sending codes is limited to 5 a minute). */
async function signInAmaka(baseURL: string) {
  if (existsSync(AMAKA_STATE)) {
    const saved = await request.newContext({ baseURL, storageState: AMAKA_STATE });
    const session = await (await saved.get("/api/auth/get-session")).json().catch(() => null);
    await saved.dispose();
    if (session?.user) return; // still signed in from an earlier run
  }
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const sent = await ctx.post("/api/auth/email-otp/send-verification-otp", { data: { email: AMAKA_EMAIL, type: "sign-in" } });
  if (!sent.ok()) throw new Error(`send-otp failed: ${sent.status()} ${await sent.text()}`);
  const code = await latestEmailOtp(AMAKA_EMAIL);
  const ok = await ctx.post("/api/auth/sign-in/email-otp", { data: { email: AMAKA_EMAIL, otp: code } });
  if (!ok.ok()) throw new Error(`verify failed: ${ok.status()} ${await ok.text()}`);
  await ctx.storageState({ path: AMAKA_STATE });
  await ctx.dispose();
}
