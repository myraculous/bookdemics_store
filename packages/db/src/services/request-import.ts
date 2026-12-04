/**
 * Booklist file import into a request (INT-005, INT-007…009, INV-RULE-05).
 * stage → buyer fixes rows / chooses editions / resolves repeats → commit (idempotent).
 * Re-uploading the same file with the same mapping finds the earlier batch instead of adding lines.
 */
import {
  detectMapping,
  lineFromRow,
  parseBooklistText,
  parseCsv,
  repeatKey,
  type ColumnMapping,
  type ParsedBooklistLine,
} from "@bookdemics/core";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { createHash } from "node:crypto";
import type { Db } from "../client";
import { emitServerEvent } from "../outbox";
import { importBatch, importRow, request } from "../schema";
import { DomainError, NotFoundError } from "./errors";
import { matchLine, type MatchResult } from "./matcher";
import { addLines, SCHOOL_EDITABLE, STAFF_EDITABLE } from "./requests";

export interface SheetData {
  name: string;
  rows: string[][];
}

/** Read a spreadsheet (XLSX or CSV) into plain string rows. */
export async function readSpreadsheet(bytes: Uint8Array, filename: string): Promise<SheetData[]> {
  if (/\.csv$/i.test(filename)) return [{ name: "CSV", rows: parseCsv(new TextDecoder().decode(bytes).replace(/^﻿/, "")) }];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
  return wb.worksheets.map((ws) => {
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cells[col - 1] = (cell.text ?? "").toString().trim();
      });
      rows.push(Array.from(cells, (c) => c ?? ""));
    });
    return { name: ws.name, rows };
  });
}

/** DOCX → text lines; table rows become "cell | cell | cell" so the text parser reads them (SC-SCH-04). */
export async function docxToText(bytes: Uint8Array): Promise<string> {
  const { value: html } = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
  const strip = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
  const out: string[] = [];
  const re = /<table[\s\S]*?<\/table>|<(p|li|h\d)[^>]*>([\s\S]*?)<\/\1>/g;
  for (const m of html.matchAll(re)) {
    if (m[0].startsWith("<table")) {
      for (const tr of m[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
        const cells = [...tr[1]!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => strip(c[1]!));
        if (cells.some(Boolean)) out.push(cells.join(" | "));
      }
    } else {
      const t = strip(m[2]!);
      if (t) out.push(t);
    }
  }
  return out.join("\n");
}

type RowParsed = ParsedBooklistLine & { match: MatchResult; chosenEditionId: string | null; askSource: boolean; keepRepeat: boolean; fixedQty?: number | null };

function rowIssues(p: RowParsed) {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!p.title) errors.push("missing_title");
  if (!p.fixedQty) {
    if (p.qtyInvalid !== null) errors.push("invalid_qty");
    else if (p.qty === null) errors.push("missing_qty");
  }
  if (!p.chosenEditionId && !p.askSource) {
    if (p.match.status === "ambiguous") warnings.push("choose_edition");
    else if (p.match.status === "needs_review" || p.match.status === "unmatched") warnings.push("unknown_title");
    else if (p.match.status === "suggested") warnings.push("check_match");
  }
  return { errors, warnings };
}

async function applyRepeatWarnings(db: Db, batchId: string) {
  const rows = await db.select().from(importRow).where(eq(importRow.batchId, batchId));
  const groups = new Map<string, string[]>();
  for (const r of rows) {
    if (r.resolution === "skip") continue;
    const p = r.parsed as RowParsed;
    const key = p.chosenEditionId ? `${p.section ?? ""}::ed:${p.chosenEditionId}` : repeatKey(p.section, p.title, p.isbn);
    groups.set(key, [...(groups.get(key) ?? []), r.id]);
  }
  for (const r of rows) {
    const p = r.parsed as RowParsed;
    const { errors, warnings } = rowIssues(p);
    const key = p.chosenEditionId ? `${p.section ?? ""}::ed:${p.chosenEditionId}` : repeatKey(p.section, p.title, p.isbn);
    if (r.resolution !== "skip" && (groups.get(key)?.length ?? 0) > 1 && !p.keepRepeat) warnings.push("possible_repeat");
    await db.update(importRow).set({ errors, warnings }).where(eq(importRow.id, r.id));
  }
}

export interface StageInput {
  requestId: string;
  attachmentId: string;
  filename: string;
  bytes: Uint8Array;
  kind: "spreadsheet" | "document";
  sheet?: string | null;
  headerRow?: number | null;
  mapping?: ColumnMapping | null;
  defaultSection?: string | null;
  actorId: string;
}

