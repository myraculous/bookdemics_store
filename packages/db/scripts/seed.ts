/**
 * Seed data: admin user and default settings; demo profile adds the synthetic catalogue (SL-1)
 * and schools, contacts and terms (SL-2). Payment histories arrive with SL-4 (DEMO_STORY.md §1).
 * All demo data is synthetic.
 */
import { hashPassword } from "better-auth/crypto";
import { createDb, databaseUrl } from "../src/client";
import { seedDemoCatalogue } from "./demo-catalogue";
import { seedDemoSchools } from "./demo-schools";
import { account, settings, staffRole, STAFF_ROLES, user } from "../src/schema";

const { db, close } = createDb(databaseUrl(), 1);

const isProd = process.env.APP_ENV === "production";
const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@bookdemics.example.test";
const adminId = "seed-admin";

await db
  .insert(user)
  .values({ id: adminId, name: "Bookdemics Admin", email: adminEmail, emailVerified: true })
  .onConflictDoNothing();
// Non-production only: a known password so the demo admin can sign in (DEMO_STORY §1).
// Production admins are created with SEED_ADMIN_PASSWORD and must enable TOTP on first sign-in.
const password = process.env.SEED_ADMIN_PASSWORD || (isProd ? undefined : "Demo!2345-admin");
if (password) {
  await db
    .insert(account)
    .values({ id: "seed-admin-credential", accountId: adminId, providerId: "credential", userId: adminId, password: await hashPassword(password) })
    .onConflictDoNothing();
}
for (const role of STAFF_ROLES) {
  await db.insert(staffRole).values({ userId: adminId, role, grantedBy: "seed" }).onConflictDoNothing();
}

const defaults: Record<string, unknown> = {
  "sourcing.estimate": { minDays: 3, maxDays: 5, businessDays: true },
  "quote.expiryDays": 7,
  "checkout.reservationMinutes": 15,
  "pod.capKobo": "15000000",
  "pod.cities": ["Abuja", "Lagos", "Port Harcourt"],
  "credit.defaultDueBasis": "invoice_date",
  "tax.booksBasisPoints": 0,
  "invoicing.provider": "payvidence_manual",
  "pod.enabled": true,
  "payments.testEnabled": !isProd,
  "payments.manualTransferEnabled": true,
  "checkout.manualTransferHoldHours": 24,
};
for (const [key, value] of Object.entries(defaults)) {
  await db.insert(settings).values({ key, value: value as object, updatedBy: "seed" }).onConflictDoNothing();
}

const profile = process.env.SEED_PROFILE ?? (isProd ? "base" : "demo");
if (profile === "demo") {
  const r = await seedDemoCatalogue(db);
  console.log(r.skipped ? "demo catalogue already present" : `seeded demo catalogue: ${r.editions} editions`);
  const s = await seedDemoSchools(db);
  console.log(s.skipped ? "demo schools already present" : "seeded demo schools: Greenfield Academy (Amaka), Sunrise Montessori");
}

await close();
console.log(`seeded admin ${adminEmail} with roles: ${STAFF_ROLES.join(", ")}`);
