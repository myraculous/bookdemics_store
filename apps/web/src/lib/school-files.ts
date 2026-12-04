/** Server-only helpers for school file pages (never exported as server actions). */
import { getDb, inspectSpreadsheet, NotFoundError, schema } from "@bookdemics/db";
import { and, eq } from "drizzle-orm";
import { getObject } from "./storage";

/** Callers must already have resolved the request through the user's membership. */
export async function inspectForMapping(organisationId: string, requestId: string, attachmentId: string, sheet?: string) {
  const [a] = await getDb()
    .select()
    .from(schema.attachment)
    .where(and(eq(schema.attachment.id, attachmentId), eq(schema.attachment.organisationId, organisationId), eq(schema.attachment.ownerId, requestId)));
  if (!a) throw new NotFoundError();
  return { attachment: a, ...(await inspectSpreadsheet(await getObject(a.storageKey), a.filename, sheet)) };
}
