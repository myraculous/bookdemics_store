/**
 * Catalogue and stock import (STF-005, ADR-005): stage → preview → commit.
 * Idempotent: the same file can't be staged twice (unique sha256), commit locks the
 * batch and moves staged → committed once, and stock receipts carry per-row keys.
 */
import { normaliseIsbn, parseCsv, parseNaira } from "@bookdemics/core";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { Db } from "../client";
import { emitServerEvent, writeAudit } from "../outbox";
import {
  CATEGORIES,
  curriculum,
  edition,
  editionClass,
  editionCurriculum,
  editionSubject,
  FORMATS,
  importBatch,
  importRow,
  publisher,
  schoolClass,
  subject,
  title,
} from "../schema";
import { DomainError } from "./errors";
import * as inventory from "./inventory";

export const CATALOGUE_TEMPLATE_HEADERS = [
  "sku",
  "isbn13",
  "title",
  "authors",
  "edition_label",
  "format",
  "publisher",
  "year",
  "price_naira",
  "category",
  "classes",
  "subjects",
  "curricula",
  "receive_qty",
] as const;

export const CATALOGUE_TEMPLATE_EXAMPLE = [
  "BD-900001",
  "978-0-00-000900-5",
  "Sample Science for JSS 1",
  "Adaeze Obi; Musa Bello",
  "2nd ed.",
  "paperback",
  "Savannah Press",
  "2024",
  "4500",
  "textbook",
  "JSS 1",
  "Basic Science",
  "NERDC (UBE); BECE",
  "20",
];

interface ParsedRow {
  sku: string;
  isbn13: string | null;
  title: string;
  authors: string[];
  editionLabel: string;
  format: (typeof FORMATS)[number];
  publisher: string;
  year: number | null;
  priceKobo: string;
  category: (typeof CATEGORIES)[number];
  classIds: string[];
  subjectIds: string[];
  curriculumIds: string[];
  receiveQty: number;
}

const split = (s: string | undefined) => (s ?? "").split(/[;|]/).map((x) => x.trim()).filter(Boolean);
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

