/**
 * Schools and memberships (SCH-001…003, SCH-005). Organisation isolation (INV-RULE-11, ADR-002):
 * every school-facing read goes through `orgAccess` / `schoolOrgIds`, which only return
 * organisations where the user has an active membership. Anything else is NotFound.
 */
import { normaliseNgPhone } from "@bookdemics/core";
import { and, asc, desc, eq, ilike, inArray } from "drizzle-orm";
import type { Db, DbOrTx, Tx } from "../client";
import { emitServerEvent, writeAudit } from "../outbox";
import { membership, organisation, type SchoolRole } from "../schema";
import { DomainError, NotFoundError } from "./errors";

export type OrgAccess = { organisationId: string; roles: SchoolRole[]; orgStatus: "pending" | "active" | "suspended"; orgName: string };

/** Organisations the user can act for (active membership; org pending or active). */
export async function schoolMemberships(db: DbOrTx, userId: string): Promise<OrgAccess[]> {
  const rows = await db
    .select({ organisationId: membership.organisationId, roles: membership.roles, orgStatus: organisation.status, orgName: organisation.name })
    .from(membership)
    .innerJoin(organisation, eq(organisation.id, membership.organisationId))
    .where(and(eq(membership.userId, userId), eq(membership.status, "active"), inArray(organisation.status, ["pending", "active"])))
    .orderBy(asc(organisation.name));
  return rows.map((r) => ({ ...r, roles: r.roles as SchoolRole[] }));
}

/** Throws NotFound unless the user is an active member of this organisation. */
export async function orgAccess(db: DbOrTx, userId: string, organisationId: string, needed?: SchoolRole[]): Promise<OrgAccess> {
  const all = await schoolMemberships(db, userId);
  const m = all.find((x) => x.organisationId === organisationId);
  if (!m) throw new NotFoundError();
  if (needed && !needed.some((r) => m.roles.includes(r) || m.roles.includes("org_admin")))
    throw new DomainError("forbidden_role", "Your role in this school can't do this. Ask your school admin.");
  return m;
}

export interface SchoolInput {
  name: string;
  city: string;
  schoolLevels: string[];
  phone?: string | null;
  email?: string | null;
  addressLine?: string | null;
  area?: string | null;
}

function cleanSchool(input: SchoolInput) {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 3) throw new DomainError("invalid_name", "Enter the school's name");
  const phone = input.phone ? normaliseNgPhone(input.phone) : null;
  if (input.phone && !phone) throw new DomainError("invalid_phone", "Enter a Nigerian phone number, for example 0803 000 0000");
  return {
    name,
    city: input.city.trim(),
    schoolLevels: input.schoolLevels,
    phone,
    email: input.email?.trim() || null,
    address: { line1: input.addressLine?.trim() || null, area: input.area?.trim() || null, city: input.city.trim() },
  };
}

/** SC-SCH-01: a school contact registers; org stays pending until staff approve, but they can draft requests. */
export async function registerSchool(db: Db, input: SchoolInput & { userId: string; jobTitle?: string | null; attribution?: object | null }) {
  const values = cleanSchool(input);
  return db.transaction(async (tx) => {
    const existing = await schoolMemberships(tx, input.userId);
    if (existing.length) return { organisationId: existing[0]!.organisationId, created: false };
    const [org] = await tx
      .insert(organisation)
      .values({ ...values, status: "pending", createdByType: "school", createdBy: input.userId, firstTouch: input.attribution ?? null })
      .returning();
    await tx.insert(membership).values({ organisationId: org!.id, userId: input.userId, roles: ["org_admin", "buyer", "approver"], status: "active", jobTitle: input.jobTitle ?? null });
    await emitServerEvent(tx, {
      name: "school_registered",
      eventId: `school_registered:${org!.id}`,
      userId: input.userId,
      organisationId: org!.id,
      channel: "portal",
      props: { created_by: "school" },
      attribution: input.attribution ?? undefined,
    });
    return { organisationId: org!.id, created: true };
  });
}

/** Staff create a school during WhatsApp/phone intake (S-STF-02). Active straight away (staff vouched for it). */
export async function createSchoolByStaff(tx: Tx, input: SchoolInput & { staffId: string }) {
  const values = cleanSchool(input);
  const [org] = await tx
    .insert(organisation)
    .values({ ...values, status: "active", createdByType: "staff", createdBy: input.staffId, approvedBy: input.staffId, approvedAt: new Date() })
    .returning();
  await writeAudit(tx, { actorId: input.staffId, action: "organisation.created", entityType: "organisation", entityId: org!.id, after: { name: values.name } });
  await emitServerEvent(tx, {
    name: "school_registered",
    eventId: `school_registered:${org!.id}`,
    userId: input.staffId,
    organisationId: org!.id,
    channel: "staff",
    props: { created_by: "staff" },
  });
  return org!;
}

export async function setOrganisationStatus(db: Db, input: { organisationId: string; status: "active" | "suspended"; staffId: string }) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(organisation).where(eq(organisation.id, input.organisationId)).for("update");
    if (!before) throw new NotFoundError();
    if (before.status === input.status) return;
    await tx
      .update(organisation)
      .set({ status: input.status, updatedAt: new Date(), ...(input.status === "active" ? { approvedBy: input.staffId, approvedAt: new Date() } : {}) })
      .where(eq(organisation.id, before.id));
    await writeAudit(tx, { actorId: input.staffId, action: `organisation.${input.status}`, entityType: "organisation", entityId: before.id, before: { status: before.status }, after: { status: input.status } });
  });
}

export async function findSchools(db: DbOrTx, q: string, limit = 20) {
  const term = q.trim();
  return db
    .select()
    .from(organisation)
    .where(term ? ilike(organisation.name, `%${term}%`) : undefined)
    .orderBy(desc(organisation.updatedAt))
    .limit(limit);
}
