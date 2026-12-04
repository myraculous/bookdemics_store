/**
 * School requests (INT-001…012, SCH-*, STF-003/004). Original lines are immutable; every change
 * to a current value is recorded in request_line_change with who, why and the source (incl.
 * voice notes). School-facing reads never touch internal_note (SC-SCH-08).
 */
import { repeatKey, type ParsedBooklistLine } from "@bookdemics/core";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db, DbOrTx, Tx } from "../client";
import { emitServerEvent, writeAudit } from "../outbox";
import {
  attachment,
  internalNote,
  invitation,
  organisation,
  request,
  requestEvent,
  requestLine,
  requestLineChange,
  requestSection,
  whatsappFallback,
  type IntakeSource,
  type RequestStatus,
} from "../schema";
import { editionsByIds, type EditionCard } from "./catalogue";
import { DomainError, InvalidTransitionError, NotFoundError } from "./errors";
import { matchLine } from "./matcher";
import { newRequestRef } from "./refs";
import { orgAccess } from "./schools";

type Actor = { id: string | null; type: "school" | "staff" | "system" };

const TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  draft: ["submitted", "in_review", "cancelled"],
  submitted: ["in_review", "needs_clarification", "confirmed", "cancelled"],
  in_review: ["needs_clarification", "awaiting_school_confirmation", "confirmed", "cancelled"],
  needs_clarification: ["in_review", "cancelled"],
  awaiting_school_confirmation: ["confirmed", "in_review", "needs_clarification", "cancelled"],
  confirmed: ["in_review", "partially_quoted", "quoted", "cancelled"],
  partially_quoted: ["quoted", "in_review", "closed", "cancelled"],
  quoted: ["closed", "in_review", "cancelled"],
  closed: [],
  cancelled: [],
};

export const SCHOOL_EDITABLE: RequestStatus[] = ["draft", "needs_clarification", "awaiting_school_confirmation", "confirmed"];
export const STAFF_EDITABLE: RequestStatus[] = ["draft", "submitted", "in_review", "needs_clarification", "awaiting_school_confirmation", "confirmed"];

async function lockRequest(tx: Tx, id: string) {
  const [r] = await tx.select().from(request).where(eq(request.id, id)).for("update");
  if (!r) throw new NotFoundError();
  return r;
}

async function moveStatus(tx: Tx, r: { id: string; organisationId: string; status: RequestStatus }, to: RequestStatus, actor: Actor, body?: string) {
  if (r.status === to) return false;
  if (!TRANSITIONS[r.status].includes(to)) throw new InvalidTransitionError("Request", r.status, to);
  await tx
    .update(request)
    .set({
      status: to,
      updatedAt: new Date(),
      ...(to === "submitted" ? { submittedAt: new Date() } : {}),
      ...(to === "confirmed" ? { confirmedAt: new Date() } : {}),
    })
    .where(eq(request.id, r.id));
  await tx.insert(requestEvent).values({ requestId: r.id, organisationId: r.organisationId, kind: "status", fromStatus: r.status, toStatus: to, actorId: actor.id, actorType: actor.type, body: body ?? null });
  const from = r.status;
  r.status = to;
  return from;
}

// ───────────── Creation and lines ─────────────

export interface NewLine extends Pick<ParsedBooklistLine, "raw" | "section" | "title" | "author" | "publisher" | "edition" | "isbn" | "qty" | "notes"> {
  sourceAttachmentId?: string | null;
  importRowId?: string | null;
  /** Edition already chosen by a person (catalogue builder, import edition picker). */
  editionId?: string | null;
  needsReview?: boolean;
  /** Original quantity as written, when the requested quantity was fixed during import. */
  origQty?: number | null;
}