export async function stageCatalogueImport(db: Db, input: { filename: string; text: string; actorId: string }) {
  const sha = createHash("sha256").update(input.text).digest("hex");
  const mappingHash = "template-v1";
  const [existing] = await db
    .select()
    .from(importBatch)
    .where(and(eq(importBatch.targetType, "catalogue"), eq(importBatch.targetId, "catalogue"), eq(importBatch.fileSha256, sha), ne(importBatch.status, "discarded")));
  if (existing) return { batchId: existing.id, duplicate: true };

  const rows = parseCsv(input.text);
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const missing = CATALOGUE_TEMPLATE_HEADERS.filter((h) => !header.includes(h) && !["isbn13", "classes", "subjects", "curricula", "receive_qty", "year", "format"].includes(h));
  if (missing.length) throw new DomainError("bad_header", `Missing columns: ${missing.join(", ")}. Download the template to see the expected columns.`);
  if (rows.length > 5001) throw new DomainError("too_many_rows", "Import up to 5,000 rows at a time.");

  const [classes, subjects, curricula] = await Promise.all([db.select().from(schoolClass), db.select().from(subject), db.select().from(curriculum)]);
  const byName = <T extends { id: string; name: string }>(list: T[]) => new Map(list.map((x) => [x.name.toLowerCase(), x.id]));
  const classMap = byName(classes);
  const subjectMap = byName(subjects);
  const curMap = byName(curricula);

  const seenSkus = new Map<string, number>();
  const seenIsbns = new Map<string, number>();
  const staged = rows.slice(1).map((r, i) => {
    const rowNumber = i + 2;
    const raw = Object.fromEntries(header.map((h, j) => [h, (r[j] ?? "").trim()]));
    const errors: string[] = [];
    const warnings: string[] = [];
    const sku = raw.sku ?? "";
    if (!/^[A-Za-z0-9-]{3,40}$/.test(sku)) errors.push("SKU is required (letters, numbers, dashes)");
    if (seenSkus.has(sku)) errors.push(`Same SKU as row ${seenSkus.get(sku)}`);
    seenSkus.set(sku, rowNumber);
    let isbn13: string | null = null;
    if (raw.isbn13) {
      isbn13 = normaliseIsbn(raw.isbn13);
      if (!isbn13) errors.push("ISBN check digit is wrong");
      else if (seenIsbns.has(isbn13)) errors.push(`Same ISBN as row ${seenIsbns.get(isbn13)}`);
      else seenIsbns.set(isbn13, rowNumber);
    } else warnings.push("No ISBN (allowed)");
    if (!raw.title) errors.push("Title is required");
    if (!raw.edition_label) errors.push("Edition is required");
    if (!raw.publisher) errors.push("Publisher is required");
    let priceKobo = "0";
    try {
      const p = parseNaira(raw.price_naira ?? "");
      if (p <= 0n) errors.push("Price must be above zero");
      priceKobo = p.toString();
    } catch {
      errors.push("Price must be a naira amount, for example 4500");
    }
    const category = (raw.category ?? "").toLowerCase().replace(/\s+/g, "_");
    if (!(CATEGORIES as readonly string[]).includes(category)) errors.push(`Category must be one of ${CATEGORIES.join(", ")}`);
    const format = ((raw.format || "paperback").toLowerCase() as ParsedRow["format"]);
    if (!(FORMATS as readonly string[]).includes(format)) errors.push(`Format must be one of ${FORMATS.join(", ")}`);
    const year = raw.year ? Number(raw.year) : null;
    if (year !== null && (!Number.isInteger(year) || year < 1900 || year > 2100)) errors.push("Year must be a 4-digit year");
    const lookup = (names: string[], map: Map<string, string>, label: string) =>
      names.flatMap((n) => {
        const id = map.get(n.toLowerCase());
        if (!id) errors.push(`Unknown ${label}: ${n}`);
        return id ? [id] : [];
      });
    const receiveQty = raw.receive_qty ? Number(raw.receive_qty) : 0;
    if (!Number.isInteger(receiveQty) || receiveQty < 0 || receiveQty > 100_000) errors.push("receive_qty must be a whole number, 0 or more");
    const parsed: ParsedRow = {
      sku,
      isbn13,
      title: raw.title ?? "",
      authors: split(raw.authors),
      editionLabel: raw.edition_label ?? "",
      format,
      publisher: raw.publisher ?? "",
      year,
      priceKobo,
      category: category as ParsedRow["category"],
      classIds: lookup(split(raw.classes), classMap, "class"),
      subjectIds: lookup(split(raw.subjects), subjectMap, "subject"),
      curriculumIds: lookup(split(raw.curricula), curMap, "curriculum"),
      receiveQty,
    };
    return { rowNumber, raw, parsed, errors, warnings };
  });

  // ISBNs that already belong to a different SKU
  const isbns = staged.flatMap((s) => (s.parsed.isbn13 ? [s.parsed.isbn13] : []));
  if (isbns.length) {
    const taken = await db.select({ isbn13: edition.isbn13, sku: edition.sku }).from(edition).where(inArray(edition.isbn13, isbns));
    for (const s of staged) {
      const t = taken.find((x) => x.isbn13 === s.parsed.isbn13);
      if (t && t.sku !== s.parsed.sku) s.errors.push(`ISBN already used by SKU ${t.sku}`);
    }
  }

  return db.transaction(async (tx) => {
    const [batch] = await tx
      .insert(importBatch)
      .values({
        targetType: "catalogue",
        targetId: "catalogue",
        fileSha256: sha,
        mappingHash,
        filename: input.filename.slice(0, 200),
        rowsTotal: staged.length,
        rowsValid: staged.filter((s) => s.errors.length === 0).length,
        rowsError: staged.filter((s) => s.errors.length > 0).length,
        createdBy: input.actorId,
      })
      .onConflictDoNothing()
      .returning();
    if (!batch) {
      const [again] = await tx.select().from(importBatch).where(and(eq(importBatch.fileSha256, sha), ne(importBatch.status, "discarded")));
      return { batchId: again!.id, duplicate: true };
    }
    if (staged.length) {
      await tx.insert(importRow).values(
        staged.map((s) => ({ batchId: batch.id, rowNumber: s.rowNumber, raw: s.raw, parsed: s.parsed, errors: s.errors, warnings: s.warnings })),
      );
    }
    return { batchId: batch.id, duplicate: false };
  });
}

export async function importPreview(db: Db, batchId: string) {
  const [batch] = await db.select().from(importBatch).where(eq(importBatch.id, batchId));
  if (!batch) return null;
  const rows = await db.select().from(importRow).where(eq(importRow.batchId, batchId)).orderBy(asc(importRow.rowNumber));
  return { batch, rows };
}