/** Inspect a spreadsheet without staging: sheet names, detected header and mapping (S-SCH-05 step 1–2). */
export async function inspectSpreadsheet(bytes: Uint8Array, filename: string, sheet?: string | null) {
  const sheets = await readSpreadsheet(bytes, filename);
  const chosen = sheets.find((s) => s.name === sheet) ?? sheets[0];
  if (!chosen) throw new DomainError("empty_file", "This file has no sheets with data");
  const detected = detectMapping(chosen.rows);
  return { sheets: sheets.map((s) => ({ name: s.name, rows: s.rows.length })), sheet: chosen.name, preview: chosen.rows.slice(0, 8), ...detected };
}

export async function stageRequestImport(db: Db, input: StageInput) {
  const [r] = await db.select().from(request).where(eq(request.id, input.requestId));
  if (!r) throw new NotFoundError();
  let lines: ParsedBooklistLine[];
  let sheetName: string | null = null;
  let headerRow: number | null = null;
  let mapping: ColumnMapping | null = null;
  if (input.kind === "spreadsheet") {
    const sheets = await readSpreadsheet(input.bytes, input.filename);
    const s = sheets.find((x) => x.name === input.sheet) ?? sheets[0];
    if (!s || !s.rows.length) throw new DomainError("empty_file", "We couldn't find any rows in this file");
    const detected = detectMapping(s.rows);
    sheetName = s.name;
    headerRow = input.headerRow === undefined ? detected.headerRow : input.headerRow;
    mapping = input.mapping ?? detected.mapping;
    if (mapping.title === undefined) throw new DomainError("mapping_title", "Choose which column holds the book title");
    const defaultSection = input.defaultSection ?? (/^(jss|ss|pry|primary|nursery|basic)\s*\d/i.test(s.name) ? s.name : null);
    lines = s.rows
      .slice(headerRow === null ? 0 : headerRow + 1)
      .map((row) => lineFromRow(row, mapping!, defaultSection))
      .filter((l): l is ParsedBooklistLine => !!l && (!!l.title || l.qty !== null));
  } else {
    const text = /\.docx$/i.test(input.filename) ? await docxToText(input.bytes) : new TextDecoder().decode(input.bytes);
    lines = parseBooklistText(text, input.defaultSection ?? null).lines;
  }
  if (lines.length === 0) throw new DomainError("no_lines", "We couldn't find any books in this file. Check the sheet and columns, or paste the list instead.");
  if (lines.length > 2000) throw new DomainError("too_many_rows", "Upload up to 2,000 books at a time");

  const sha = createHash("sha256").update(input.bytes).digest("hex");
  const mappingHash = createHash("sha256").update(JSON.stringify({ sheetName, headerRow, mapping, d: input.defaultSection ?? null })).digest("hex").slice(0, 16);
  const [existing] = await db
    .select()
    .from(importBatch)
    .where(and(eq(importBatch.targetType, "request"), eq(importBatch.targetId, r.id), eq(importBatch.fileSha256, sha), eq(importBatch.mappingHash, mappingHash), ne(importBatch.status, "discarded")));
  if (existing) return { batchId: existing.id, duplicate: true, status: existing.status };

  const parsed: RowParsed[] = [];
  for (const l of lines) {
    const match = l.title ? await matchLine(db, { title: l.title, author: l.author, isbn: l.isbn, edition: l.edition, publisher: l.publisher }) : { status: "needs_review" as const, editionId: null, candidates: [] };
    parsed.push({ ...l, match, chosenEditionId: match.status === "matched" ? match.editionId : null, askSource: false, keepRepeat: false });
  }
  const batchId = await db.transaction(async (tx) => {
    const [b] = await tx
      .insert(importBatch)
      .values({
        targetType: "request",
        targetId: r.id,
        attachmentId: input.attachmentId,
        fileSha256: sha,
        mappingHash,
        filename: input.filename.slice(0, 200),
        sheet: sheetName,
        headerRow,
        mapping,
        rowsTotal: parsed.length,
        createdBy: input.actorId,
      })
      .onConflictDoNothing()
      .returning();
    if (!b) return null;
    await tx.insert(importRow).values(parsed.map((p, i) => ({ batchId: b.id, rowNumber: i + 1, raw: { text: p.raw }, parsed: p, ...rowIssues(p) })));
    return b.id;
  });
  if (!batchId) {
    const [again] = await db.select().from(importBatch).where(and(eq(importBatch.targetId, r.id), eq(importBatch.fileSha256, sha), eq(importBatch.mappingHash, mappingHash), ne(importBatch.status, "discarded")));
    return { batchId: again!.id, duplicate: true, status: again!.status };
  }
  await applyRepeatWarnings(db, batchId);
  const rows = await db.select().from(importRow).where(eq(importRow.batchId, batchId));
  await db
    .update(importBatch)
    .set({ rowsValid: rows.filter((x) => !x.errors.length && !x.warnings.length).length, rowsError: rows.filter((x) => x.errors.length || x.warnings.length).length })
    .where(eq(importBatch.id, batchId));
  return { batchId, duplicate: false, status: "staged" as const };
}