export async function createRequest(
  tx: Tx,
  input: {
    organisationId: string;
    title: string;
    intakeSource: IntakeSource;
    actor: Actor;
    sourceText?: string | null;
    deliveryDeadline?: string | null;
    termId?: string | null;
    sourceRequestId?: string | null;
  },
) {
  const ref = await newRequestRef(tx);
  const [r] = await tx
    .insert(request)
    .values({
      ref,
      organisationId: input.organisationId,
      title: input.title.trim().slice(0, 120) || "Booklist",
      intakeSource: input.intakeSource,
      createdByType: input.actor.type === "staff" ? "staff" : "school",
      createdByUserId: input.actor.id,
      sourceText: input.sourceText ?? null,
      deliveryDeadline: input.deliveryDeadline || null,
      termId: input.termId ?? null,
      sourceRequestId: input.sourceRequestId ?? null,
      status: input.actor.type === "staff" ? "in_review" : "draft",
      assignedStaffId: input.actor.type === "staff" ? input.actor.id : null,
    })
    .returning();
  await tx.insert(requestEvent).values({
    requestId: r!.id,
    organisationId: r!.organisationId,
    kind: "status",
    toStatus: r!.status,
    actorId: input.actor.id,
    actorType: input.actor.type,
    body: input.actor.type === "staff" ? `Created by Bookdemics from ${input.intakeSource.replace("_", " ")}` : "Request started",
  });
  return r!;
}

async function sectionId(tx: Tx, r: { id: string; organisationId: string }, name: string | null, cache: Map<string, string>) {
  const key = (name ?? "General").trim().slice(0, 60) || "General";
  if (cache.has(key)) return cache.get(key)!;
  const [existing] = await tx.select().from(requestSection).where(and(eq(requestSection.requestId, r.id), eq(requestSection.name, key)));
  if (existing) {
    cache.set(key, existing.id);
    return existing.id;
  }
  const [{ n }] = (await tx.execute(sql`select count(*)::int as n from request_section where request_id = ${r.id}`)) as unknown as [{ n: number }];
  const [s] = await tx.insert(requestSection).values({ requestId: r.id, organisationId: r.organisationId, name: key, sort: n }).onConflictDoNothing().returning();
  const id = s?.id ?? (await tx.select().from(requestSection).where(and(eq(requestSection.requestId, r.id), eq(requestSection.name, key))))[0]!.id;
  cache.set(key, id);
  return id;
}

/** Insert lines, match them to editions and flag missing quantities and repeats. Idempotent per import row. */
export async function addLines(tx: Tx, requestId: string, lines: NewLine[]): Promise<number> {
  const r = await lockRequest(tx, requestId);
  const sections = new Map<string, string>();
  const [{ start }] = (await tx.execute(sql`select coalesce(max(sort), 0) as start from request_line where request_id = ${r.id}`)) as unknown as [{ start: number }];
  let sort = Number(start);
  let inserted = 0;
  for (const l of lines) {
    const m = l.editionId
      ? { status: "matched" as const, editionId: l.editionId, candidates: [l.editionId] }
      : l.needsReview
        ? { status: "needs_review" as const, editionId: null, candidates: [] }
        : await matchLine(tx, { title: l.title, author: l.author, isbn: l.isbn, edition: l.edition, publisher: l.publisher });
    const flags = l.qty ? [] : ["qty_missing"];
    const row = await tx
      .insert(requestLine)
      .values({
        requestId: r.id,
        organisationId: r.organisationId,
        sectionId: await sectionId(tx, r, l.section, sections),
        sort: ++sort,
        origText: l.raw.slice(0, 1000),
        origTitle: l.title.slice(0, 300),
        origAuthor: l.author,
        origPublisher: l.publisher,
        origEdition: l.edition,
        origIsbn: l.isbn,
        origQty: l.origQty !== undefined ? l.origQty : l.qty,
        origClass: l.section,
        origNotes: l.notes,
        sourceAttachmentId: l.sourceAttachmentId ?? null,
        importRowId: l.importRowId ?? null,
        editionId: m.editionId,
        matchStatus: m.status,
        matchCandidates: m.candidates,
        qtyRequested: l.qty ?? 1,
        repeatGroupKey: repeatKey(l.section, l.title, l.isbn),
        flags,
      })
      .onConflictDoNothing({ target: requestLine.importRowId })
      .returning({ id: requestLine.id });
    inserted += row.length;
  }
  await refreshRepeatFlags(tx, r.id);
  await tx.update(request).set({ updatedAt: new Date() }).where(eq(request.id, r.id));
  return inserted;
}