/** Commit valid rows. Rows with errors are skipped and reported (partial success). */
export async function commitCatalogueImport(db: Db, batchId: string, actorId: string) {
  return db.transaction(async (tx) => {
    const [batch] = await tx.select().from(importBatch).where(eq(importBatch.id, batchId)).for("update");
    if (!batch) throw new DomainError("not_found", "Import not found");
    if (batch.status === "committed") return { created: 0, updated: 0, received: 0, skipped: 0, alreadyCommitted: true };
    if (batch.status !== "staged") throw new DomainError("invalid_state", `This import is ${batch.status}`);
    const rows = await tx.select().from(importRow).where(eq(importRow.batchId, batchId)).orderBy(asc(importRow.rowNumber));
    let created = 0;
    let updated = 0;
    let received = 0;
    let skipped = 0;
    for (const r of rows) {
      if (r.errors.length) {
        skipped++;
        continue;
      }
      const p = r.parsed as ParsedRow;
      let [pub] = await tx.select().from(publisher).where(eq(publisher.name, p.publisher));
      if (!pub) [pub] = await tx.insert(publisher).values({ name: p.publisher, slug: `${slugify(p.publisher)}-${p.sku.toLowerCase()}`.slice(0, 80) }).onConflictDoNothing().returning();
      pub ??= (await tx.select().from(publisher).where(eq(publisher.name, p.publisher)))[0]!;
      const [existing] = await tx.select().from(edition).where(eq(edition.sku, p.sku));
      let editionId: string;
      if (existing) {
        await tx
          .update(edition)
          .set({ isbn13: p.isbn13, editionLabel: p.editionLabel, format: p.format, publisherId: pub.id, publicationYear: p.year, priceKobo: BigInt(p.priceKobo), updatedAt: new Date() })
          .where(eq(edition.id, existing.id));
        if (existing.priceKobo !== BigInt(p.priceKobo)) {
          await writeAudit(tx, { actorId, action: "edition.price_changed", entityType: "edition", entityId: existing.id, before: { priceKobo: existing.priceKobo.toString() }, after: { priceKobo: p.priceKobo, importId: batchId } });
        }
        editionId = existing.id;
        updated++;
      } else {
        const tSlug = slugify(p.title);
        let [t] = await tx.select().from(title).where(eq(title.slug, tSlug));
        if (!t) [t] = await tx.insert(title).values({ slug: tSlug, name: p.title, authors: p.authors, category: p.category }).returning();
        const eSlug = `${tSlug}-${slugify(p.editionLabel)}-${p.year ?? "n"}-${p.sku.toLowerCase()}`;
        const [e] = await tx
          .insert(edition)
          .values({ titleId: t!.id, sku: p.sku, slug: eSlug, isbn13: p.isbn13, editionLabel: p.editionLabel, format: p.format, publisherId: pub.id, publicationYear: p.year, priceKobo: BigInt(p.priceKobo) })
          .returning();
        editionId = e!.id;
        created++;
      }
      for (const id of p.classIds) await tx.insert(editionClass).values({ editionId, classId: id }).onConflictDoNothing();
      for (const id of p.subjectIds) await tx.insert(editionSubject).values({ editionId, subjectId: id }).onConflictDoNothing();
      for (const id of p.curriculumIds) await tx.insert(editionCurriculum).values({ editionId, curriculumId: id }).onConflictDoNothing();
      if (p.receiveQty > 0) {
        const res = await inventory.adjustOnHand(tx, {
          editionId,
          delta: p.receiveQty,
          type: "import",
          reasonCode: "catalogue_import",
          actorId,
          refType: "import_batch",
          refId: batchId,
          idempotencyKey: `import:${batchId}:${r.rowNumber}`,
        });
        if (res.applied) received += p.receiveQty;
      }
      await tx.update(importRow).set({ result: existing ? "updated" : "created" }).where(eq(importRow.id, r.id));
    }
    await tx.update(importBatch).set({ status: "committed", committedAt: new Date() }).where(eq(importBatch.id, batchId));
    await emitServerEvent(tx, {
      name: "import_completed",
      eventId: `import_completed:${batchId}`,
      userId: actorId,
      channel: "staff",
      props: { import_id: batchId, file_type: "csv", rows_total: rows.length, rows_valid: rows.length - skipped, rows_flagged: skipped },
    });
    return { created, updated, received, skipped, alreadyCommitted: false };
  });
}

export async function discardImport(db: Db, batchId: string) {
  await db.update(importBatch).set({ status: "discarded" }).where(and(eq(importBatch.id, batchId), eq(importBatch.status, "staged")));
}
