/**
 * Permission check for private attachments (SEC-002, SEC-003).
 * Staff may read any attachment; the uploader may read their own; active members of the
 * owning school may read the school's files (SL-2). Anything else is a 404.
 */
import { getDb, schema, schoolMemberships } from "@bookdemics/db";
import { eq } from "drizzle-orm";
import { staffRolesFor } from "./authz";

export async function canReadAttachment(userId: string | null, attachmentId: string) {
  if (!userId || !/^[0-9a-f-]{36}$/i.test(attachmentId)) return null;
  const [row] = await getDb().select().from(schema.attachment).where(eq(schema.attachment.id, attachmentId));
  if (!row || row.status !== "clean") return null;
  if (row.uploadedBy === userId) return row;
  const roles = await staffRolesFor(userId);
  if (roles.length > 0) return row;
  if (row.organisationId) {
    const orgs = await schoolMemberships(getDb(), userId);
    if (orgs.some((o) => o.organisationId === row.organisationId)) return row;
  }
  return null;
}