/** SC-SCH-07: the same title twice in one class is flagged on both lines until someone keeps or removes one. */
export async function refreshRepeatFlags(tx: Tx, requestId: string) {
  await tx.execute(sql`
    update request_line l set flags = case
      when exists (
        select 1 from request_line o
        where o.request_id = l.request_id and o.id <> l.id and o.line_status not in ('excluded','cancelled')
          and (o.repeat_group_key = l.repeat_group_key or (o.edition_id is not null and o.edition_id = l.edition_id and o.section_id = l.section_id))
      ) and not ('repeat_kept' = any(l.flags))
      then array(select distinct unnest(array_append(array_remove(l.flags, 'possible_repeat'), 'possible_repeat')))
      else array_remove(l.flags, 'possible_repeat') end
    where l.request_id = ${requestId} and l.line_status not in ('excluded','cancelled')
  `);
}

export interface LineChangeInput {
  lineId: string;
  actor: Actor;
  qty?: number;
  editionId?: string | null;
  section?: string;
  lineStatus?: "open" | "excluded";
  acceptAlternatives?: boolean;
  keepRepeat?: boolean;
  matchStatus?: "needs_review";
  reason?: string | null;
  source?: "school" | "staff" | "voice_note" | "document";
  attachmentId?: string | null;
  audioOffsetS?: number | null;
  /** Restrict to this organisation (school callers). */
  organisationId?: string;
}

/** Change a line's current values, recording each field change (INT-010, C-06). */
export async function changeLine(db: Db, input: LineChangeInput) {
  return db.transaction(async (tx) => {
    const [l] = await tx.select().from(requestLine).where(eq(requestLine.id, input.lineId)).for("update");
    if (!l || (input.organisationId && l.organisationId !== input.organisationId)) throw new NotFoundError();
    const r = await lockRequest(tx, l.requestId);
    const editable = input.actor.type === "school" ? SCHOOL_EDITABLE : STAFF_EDITABLE;
    if (!editable.includes(r.status)) throw new DomainError("locked", `This request is ${r.status.replaceAll("_", " ")} and can't be changed here.`);
    if (input.source === "voice_note" && !input.attachmentId) throw new DomainError("missing_note", "Choose the voice note this correction came from");
    const set: Partial<typeof requestLine.$inferInsert> = { updatedAt: new Date() };
    const changes: Array<{ field: string; oldValue: string | null; newValue: string | null }> = [];
    let flags = [...l.flags];
    if (input.qty !== undefined && (input.qty !== l.qtyRequested || flags.includes("qty_missing"))) {
      if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > 100_000) throw new DomainError("invalid_qty", "Quantity must be a whole number from 1");
      if (input.qty < l.qtyAccepted) throw new DomainError("invalid_qty", `${l.qtyAccepted} copies are already accepted on a quote`);
      changes.push({ field: "qty", oldValue: flags.includes("qty_missing") ? null : String(l.qtyRequested), newValue: String(input.qty) });
      set.qtyRequested = input.qty;
      flags = flags.filter((f) => f !== "qty_missing");
    }
    if (input.editionId !== undefined && input.editionId !== l.editionId) {
      changes.push({ field: "edition", oldValue: l.editionId, newValue: input.editionId });
      set.editionId = input.editionId;
      set.matchStatus = input.editionId ? "matched" : "needs_review";
    }
    if (input.matchStatus === "needs_review" && l.matchStatus !== "needs_review") {
      changes.push({ field: "match", oldValue: l.matchStatus, newValue: "needs_review" });
      set.matchStatus = "needs_review";
      set.editionId = null;
    }
    if (input.section !== undefined) {
      const sid = await sectionId(tx, r, input.section, new Map());
      if (sid !== l.sectionId) {
        changes.push({ field: "class", oldValue: l.sectionId, newValue: input.section });
        set.sectionId = sid;
      }
    }
    if (input.lineStatus && input.lineStatus !== l.lineStatus) {
      changes.push({ field: "status", oldValue: l.lineStatus, newValue: input.lineStatus });
      set.lineStatus = input.lineStatus;
    }
    if (input.acceptAlternatives !== undefined && input.acceptAlternatives !== l.acceptAlternatives) {
      changes.push({ field: "alternatives", oldValue: String(l.acceptAlternatives), newValue: String(input.acceptAlternatives) });
      set.acceptAlternatives = input.acceptAlternatives;
    }
    if (input.keepRepeat) {
      flags = [...new Set([...flags.filter((f) => f !== "possible_repeat"), "repeat_kept"])];
      changes.push({ field: "repeat", oldValue: "possible_repeat", newValue: "kept" });
    }
    if (!changes.length) return { changed: 0 };
    set.flags = flags;
    await tx.update(requestLine).set(set).where(eq(requestLine.id, l.id));
    const source = input.source ?? (input.actor.type === "staff" ? "staff" : "school");
    await tx.insert(requestLineChange).values(
      changes.map((c) => ({
        requestLineId: l.id,
        organisationId: l.organisationId,
        ...c,
        reason: input.reason?.slice(0, 300) ?? null,
        source,
        attachmentId: input.attachmentId ?? null,
        audioOffsetS: input.audioOffsetS ?? null,
        actorId: input.actor.id,
      })),
    );
    if (source === "voice_note" || changes.some((c) => c.field === "qty")) {
      await tx.insert(requestEvent).values({
        requestId: r.id,
        organisationId: r.organisationId,
        kind: "correction",
        actorId: input.actor.id,
        actorType: input.actor.type,
        attachmentId: input.attachmentId ?? null,
        body: `${l.origTitle ?? l.origText}: ${changes.map((c) => `${c.field} ${c.oldValue ?? "—"} → ${c.newValue ?? "—"}`).join(", ")}${input.reason ? ` (${input.reason})` : ""}`,
      });
    }
    // A school editing a confirmed list sends it back for review (revision + 1).
    if (input.actor.type === "school" && r.status === "confirmed") {
      await moveStatus(tx, r, "in_review", input.actor, "School changed the list after confirming");
      await tx.update(request).set({ revision: sql`${request.revision} + 1` }).where(eq(request.id, r.id));
    }
    await refreshRepeatFlags(tx, r.id);
    return { changed: changes.length };
  });
}

