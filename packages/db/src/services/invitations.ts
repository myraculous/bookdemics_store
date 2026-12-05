/**
 * School invitations (INT-003/004, SEC-007, INV-RULE-14). The raw token appears only in the
 * link we hand to staff; we store its SHA-256. Accepting binds the invitation to one user via
 * a conditional update, so two people racing on one link can't both join.
 */
import { normaliseNgPhone } from "@bookdemics/core";
import { and, eq, isNull, sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../client";
import { emitServerEvent, writeAudit } from "../outbox";
import { invitation, membership, organisation, request, requestEvent, type SchoolRole } from "../schema";
import { DomainError, NotFoundError } from "./errors";

export const INVITE_TTL_DAYS = 14;
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createInvitation(
  db: Db,
  input: { organisationId: string; requestId?: string | null; contactName: string; phone?: string | null; email?: string | null; roles: SchoolRole[]; staffId: string; intakeSource?: string },
) {
  const phone = input.phone ? normaliseNgPhone(input.phone) : null;
  if (input.phone && !phone) throw new DomainError("invalid_phone", "Enter a Nigerian phone number, for example 0803 000 0000");
  if (!phone && !input.email) throw new DomainError("contact_required", "Enter the contact's email (or a WhatsApp number)");
  if (!input.contactName.trim()) throw new DomainError("name_required", "Enter the contact's name");
  if (!input.roles.length) throw new DomainError("role_required", "Choose at least one role");
  const token = randomBytes(24).toString("base64url");
  return db.transaction(async (tx) => {
    const [org] = await tx.select().from(organisation).where(eq(organisation.id, input.organisationId));
    if (!org) throw new NotFoundError();
    if (input.requestId) {
      const [r] = await tx.select({ organisationId: request.organisationId }).from(request).where(eq(request.id, input.requestId));
      if (!r || r.organisationId !== org.id) throw new NotFoundError();
    }
    const [inv] = await tx
      .insert(invitation)
      .values({
        organisationId: org.id,
        requestId: input.requestId ?? null,
        contactName: input.contactName.trim().slice(0, 100),
        phone,
        email: input.email?.trim().toLowerCase() || null,
        roles: input.roles,
        tokenHash: hash(token),
        expiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
        createdByStaffId: input.staffId,
        intakeSource: input.intakeSource ?? "whatsapp",
      })
      .returning();
    if (input.requestId) {
      await tx.insert(requestEvent).values({ requestId: input.requestId, organisationId: org.id, kind: "invite", actorId: input.staffId, actorType: "staff", body: `Invitation sent to ${inv!.contactName}` });
    }
    await writeAudit(tx, { actorId: input.staffId, action: "invitation.created", entityType: "invitation", entityId: inv!.id, after: { organisationId: org.id, roles: input.roles } });
    await emitServerEvent(tx, {
      name: "school_invite_sent",
      eventId: `school_invite_sent:${inv!.id}`,
      userId: input.staffId,
      organisationId: org.id,
      channel: "staff",
      props: { invite_id: inv!.id, intake_source: inv!.intakeSource, ...(input.requestId ? { request_id: input.requestId } : {}) },
    });
    return { invitation: inv!, token, orgName: org.name };
  });
}

export type InviteState =
  | { kind: "valid"; invitation: typeof invitation.$inferSelect; orgName: string; requestRef: string | null }
  | { kind: "accepted"; invitation: typeof invitation.$inferSelect; orgName: string; requestRef: string | null }
  | { kind: "expired" | "revoked" | "invalid" };

/** Look up a token. Records the first open (EV-school_invite_opened once). */
export async function openInvitation(db: Db, token: string, opts: { record?: boolean } = {}): Promise<InviteState> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return { kind: "invalid" };
  const [row] = await db
    .select({ inv: invitation, orgName: organisation.name, requestRef: request.ref })
    .from(invitation)
    .innerJoin(organisation, eq(organisation.id, invitation.organisationId))
    .leftJoin(request, eq(request.id, invitation.requestId))
    .where(eq(invitation.tokenHash, hash(token)));
  if (!row) return { kind: "invalid" };
  const { inv } = row;
  if (inv.status === "revoked") return { kind: "revoked" };
  if (inv.status === "accepted") return { kind: "accepted", invitation: inv, orgName: row.orgName, requestRef: row.requestRef };
  if (inv.status === "expired" || inv.expiresAt < new Date()) return { kind: "expired" };
  if (opts.record !== false && !inv.openedAt) {
    await db.transaction(async (tx) => {
      const opened = await tx.update(invitation).set({ openedAt: new Date() }).where(and(eq(invitation.id, inv.id), isNull(invitation.openedAt))).returning({ id: invitation.id });
      if (opened.length) {
        await emitServerEvent(tx, { name: "school_invite_opened", eventId: `school_invite_opened:${inv.id}`, organisationId: inv.organisationId, channel: "portal", props: { invite_id: inv.id } });
      }
    });
  }
  return { kind: "valid", invitation: inv, orgName: row.orgName, requestRef: row.requestRef };
}

