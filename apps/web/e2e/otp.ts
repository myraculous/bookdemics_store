/** Read the latest sign-in code for an email straight from the database (test-only; codes are never shown in the UI). */
import { getDb, schema } from "@bookdemics/db";
import { desc, eq } from "drizzle-orm";

export async function latestEmailOtp(email: string, tries = 20): Promise<string> {
  const db = getDb();
  for (let i = 0; i < tries; i++) {
    const [row] = await db
      .select({ value: schema.verification.value })
      .from(schema.verification)
      .where(eq(schema.verification.identifier, `sign-in-otp-${email.toLowerCase()}`))
      .orderBy(desc(schema.verification.createdAt))
      .limit(1);
    if (row) return row.value.split(":")[0]!;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no sign-in code stored for ${email}`);
}

/** A fresh synthetic address so reruns never collide (example.test never receives mail). */
export function freshEmail(prefix = "contact"): string {
  return `${prefix}.${Date.now()}${Math.floor(Math.random() * 1000)}@example.test`;
}