// ───────────── Lifecycle ─────────────

async function lineProblems(tx: DbOrTx, requestId: string) {
  const rows = await tx
    .select({ flags: requestLine.flags })
    .from(requestLine)
    .where(and(eq(requestLine.requestId, requestId), inArray(requestLine.lineStatus, ["open", "confirmed", "awaiting_sourcing", "alternative_proposed"])));
  return {
    count: rows.length,
    qtyMissing: rows.filter((r) => r.flags.includes("qty_missing")).length,
    repeats: rows.filter((r) => r.flags.includes("possible_repeat")).length,
  };
}

/** School submits a draft (INT-002). Safe to retry: a second submit is a no-op. */
export async function submitRequest(db: Db, input: { requestId: string; userId: string; organisationId: string }) {
  return db.transaction(async (tx) => {
    const r = await lockRequest(tx, input.requestId);
    if (r.organisationId !== input.organisationId) throw new NotFoundError();
    if (r.status !== "draft") return { status: r.status, duplicate: true };
    const p = await lineProblems(tx, r.id);
    const [{ scans }] = (await tx.execute(
      sql`select count(*)::int as scans from attachment where owner_type = 'request' and owner_id = ${r.id} and kind in ('pdf','image')`,
    )) as unknown as [{ scans: number }];
    // SC-SCH-05: a scanned list or photo can be sent with no typed lines; staff enter them.
    if (p.count === 0 && Number(scans) === 0) throw new DomainError("empty", "Add at least one book, or upload a photo or PDF of your list, before sending");
    if (p.qtyMissing) throw new DomainError("qty_missing", `Enter a quantity for ${p.qtyMissing} ${p.qtyMissing === 1 ? "book" : "books"} first`);
    if (p.repeats) throw new DomainError("repeats", `Keep or remove the ${p.repeats} possible repeats first`);
    await moveStatus(tx, r, "submitted", { id: input.userId, type: "school" }, p.count === 0 ? "List sent as a scan or photo. Bookdemics will type it up." : "List sent to Bookdemics");
    const [{ uploads }] = (await tx.execute(sql`select count(*)::int as uploads from attachment where owner_type = 'request' and owner_id = ${r.id}`)) as unknown as [{ uploads: number }];
    await emitServerEvent(tx, {
      name: "request_submitted",
      eventId: `request_submitted:${r.id}`,
      userId: input.userId,
      organisationId: r.organisationId,
      channel: "portal",
      props: { request_id: r.id, line_count: p.count, has_upload: Number(uploads) > 0, intake_source: r.intakeSource },
    });
    return { status: r.status, duplicate: false };
  });
}