/**
 * Accept for the signed-in user. Same user again → no-op (they're just signed in). Different user
 * after acceptance → rejected, and never added to the school (AC-04, SEC-007).
 */
export async function acceptInvitation(db: Db, input: { token: string; userId: string; isNewUser: boolean }) {
  return db.transaction(async (tx) => {
    const [inv] = await tx.select().from(invitation).where(eq(invitation.tokenHash, hash(input.token))).for("update");
    if (!inv || inv.status === "revoked") throw new DomainError("invite_invalid", "This invitation link isn't valid. Ask Bookdemics for a new one.");
    const [req] = inv.requestId ? await tx.select({ ref: request.ref }).from(request).where(eq(request.id, inv.requestId)) : [];
    if (inv.status === "accepted") {
      if (inv.acceptedByUserId === input.userId) return { organisationId: inv.organisationId, requestRef: req?.ref ?? null, alreadyAccepted: true };
      throw new DomainError("invite_used", "This invitation has already been used by someone else. Ask your school admin or Bookdemics to invite you.");
    }
    if (inv.expiresAt < new Date()) throw new DomainError("invite_expired", "This invitation has expired. Ask Bookdemics to send a new link.");
    const updated = await tx
      .update(invitation)
      .set({ status: "accepted", acceptedByUserId: input.userId, acceptedAt: new Date() })
      .where(and(eq(invitation.id, inv.id), eq(invitation.status, "active"), isNull(invitation.acceptedByUserId)))
      .returning({ id: invitation.id });
    if (!updated.length) throw new DomainError("invite_used", "This invitation has already been used.");
    await tx
      .insert(membership)
      .values({ organisationId: inv.organisationId, userId: input.userId, roles: inv.roles, status: "active", verifiedBy: inv.createdByStaffId })
      .onConflictDoUpdate({
        target: [membership.userId, membership.organisationId],
        set: { status: "active", roles: sql`array(select distinct unnest(${membership.roles} || excluded.roles))` },
      });
    await emitServerEvent(tx, {
      name: "school_invite_accepted",
      eventId: `school_invite_accepted:${inv.id}`,
      userId: input.userId,
      organisationId: inv.organisationId,
      channel: "portal",
      props: { invite_id: inv.id, is_new_user: input.isNewUser },
    });
    return { organisationId: inv.organisationId, requestRef: req?.ref ?? null, alreadyAccepted: false };
  });
}

export async function revokeInvitation(db: Db, input: { invitationId: string; staffId: string }) {
  await db.transaction(async (tx) => {
    const r = await tx.update(invitation).set({ status: "revoked" }).where(and(eq(invitation.id, input.invitationId), eq(invitation.status, "active"))).returning({ id: invitation.id });
    if (r.length) await writeAudit(tx, { actorId: input.staffId, action: "invitation.revoked", entityType: "invitation", entityId: input.invitationId });
  });
}

/** C-11 copyable WhatsApp message (DF-06). */
export function inviteMessage(input: { contactName: string; orgName: string; link: string; requestRef?: string | null }) {
  const first = input.contactName.trim().split(/\s+/).filter((w) => !/^(mr|mrs|ms|miss|dr|prof|rev)\.?$/i.test(w))[0] ?? input.contactName;
  const lead = /^(mr|mrs|ms|miss|dr)\.?\s/i.test(input.contactName.trim()) ? input.contactName.trim() : first;
  return input.requestRef
    ? `Hello ${lead}, we've entered your booklist for ${input.orgName}. Review and confirm it here: ${input.link} — Bookdemics`
    : `Hello ${lead}, you've been invited to order books for ${input.orgName} on Bookdemics. Sign in here: ${input.link} — Bookdemics`;
}
