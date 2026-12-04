/**
 * Permission check for private attachments (SEC-002, SEC-003).
 * SL-0: staff may read any attachment; the uploader may read their own.
 * SL-2 adds organisation membership checks for school-owned files.
 */
import { getDb, schema } from "@bookdemics/db";
import { eq } from "drizzle-orm";
import { staffRolesFor } from "./authz";

export async function canReadAttachment(userId: string | null, attachmentId: string) {
  if (!userId || !/^[0-9a-f-]{36}$/i.test(attachmentId)) return null;
  const [row] = await getDb().select().from(schema.attachment).where(eq(schema.attachment.id, attachmentId));
  if (!row || row.status !== "clean") return null;
  if (row.uploadedBy === userId) return row;
  const roles = await staffRolesFor(userId);
  if (roles.length > 0) return row;
  return null;
}