export type StaffRequestAction = "pick_up" | "ask_clarification" | "share_for_confirmation" | "confirm" | "cancel";

export async function staffRequestAction(db: Db, input: { requestId: string; staffId: string; action: StaffRequestAction; message?: string | null }) {
  return db.transaction(async (tx) => {
    const r = await lockRequest(tx, input.requestId);
    const actor: Actor = { id: input.staffId, type: "staff" };
    const msg = input.message?.trim() || null;
    switch (input.action) {
      case "pick_up":
        await moveStatus(tx, r, "in_review", actor, "Bookdemics is reviewing your list");
        await tx.update(request).set({ assignedStaffId: input.staffId }).where(eq(request.id, r.id));
        break;
      case "ask_clarification":
        if (!msg) throw new DomainError("message_required", "Write the question for the school");
        await moveStatus(tx, r, "needs_clarification", actor);
        await tx.insert(requestEvent).values({ requestId: r.id, organisationId: r.organisationId, kind: "message", body: msg.slice(0, 2000), actorId: input.staffId, actorType: "staff" });
        break;
      case "share_for_confirmation": {
        const p = await lineProblems(tx, r.id);
        if (p.count === 0) throw new DomainError("empty", "Add lines before sharing the list");
        if (p.qtyMissing) throw new DomainError("qty_missing", `${p.qtyMissing} lines still need a quantity`);
        await moveStatus(tx, r, "awaiting_school_confirmation", actor, "Bookdemics prepared this list. Please check and confirm it.");
        break;
      }
      case "confirm": {
        const p = await lineProblems(tx, r.id);
        if (p.qtyMissing) throw new DomainError("qty_missing", `${p.qtyMissing} lines still need a quantity`);
        await moveStatus(tx, r, "confirmed", actor, "List confirmed by Bookdemics");
        break;
      }
      case "cancel":
        await moveStatus(tx, r, "cancelled", actor, msg ?? "Cancelled by Bookdemics");
        break;
    }
    await writeAudit(tx, { actorId: input.staffId, action: `request.${input.action}`, entityType: "request", entityId: r.id, after: { status: r.status } });
    return { status: r.status };
  });
}

/** School confirms the list prepared by staff (DF-06 step 3). Emits EV-request_confirmed_by_school once. */
export async function schoolConfirmRequest(db: Db, input: { requestId: string; userId: string; organisationId: string }) {
  return db.transaction(async (tx) => {
    const r = await lockRequest(tx, input.requestId);
    if (r.organisationId !== input.organisationId) throw new NotFoundError();
    if (r.status === "confirmed") return { status: r.status, duplicate: true };
    if (r.status !== "awaiting_school_confirmation") throw new InvalidTransitionError("Request", r.status, "confirmed");
    const p = await lineProblems(tx, r.id);
    if (p.qtyMissing) throw new DomainError("qty_missing", `Enter a quantity for ${p.qtyMissing} books first`);
    await moveStatus(tx, r, "confirmed", { id: input.userId, type: "school" }, "School confirmed the list");
    const [inv] = await tx
      .select()
      .from(invitation)
      .where(and(eq(invitation.requestId, r.id), eq(invitation.acceptedByUserId, input.userId)))
      .limit(1);
    await emitServerEvent(tx, {
      name: "request_confirmed_by_school",
      eventId: `request_confirmed_by_school:${r.id}:${r.revision}`,
      userId: input.userId,
      organisationId: r.organisationId,
      channel: "portal",
      props: {
        request_id: r.id,
        ...(inv ? { invite_id: inv.id, minutes_since_invite_open: inv.openedAt ? Math.round((Date.now() - inv.openedAt.getTime()) / 60000) : undefined } : {}),
      },
    });
    return { status: r.status, duplicate: false };
  });
}