export async function requestImportPreview(db: Db, batchId: string, requestId: string) {
  const [batch] = await db.select().from(importBatch).where(and(eq(importBatch.id, batchId), eq(importBatch.targetType, "request"), eq(importBatch.targetId, requestId)));
  if (!batch) throw new NotFoundError();
  const rows = await db.select().from(importRow).where(eq(importRow.batchId, batchId)).orderBy(asc(importRow.rowNumber));
  return { batch, rows: rows.map((r) => ({ ...r, parsed: r.parsed as RowParsed })) };
}

/** Buyer fixes a row in the preview: quantity, edition choice, ask to source, keep repeat, skip. */
export async function updateImportRow(
  db: Db,
  input: { batchId: string; requestId: string; rowId: string; qty?: number; editionId?: string | null; askSource?: boolean; keepRepeat?: boolean; skip?: boolean },
) {
  const [batch] = await db.select().from(importBatch).where(and(eq(importBatch.id, input.batchId), eq(importBatch.targetId, input.requestId)));
  if (!batch) throw new NotFoundError();
  if (batch.status !== "staged") throw new DomainError("locked", "This import has already been added to your list");
  const [row] = await db.select().from(importRow).where(and(eq(importRow.id, input.rowId), eq(importRow.batchId, batch.id)));
  if (!row) throw new NotFoundError();
  const p = { ...(row.parsed as RowParsed) };
  if (input.qty !== undefined) {
    if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > 100_000) throw new DomainError("invalid_qty", "Enter a whole number from 1");
    p.fixedQty = input.qty; // the original quantity text stays as written
  }
  if (input.editionId !== undefined) {
    if (input.editionId && !p.match.candidates.includes(input.editionId)) throw new DomainError("bad_choice", "Choose one of the listed editions");
    p.chosenEditionId = input.editionId;
    p.askSource = false;
  }
  if (input.askSource) {
    p.askSource = true;
    p.chosenEditionId = null;
  }
  if (input.keepRepeat !== undefined) p.keepRepeat = input.keepRepeat;
  await db
    .update(importRow)
    .set({ parsed: p, ...(input.skip !== undefined ? { resolution: input.skip ? "skip" : "keep" } : {}) })
    .where(eq(importRow.id, row.id));
  await applyRepeatWarnings(db, batch.id);
}

/** Add the kept rows to the request. Retries return the earlier result without duplicating lines (SC-SCH-06). */
export async function commitRequestImport(db: Db, input: { batchId: string; requestId: string; actor: { id: string; type: "school" | "staff" } }) {
  const result = await db.transaction(async (tx) => {
    const [batch] = await tx.select().from(importBatch).where(and(eq(importBatch.id, input.batchId), eq(importBatch.targetId, input.requestId))).for("update");
    if (!batch) throw new NotFoundError();
    const [r] = await tx.select().from(request).where(eq(request.id, input.requestId));
    if (!r) throw new NotFoundError();
    if (batch.status === "committed") return { added: 0, alreadyCommitted: true, total: batch.rowsTotal, flagged: batch.rowsError };
    if (batch.status !== "staged") throw new DomainError("invalid_state", "This import was discarded");
    const editable = input.actor.type === "school" ? SCHOOL_EDITABLE : STAFF_EDITABLE;
    if (!editable.includes(r.status)) throw new DomainError("locked", "This request can't be changed now");
    const rows = await tx.select().from(importRow).where(eq(importRow.batchId, batch.id)).orderBy(asc(importRow.rowNumber));
    const kept = rows.filter((x) => x.resolution !== "skip");
    const blocking = kept.filter((x) => x.errors.length || x.warnings.includes("choose_edition") || x.warnings.includes("possible_repeat"));
    if (blocking.length) throw new DomainError("rows_need_attention", `${blocking.length} ${blocking.length === 1 ? "row needs" : "rows need"} your attention before adding them`);
    const added = await addLines(
      tx,
      r.id,
      kept.map((x) => {
        const p = x.parsed as RowParsed;
        return {
          raw: p.raw,
          section: p.section,
          title: p.title,
          author: p.author,
          publisher: p.publisher,
          edition: p.edition,
          isbn: p.isbn,
          qty: p.fixedQty ?? p.qty,
          origQty: p.qty,
          notes: p.qtyInvalid ? [p.notes, `Quantity as written: ${p.qtyInvalid}`].filter(Boolean).join("; ") : p.notes,
          sourceAttachmentId: batch.attachmentId,
          importRowId: x.id,
          editionId: p.chosenEditionId,
          needsReview: !p.chosenEditionId,
        };
      }),
    );
    if (kept.some((x) => (x.parsed as RowParsed).keepRepeat)) {
      await tx.execute(
        sql`update request_line set flags = array_append(array_remove(array_remove(flags,'possible_repeat'),'repeat_kept'),'repeat_kept')
          where import_row_id in (select id from import_row where batch_id = ${batch.id} and (parsed->>'keepRepeat')::boolean)`,
      );
    }
    for (const x of kept) await tx.update(importRow).set({ result: "added" }).where(eq(importRow.id, x.id));
    for (const x of rows.filter((y) => y.resolution === "skip")) await tx.update(importRow).set({ result: "skipped" }).where(eq(importRow.id, x.id));
    await tx.update(importBatch).set({ status: "committed", committedAt: new Date() }).where(eq(importBatch.id, batch.id));
    await emitServerEvent(tx, {
      name: "import_completed",
      eventId: `import_completed:${batch.id}`,
      userId: input.actor.id,
      organisationId: r.organisationId,
      channel: input.actor.type === "staff" ? "staff" : "portal",
      props: { import_id: batch.id, file_type: /\.csv$/i.test(batch.filename) ? "csv" : /\.xlsx$/i.test(batch.filename) ? "xlsx" : /\.docx$/i.test(batch.filename) ? "docx" : "text", rows_total: batch.rowsTotal, rows_valid: batch.rowsValid, rows_flagged: batch.rowsError },
    });
    return { added, alreadyCommitted: false, total: batch.rowsTotal, flagged: batch.rowsError };
  });
  return result;
}

