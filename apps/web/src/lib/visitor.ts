import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { ANON_COOKIE } from "./attribution";

/** Read the pseudonymous visitor id; in actions/route handlers, create it if missing. */
export async function readAnonId(): Promise<string | null> {
  const v = (await cookies()).get(ANON_COOKIE)?.value;
  return v && /^[0-9a-f-]{36}$/.test(v) ? v : null;
}

export async function ensureAnonId(): Promise<string> {
  const existing = await readAnonId();
  if (existing) return existing;
  const id = randomUUID();
  (await cookies()).set(ANON_COOKIE, id, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
  return id;
}

/** First and last touch for this visitor, attached to orders (GRW-004). */
export async function visitorAttribution(anonymousId: string) {
  const { getDb, schema } = await import("@bookdemics/db");
  const { asc, desc, eq } = await import("drizzle-orm");
  const db = getDb();
  const pick = (r?: typeof schema.touch.$inferSelect) =>
    r ? { source: r.source ?? undefined, medium: r.medium ?? undefined, campaign: r.campaign ?? undefined, referral_code: r.referralCode ?? undefined } : undefined;
  const [first] = await db.select().from(schema.touch).where(eq(schema.touch.anonymousId, anonymousId)).orderBy(asc(schema.touch.at)).limit(1);
  const [last] = await db.select().from(schema.touch).where(eq(schema.touch.anonymousId, anonymousId)).orderBy(desc(schema.touch.at)).limit(1);
  return { first_touch: pick(first), last_touch: pick(last) };
}