/** Messages on the timeline. A school reply to a clarification moves the request back to review. */
export async function addRequestMessage(db: Db, input: { requestId: string; actor: Actor; body: string; organisationId?: string }) {
  const body = input.body.trim();
  if (!body) throw new DomainError("empty", "Write a message");
  return db.transaction(async (tx) => {
    const r = await lockRequest(tx, input.requestId);
    if (input.organisationId && r.organisationId !== input.organisationId) throw new NotFoundError();
    await tx.insert(requestEvent).values({ requestId: r.id, organisationId: r.organisationId, kind: "message", body: body.slice(0, 2000), actorId: input.actor.id, actorType: input.actor.type });
    if (input.actor.type === "school" && r.status === "needs_clarification") await moveStatus(tx, r, "in_review", input.actor, "School answered");
    await tx.update(request).set({ updatedAt: new Date() }).where(eq(request.id, r.id));
  });
}

export async function addInternalNote(db: Db, input: { requestId: string; staffId: string; body: string }) {
  const body = input.body.trim();
  if (!body) throw new DomainError("empty", "Write a note");
  await db.insert(internalNote).values({ requestId: input.requestId, authorId: input.staffId, body: body.slice(0, 4000) });
}

/** SC-STF-12 / GRW-002: the school couldn't use the portal and continued on WhatsApp. */
export async function recordWhatsappFallback(db: Db, input: { organisationId: string; requestId?: string | null; step: (typeof whatsappFallback.$inferInsert)["step"]; reasonCode: string; note?: string | null; staffId: string }) {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(whatsappFallback).values({ ...input, requestId: input.requestId ?? null, note: input.note ?? null }).returning();
    await emitServerEvent(tx, {
      name: "whatsapp_fallback_recorded",
      eventId: `whatsapp_fallback_recorded:${row!.id}`,
      userId: input.staffId,
      organisationId: input.organisationId,
      channel: "staff",
      props: { step: input.step, reason_code: input.reasonCode, ...(input.requestId ? { request_id: input.requestId } : {}) },
    });
    return row!;
  });
}

/** Link a clean uploaded file to a request (school or staff). */
export async function attachFileToRequest(tx: Tx, input: { attachmentId: string; requestId: string; actor: Actor }) {
  const r = await lockRequest(tx, input.requestId);
  const [a] = await tx.select().from(attachment).where(eq(attachment.id, input.attachmentId)).for("update");
  if (!a || a.status !== "clean") throw new NotFoundError("File not found");
  if (a.organisationId && a.organisationId !== r.organisationId) throw new NotFoundError("File not found");
  await tx.update(attachment).set({ organisationId: r.organisationId, ownerType: "request", ownerId: r.id }).where(eq(attachment.id, a.id));
  await tx.insert(requestEvent).values({ requestId: r.id, organisationId: r.organisationId, kind: "attachment", attachmentId: a.id, actorId: input.actor.id, actorType: input.actor.type, body: a.kind });
}

export async function saveTranscript(db: Db, input: { attachmentId: string; text: string; staffId: string }) {
  const [a] = await db.select().from(attachment).where(eq(attachment.id, input.attachmentId));
  if (!a || a.kind !== "audio") throw new NotFoundError("Voice note not found");
  await db.update(attachment).set({ transcriptConfirmed: input.text.trim().slice(0, 10_000) || null }).where(eq(attachment.id, a.id));
}

// ───────────── Reads ─────────────

export interface RequestView {
  request: typeof request.$inferSelect;
  organisation: typeof organisation.$inferSelect;
  sections: Array<typeof requestSection.$inferSelect>;
  lines: Array<typeof requestLine.$inferSelect & { card: EditionCard | null; candidates: EditionCard[] }>;
  changes: Array<typeof requestLineChange.$inferSelect>;
  events: Array<typeof requestEvent.$inferSelect>;
  attachments: Array<typeof attachment.$inferSelect>;
}

