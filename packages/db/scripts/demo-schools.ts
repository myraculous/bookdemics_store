/** Synthetic schools, contacts and terms for DS-2 / DS-3 (DEMO_STORY.md §1). Idempotent. */
import { eq } from "drizzle-orm";
import type { Db } from "../src/client";
import { membership, organisation, term, user } from "../src/schema";

export const DEMO_AMAKA_PHONE = "+2348030000301";
export const DEMO_AMAKA_EMAIL = "amaka@greenfield.example.test";

export async function seedDemoSchools(db: Db) {
  await db
    .insert(term)
    .values([
      { name: "2025/26 First term", startsOn: "2025-09-08", endsOn: "2025-12-12" },
      { name: "2025/26 Second term", startsOn: "2026-01-12", endsOn: "2026-04-02" },
      { name: "2026/27 First term", startsOn: "2026-09-14", endsOn: "2026-12-18" },
      { name: "2026/27 Second term", startsOn: "2027-01-11", endsOn: "2027-04-01" },
    ])
    .onConflictDoNothing();
  const [existing] = await db.select().from(organisation).where(eq(organisation.name, "Greenfield Academy"));
  if (existing) return { skipped: true };
  const [greenfield] = await db
    .insert(organisation)
    .values({
      name: "Greenfield Academy",
      status: "active",
      schoolLevels: ["jss", "ss"],
      city: "Abuja",
      address: { line1: "14 Demo Avenue", area: "Gwarinpa", city: "Abuja" },
      createdByType: "staff",
      createdBy: "seed-admin",
      approvedBy: "seed-admin",
      approvedAt: new Date(),
    })
    .returning();
  await db.insert(organisation).values({
    name: "Sunrise Montessori",
    status: "active",
    schoolLevels: ["nursery", "primary"],
    city: "Abuja",
    address: { line1: "3 Example Close", area: "Wuse 2", city: "Abuja" },
    createdByType: "staff",
    createdBy: "seed-admin",
    approvedBy: "seed-admin",
    approvedAt: new Date(),
  });
  await db
    .insert(user)
    .values({ id: "demo-amaka", name: "Amaka Okafor", email: DEMO_AMAKA_EMAIL, emailVerified: true, phoneNumber: DEMO_AMAKA_PHONE, phoneNumberVerified: true })
    .onConflictDoNothing();
  await db.insert(membership).values({ organisationId: greenfield!.id, userId: "demo-amaka", roles: ["buyer", "approver", "org_admin"], status: "active", jobTitle: "Bursar" }).onConflictDoNothing();
  return { skipped: false };
}
