/** Read the latest phone sign-in code for a number straight from the database (test-only; codes are never shown in the UI). */
import { getDb, schema } from "@bookdemics/db";
import { desc, eq } from "drizzle-orm";

export async function latestPhoneOtp(phoneE164: string, tries = 20): Promise<string> {
  const db = getDb();
  for (let i = 0; i < tries; i++) {
    const [row] = await db
      .select({ value: schema.verification.value })
      .from(schema.verification)
      .where(eq(schema.verification.identifier, `phone-number-otp-${phoneE164}`))
      .orderBy(desc(schema.verification.createdAt))
      .limit(1);
    if (row) return row.value.split(":")[0]!;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no OTP stored for ${phoneE164}`);
}

/** A fresh synthetic Nigerian mobile number (+23481…) so reruns never collide. */
export function freshPhone(): string {
  return `+23481${String(Date.now()).slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
}