async function loadView(db: DbOrTx, r: typeof request.$inferSelect): Promise<RequestView> {
  const [org] = await db.select().from(organisation).where(eq(organisation.id, r.organisationId));
  const [sections, lines, events, attachments] = await Promise.all([
    db.select().from(requestSection).where(eq(requestSection.requestId, r.id)).orderBy(asc(requestSection.sort)),
    db.select().from(requestLine).where(eq(requestLine.requestId, r.id)).orderBy(asc(requestLine.sort)),
    db.select().from(requestEvent).where(eq(requestEvent.requestId, r.id)).orderBy(asc(requestEvent.at)),
    db.select().from(attachment).where(and(eq(attachment.ownerType, "request"), eq(attachment.ownerId, r.id), eq(attachment.organisationId, r.organisationId))).orderBy(asc(attachment.createdAt)),
  ]);
  const changes = lines.length
    ? await db.select().from(requestLineChange).where(inArray(requestLineChange.requestLineId, lines.map((l) => l.id))).orderBy(asc(requestLineChange.at))
    : [];
  const ids = [...new Set(lines.flatMap((l) => [l.editionId, ...l.matchCandidates].filter((x): x is string => !!x)))];
  const cards = new Map((await editionsByIds(db, ids)).map((c) => [c.editionId, c]));
  return {
    request: r,
    organisation: org!,
    sections,
    lines: lines.map((l) => ({ ...l, card: l.editionId ? (cards.get(l.editionId) ?? null) : null, candidates: l.matchCandidates.map((id) => cards.get(id)).filter((c): c is EditionCard => !!c) })),
    changes,
    events,
    attachments,
  };
}

/** School view: NotFound unless the user is a member of the request's organisation (AC-09). */
export async function requestForSchool(db: DbOrTx, userId: string, ref: string): Promise<RequestView> {
  const [r] = await db.select().from(request).where(eq(request.ref, ref));
  if (!r) throw new NotFoundError();
  await orgAccess(db, userId, r.organisationId);
  return loadView(db, r);
}

export async function requestForStaff(db: DbOrTx, ref: string) {
  const [r] = await db.select().from(request).where(eq(request.ref, ref));
  if (!r) throw new NotFoundError();
  const view = await loadView(db, r);
  const [notes, invites, fallbacks] = await Promise.all([
    db.select().from(internalNote).where(eq(internalNote.requestId, r.id)).orderBy(desc(internalNote.at)),
    db.select().from(invitation).where(eq(invitation.requestId, r.id)).orderBy(desc(invitation.createdAt)),
    db.select().from(whatsappFallback).where(eq(whatsappFallback.requestId, r.id)).orderBy(desc(whatsappFallback.at)),
  ]);
  return { ...view, notes, invites, fallbacks };
}

export async function requestsForSchool(db: DbOrTx, userId: string, organisationId: string) {
  await orgAccess(db, userId, organisationId);
  return db
    .select({
      id: request.id,
      ref: request.ref,
      title: request.title,
      status: request.status,
      updatedAt: request.updatedAt,
      deliveryDeadline: request.deliveryDeadline,
      lineCount: sql<number>`(select count(*)::int from request_line l where l.request_id = ${request.id} and l.line_status not in ('excluded','cancelled'))`,
    })
    .from(request)
    .where(and(eq(request.organisationId, organisationId), ne(request.status, "cancelled")))
    .orderBy(desc(request.updatedAt));
}

export const STAFF_QUEUES: Record<string, RequestStatus[]> = {
  new: ["submitted"],
  in_review: ["in_review"],
  clarifications: ["needs_clarification"],
  awaiting_school: ["awaiting_school_confirmation"],
  confirmed: ["confirmed"],
};

export async function requestsForStaff(db: DbOrTx, queue: keyof typeof STAFF_QUEUES | "all", q = "") {
  const term = q.trim();
  const conds = [];
  if (queue !== "all") conds.push(inArray(request.status, STAFF_QUEUES[queue]!));
  if (term) conds.push(sql`(${request.ref} ilike ${`%${term}%`} or ${organisation.name} ilike ${`%${term}%`})`);
  return db
    .select({
      ref: request.ref,
      title: request.title,
      status: request.status,
      intakeSource: request.intakeSource,
      updatedAt: request.updatedAt,
      submittedAt: request.submittedAt,
      createdAt: request.createdAt,
      school: organisation.name,
      orgStatus: organisation.status,
      lineCount: sql<number>`(select count(*)::int from request_line l where l.request_id = ${request.id} and l.line_status not in ('excluded','cancelled'))`,
      reviewCount: sql<number>`(select count(*)::int from request_line l where l.request_id = ${request.id} and l.line_status = 'open' and (l.match_status <> 'matched' or cardinality(l.flags) > 0 and not (l.flags <@ array['repeat_kept']::text[])))`,
    })
    .from(request)
    .innerJoin(organisation, eq(organisation.id, request.organisationId))
    .where(conds.length ? and(...conds) : ne(request.status, "draft"))
    .orderBy(asc(request.updatedAt))
    .limit(200);
}