export async function discardRequestImport(db: Db, input: { batchId: string; requestId: string }) {
  await db.update(importBatch).set({ status: "discarded" }).where(and(eq(importBatch.id, input.batchId), eq(importBatch.targetId, input.requestId), eq(importBatch.status, "staged")));
}

/**
 * Staff shortcut (S-STF-02): read a spreadsheet/Word/text file straight into request lines.
 * Problems become line flags (quantity needed, choose edition, possible repeat) that staff
 * resolve in the workspace. Same file again → nothing added (INV-RULE-05).
 */
export async function importFileAsLines(
  db: Db,
  input: { requestId: string; attachmentId: string; filename: string; bytes: Uint8Array; kind: "spreadsheet" | "document"; actorId: string },
) {
  const lines: ParsedBooklistLine[] = [];
  if (input.kind === "spreadsheet") {
    for (const s of await readSpreadsheet(input.bytes, input.filename)) {
      if (!s.rows.length) continue;
      const d = detectMapping(s.rows);
      if (d.mapping.title === undefined) continue;
      const section = /^(jss|ss|pry|primary|nursery|basic)\s*\d/i.test(s.name) ? s.name : null;
      for (const row of s.rows.slice(d.headerRow === null ? 0 : d.headerRow + 1)) {
        const l = lineFromRow(row, d.mapping, section);
        if (l && l.title) lines.push(l);
      }
    }
  } else {
    const text = /\.docx$/i.test(input.filename) ? await docxToText(input.bytes) : new TextDecoder().decode(input.bytes);
    lines.push(...parseBooklistText(text).lines);
  }
  if (!lines.length) throw new DomainError("no_lines", "No book lines found in this file. Type them in instead.");
  const sha = createHash("sha256").update(input.bytes).digest("hex");
  return db.transaction(async (tx) => {
    const [b] = await tx
      .insert(importBatch)
      .values({ targetType: "request", targetId: input.requestId, attachmentId: input.attachmentId, fileSha256: sha, mappingHash: "staff-auto", filename: input.filename.slice(0, 200), status: "committed", committedAt: new Date(), rowsTotal: lines.length, rowsValid: lines.filter((l) => l.qty).length, rowsError: lines.filter((l) => !l.qty).length, createdBy: input.actorId })
      .onConflictDoNothing()
      .returning();
    if (!b) return { added: 0, duplicate: true };
    const rows = await tx
      .insert(importRow)
      .values(lines.map((l, i) => ({ batchId: b.id, rowNumber: i + 1, raw: { text: l.raw }, parsed: l, result: "added" })))
      .returning({ id: importRow.id });
    const added = await addLines(
      tx,
      input.requestId,
      lines.map((l, i) => ({ ...l, notes: l.qtyInvalid ? [l.notes, `Quantity as written: ${l.qtyInvalid}`].filter(Boolean).join("; ") : l.notes, sourceAttachmentId: input.attachmentId, importRowId: rows[i]!.id })),
    );
    return { added, duplicate: false };
  });
}
