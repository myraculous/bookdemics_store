/**
 * Server-side file intake (SEC-004, ADR-003): check extension, size and content bytes,
 * store under a random key, record a clean attachment. Filenames are display-only.
 */
import { checkDeclaredUpload, sniffMatches, UPLOAD_LIMITS, type UploadKind } from "@bookdemics/core";
import { DomainError, getDb, schema, type DbOrTx } from "@bookdemics/db";
import { createHash, randomUUID } from "node:crypto";
import { putObject } from "./storage";

const REASON: Record<string, string> = {
  type_not_allowed: "That file type isn't accepted. Use Excel (.xlsx), CSV, Word (.docx), PDF, a photo (JPG/PNG) or a voice note.",
  empty: "That file is empty.",
  content_mismatch: "That file isn't what its name says. Save it again in the right format and retry.",
};

export async function storeUpload(
  file: File,
  input: { userId: string; organisationId?: string | null; allowed?: UploadKind[] },
  db: DbOrTx = getDb(),
) {
  const check = checkDeclaredUpload(file.name, file.size);
  if (!check.ok) {
    if (check.reason === "too_large") {
      const spec = checkDeclaredUpload(file.name, 1);
      const mb = spec.ok ? Math.round(UPLOAD_LIMITS[spec.kind] / 1024 / 1024) : 20;
      throw new DomainError("too_large", `That file is too large. The limit is ${mb} MB.`);
    }
    throw new DomainError(check.reason, REASON[check.reason] ?? "That file can't be uploaded.");
  }
  if (input.allowed && !input.allowed.includes(check.kind)) throw new DomainError("type_not_allowed", REASON.type_not_allowed!);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!sniffMatches(file.name, bytes.slice(0, 64))) throw new DomainError("content_mismatch", REASON.content_mismatch!);
  const storageKey = `uploads/${randomUUID()}`;
  await putObject(storageKey, bytes, check.mime);
  const [row] = await db
    .insert(schema.attachment)
    .values({
      storageKey,
      organisationId: input.organisationId ?? null,
      filename: file.name.slice(0, 200),
      mime: check.mime,
      bytes: bytes.byteLength,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      kind: check.kind,
      status: "clean",
      uploadedBy: input.userId,
      finalisedAt: new Date(),
    })
    .returning();
  return { attachment: row!, bytes };
}
