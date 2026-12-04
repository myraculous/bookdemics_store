/** Organisations, memberships, invitations, terms (DATA_MODEL §4). O = organisation-owned. */
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const ORG_STATUSES = ["pending", "active", "suspended"] as const;
export const SCHOOL_ROLES = ["buyer", "approver", "org_admin"] as const;
export type SchoolRole = (typeof SCHOOL_ROLES)[number];
export const MEMBERSHIP_STATUSES = ["invited", "pending_approval", "active", "removed"] as const;

export const organisation = pgTable(
  "organisation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    type: text("type", { enum: ["school"] }).notNull().default("school"),
    status: text("status", { enum: ORG_STATUSES }).notNull().default("pending"),
    schoolLevels: text("school_levels").array().notNull().default(sql`'{}'::text[]`),
    phone: text("phone"),
    email: text("email"),
    address: jsonb("address"),
    city: text("city"),
    podEligible: boolean("pod_eligible").notNull().default(false),
    couponEligible: boolean("coupon_eligible").notNull().default(false),
    orgDiscountBp: integer("org_discount_bp").notNull().default(0),
    firstTouch: jsonb("first_touch"),
    referredByOrganisationId: uuid("referred_by_organisation_id"),
    createdByType: text("created_by_type", { enum: ["school", "staff"] }).notNull(),
    createdBy: text("created_by"),
    approvedBy: text("approved_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("organisation_name_idx").on(t.name), check("org_discount_range", sql`${t.orgDiscountBp} BETWEEN 0 AND 5000`)],
);

export const membership = pgTable(
  "membership",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organisationId: uuid("organisation_id").notNull().references(() => organisation.id),
    userId: text("user_id").notNull(),
    roles: text("roles").array().notNull(),
    status: text("status", { enum: MEMBERSHIP_STATUSES }).notNull().default("active"),
    jobTitle: text("job_title"),
    verifiedBy: text("verified_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("membership_user_org_uq").on(t.userId, t.organisationId), index("membership_org_idx").on(t.organisationId)],
);

export const INVITATION_STATUSES = ["active", "accepted", "revoked", "expired"] as const;

/** INV-RULE-14: one organisation, one accepting user; token stored only as a hash. */
export const invitation = pgTable(
  "invitation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organisationId: uuid("organisation_id").notNull().references(() => organisation.id),
    requestId: uuid("request_id"),
    contactName: text("contact_name").notNull(),
    phone: text("phone"),
    email: text("email"),
    roles: text("roles").array().notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    status: text("status", { enum: INVITATION_STATUSES }).notNull().default("active"),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    acceptedByUserId: text("accepted_by_user_id"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    createdByStaffId: text("created_by_staff_id"),
    intakeSource: text("intake_source").notNull().default("whatsapp"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("invitation_org_idx").on(t.organisationId),
    check("invitation_contact", sql`${t.phone} IS NOT NULL OR ${t.email} IS NOT NULL`),
    check("invitation_accept_consistent", sql`(${t.status} = 'accepted') = (${t.acceptedByUserId} IS NOT NULL)`),
  ],
);

export const term = pgTable("term", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on").notNull(),
});
