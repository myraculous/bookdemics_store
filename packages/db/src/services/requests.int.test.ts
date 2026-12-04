import { parseBooklistText } from "@bookdemics/core";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../client";
import { analyticsEvent, attachment, edition, membership, outboxEvent, requestLine, title } from "../schema";
import { baseFixtures, makeEdition } from "../testing-fixtures";
import { freshTestDb, testDatabaseUrl } from "../testing";
import { DomainError, NotFoundError } from "./errors";
import { acceptInvitation, createInvitation, openInvitation } from "./invitations";
import { commitRequestImport, requestImportPreview, stageRequestImport, updateImportRow } from "./request-import";
import {
  addInternalNote,
  addLines,
  addRequestMessage,
  changeLine,
  createRequest,
  requestForSchool,
  requestForStaff,
  schoolConfirmRequest,
  staffRequestAction,
  submitRequest,
} from "./requests";
import { createSchoolByStaff, orgAccess, registerSchool } from "./schools";

const events = async (db: Db, name: string) =>
  (await db.select().from(outboxEvent)).filter((e) => (e.payload as { name?: string }).name === name);

describe.skipIf(!testDatabaseUrl)("school requests (integration)", () => {
  let db: Db;
  let close: () => Promise<void>;
  let maths5: string;
  let maths4: string;
  let greenfield: string;
  let sunrise: string;
  const amaka = "user-amaka";
  const bello = "user-bello";
  const stranger = "user-stranger";
  const tunde = "staff-tunde";

  beforeAll(async () => {
    ({ db, close } = await freshTestDb(20));
    const fx = await baseFixtures(db);
    const e5 = await makeEdition(db, { publisherId: fx.publisherId, name: "New Horizon Mathematics for JSS 1", priceKobo: 650_000n, onHand: 12, isbn13: "9780000000026" });
    maths5 = e5.id;
    // Second edition of the same title (ambiguous matches).
    const [e4] = await db
      .insert(edition)
      .values({ titleId: e5.titleId, sku: "T-NHM-4", slug: "nhm-4", editionLabel: "4th ed.", publicationYear: 2014, publisherId: fx.publisherId, priceKobo: 520_000n, isbn13: "9780000000019" })
      .returning();
    maths4 = e4!.id;
    await db.update(edition).set({ editionLabel: "5th ed.", publicationYear: 2023 }).where(eq(edition.id, maths5));
    await makeEdition(db, { publisherId: fx.publisherId, name: "Bright Path English for Primary 3", priceKobo: 450_000n, onHand: 50 });
    await makeEdition(db, { publisherId: fx.publisherId, name: "Discover Basic Science for JSS 1", priceKobo: 480_000n, onHand: 3 });
    ({ organisationId: greenfield } = await registerSchool(db, { userId: amaka, name: "Greenfield Academy", city: "Abuja", schoolLevels: ["jss"] }));
    sunrise = (await db.transaction((tx) => createSchoolByStaff(tx, { staffId: tunde, name: "Sunrise Montessori", city: "Abuja", schoolLevels: ["primary"] }))).id;
  });
  afterAll(async () => close?.());

  it("SC-SCH-01: a registered school is pending but its contact can act for it; others can't", async () => {
    const again = await registerSchool(db, { userId: amaka, name: "Greenfield Academy", city: "Abuja", schoolLevels: ["jss"] });
    expect(again).toEqual({ organisationId: greenfield, created: false });
    expect((await orgAccess(db, amaka, greenfield)).orgStatus).toBe("pending");
    await expect(orgAccess(db, stranger, greenfield)).rejects.toBeInstanceOf(NotFoundError);
    await expect(orgAccess(db, amaka, sunrise)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("AC-04: staff WhatsApp intake, voice-note correction, invitation, school confirmation", async () => {
    const pasted = [
      "[12/09/2025, 10:14] Mrs Bello: Good morning, our Primary 3 list",
      "[12/09/2025, 10:14] Mrs Bello: *PRIMARY 3*",
      "[12/09/2025, 10:15] Mrs Bello: Bright Path English x 40",
      "[12/09/2025, 10:15] Mrs Bello: New Horizon Mathematics 5th edition - 40 copies",
      "[12/09/2025, 10:16] Mrs Bello: Unknown Reader For Kids x 10",
      "[12/09/2025, 10:16] Mrs Bello: Science Activity Book",
    ].join("\n");
    const req = await db.transaction(async (tx) => {
      const r = await createRequest(tx, { organisationId: sunrise, title: "Primary 3 list", intakeSource: "whatsapp", actor: { id: tunde, type: "staff" }, sourceText: pasted });
      await addLines(tx, r.id, parseBooklistText(pasted).lines);
      return r;
    });
    let view = await requestForStaff(db, req.ref);
    expect(view.request.status).toBe("in_review");
    expect(view.lines).toHaveLength(4);
    const english = view.lines.find((l) => l.origTitle === "Bright Path English")!;
    expect(english.matchStatus).toMatch(/matched|suggested/);
    expect(view.lines.find((l) => l.origTitle === "New Horizon Mathematics")!).toMatchObject({ matchStatus: "matched", editionId: maths5 });
    expect(view.lines.find((l) => l.origTitle === "Unknown Reader For Kids")!.matchStatus).toBe("needs_review");
    const noQty = view.lines.find((l) => l.origTitle === "Science Activity Book")!;
    expect(noQty.flags).toContain("qty_missing");

    // Sharing is blocked while a quantity is missing.
    await expect(staffRequestAction(db, { requestId: req.id, staffId: tunde, action: "share_for_confirmation" })).rejects.toThrow(/quantity/);
    await changeLine(db, { lineId: noQty.id, actor: { id: tunde, type: "staff" }, qty: 40 });

    // Voice-note correction 40 → 45 (needs the note itself).
    const [note] = await db
      .insert(attachment)
      .values({ storageKey: "uploads/00000000-0000-4000-8000-000000000001", filename: "sunrise_note.ogg", mime: "audio/ogg", bytes: 1000, kind: "audio", status: "clean", uploadedBy: tunde })
      .returning();
    await expect(changeLine(db, { lineId: english.id, actor: { id: tunde, type: "staff" }, qty: 45, source: "voice_note" })).rejects.toThrow(/voice note/);
    await changeLine(db, { lineId: english.id, actor: { id: tunde, type: "staff" }, qty: 45, source: "voice_note", attachmentId: note!.id, reason: "Voice note: make it 45", audioOffsetS: 3 });
    // Original values are immutable (INV-RULE-12).
    await expect(db.update(requestLine).set({ origQty: 45 }).where(eq(requestLine.id, english.id))).rejects.toThrow();

    await staffRequestAction(db, { requestId: req.id, staffId: tunde, action: "share_for_confirmation" });
    await addInternalNote(db, { requestId: req.id, staffId: tunde, body: "Supplier margin is thin on this one" });

    const { token, invitation: inv } = await createInvitation(db, { organisationId: sunrise, requestId: req.id, contactName: "Mrs. Bello", phone: "0803 000 0202", roles: ["approver"], staffId: tunde });
    expect((await openInvitation(db, token)).kind).toBe("valid");
    expect((await openInvitation(db, token)).kind).toBe("valid");
    expect(await events(db, "school_invite_opened")).toHaveLength(1);

    const accepted = await acceptInvitation(db, { token, userId: bello, isNewUser: true });
    expect(accepted).toMatchObject({ organisationId: sunrise, requestRef: req.ref, alreadyAccepted: false });
    expect((await acceptInvitation(db, { token, userId: bello, isNewUser: false })).alreadyAccepted).toBe(true);
    await expect(acceptInvitation(db, { token, userId: stranger, isNewUser: true })).rejects.toThrow(/already been used/);
    expect(await db.select().from(membership).where(and(eq(membership.userId, stranger), eq(membership.organisationId, sunrise)))).toHaveLength(0);
    expect((await openInvitation(db, token)).kind).toBe("accepted");

    const schoolView = await requestForSchool(db, bello, req.ref);
    expect(schoolView).not.toHaveProperty("notes"); // internal notes never reach the school view
    const eng = schoolView.lines.find((l) => l.id === english.id)!;
    expect(eng).toMatchObject({ origQty: 40, qtyRequested: 45 });
    expect(schoolView.changes.find((c) => c.requestLineId === english.id && c.field === "qty")).toMatchObject({ oldValue: "40", newValue: "45", source: "voice_note", attachmentId: note!.id });

    const [c1, c2] = await Promise.all([
      schoolConfirmRequest(db, { requestId: req.id, userId: bello, organisationId: sunrise }),
      schoolConfirmRequest(db, { requestId: req.id, userId: bello, organisationId: sunrise }),
    ]);
    expect([c1.duplicate, c2.duplicate].sort()).toEqual([false, true]);
    for (const n of ["school_invite_sent", "school_invite_opened", "school_invite_accepted", "request_confirmed_by_school"]) expect(await events(db, n)).toHaveLength(1);
    const confirmed = (await events(db, "request_confirmed_by_school"))[0]!.payload as { props: Record<string, unknown> };
    expect(confirmed.props.invite_id).toBe(inv.id);

    // AC-09: another school's member can't see it, change it or confirm it.
    await expect(requestForSchool(db, amaka, req.ref)).rejects.toBeInstanceOf(NotFoundError);
    await expect(changeLine(db, { lineId: english.id, actor: { id: amaka, type: "school" }, qty: 1, organisationId: greenfield })).rejects.toBeInstanceOf(NotFoundError);
    await expect(schoolConfirmRequest(db, { requestId: req.id, userId: amaka, organisationId: greenfield })).rejects.toBeInstanceOf(NotFoundError);
    await expect(addRequestMessage(db, { requestId: req.id, actor: { id: amaka, type: "school" }, body: "hi", organisationId: greenfield })).rejects.toBeInstanceOf(NotFoundError);

    // A school edit after confirming sends it back to review with a new revision.
    await changeLine(db, { lineId: english.id, actor: { id: bello, type: "school" }, qty: 44, organisationId: sunrise, reason: "One pupil left" });
    const back = await requestForStaff(db, req.ref);
    expect(back.request).toMatchObject({ status: "in_review", revision: 2 });
  });

  it("AC-03 / INV-RULE-05: spreadsheet import with fixes, edition choice, repeats; retries add nothing", async () => {
    const r = await db.transaction((tx) => createRequest(tx, { organisationId: greenfield, title: "JSS 1 2025/26", intakeSource: "portal", actor: { id: amaka, type: "school" } }));
    const csv = [
      "Title,Author,Qty,Class",
      "New Horizon Mathematics,Musa Bello,40,JSS1",
      "Discover Basic Science,,ten,JSS1",
      "Bright Path English,,,JSS1",
      "Totally Unknown Atlas,,20,JSS1",
      "Discover Basic Science for JSS 1,,30,JSS1",
    ].join("\n");
    const bytes = new TextEncoder().encode(csv);
    const [file] = await db
      .insert(attachment)
      .values({ storageKey: "uploads/00000000-0000-4000-8000-000000000002", organisationId: greenfield, filename: "list.csv", mime: "text/csv", bytes: bytes.length, kind: "spreadsheet", status: "clean", uploadedBy: amaka })
      .returning();
    const stage = () => stageRequestImport(db, { requestId: r.id, attachmentId: file!.id, filename: "list.csv", bytes, kind: "spreadsheet", actorId: amaka });
    const s1 = await stage();
    expect(s1.duplicate).toBe(false);
    expect(await stage()).toMatchObject({ batchId: s1.batchId, duplicate: true });

    let p = await requestImportPreview(db, s1.batchId, r.id);
    const row = (n: number) => p.rows.find((x) => x.rowNumber === n)!;
    expect(row(1).warnings).toContain("choose_edition"); // two editions of New Horizon
    expect(row(2).errors).toContain("invalid_qty");
    expect(row(3).errors).toContain("missing_qty");
    expect(row(4).warnings).toContain("unknown_title");
    expect(row(2).warnings).toContain("possible_repeat");
    expect(row(5).warnings).toContain("possible_repeat");

    await expect(commitRequestImport(db, { batchId: s1.batchId, requestId: r.id, actor: { id: amaka, type: "school" } })).rejects.toThrow(/need your attention/);
    await expect(updateImportRow(db, { batchId: s1.batchId, requestId: r.id, rowId: row(1).id, editionId: "00000000-0000-4000-8000-000000000009" })).rejects.toThrow(/listed editions/);
    await updateImportRow(db, { batchId: s1.batchId, requestId: r.id, rowId: row(1).id, editionId: maths4 });
    await updateImportRow(db, { batchId: s1.batchId, requestId: r.id, rowId: row(2).id, skip: true });
    await updateImportRow(db, { batchId: s1.batchId, requestId: r.id, rowId: row(3).id, qty: 35 });
    await updateImportRow(db, { batchId: s1.batchId, requestId: r.id, rowId: row(4).id, askSource: true });
    p = await requestImportPreview(db, s1.batchId, r.id);
    expect(row(5).warnings).not.toContain("possible_repeat");

    // Network drop on commit: two submissions race; lines are added once (SC-SCH-06).
    const results = await Promise.allSettled([
      commitRequestImport(db, { batchId: s1.batchId, requestId: r.id, actor: { id: amaka, type: "school" } }),
      commitRequestImport(db, { batchId: s1.batchId, requestId: r.id, actor: { id: amaka, type: "school" } }),
    ]);
    expect(results.every((x) => x.status === "fulfilled")).toBe(true);
    const lines = await db.select().from(requestLine).where(eq(requestLine.requestId, r.id));
    expect(lines).toHaveLength(4);
    expect(lines.find((l) => l.origTitle === "New Horizon Mathematics")).toMatchObject({ editionId: maths4, matchStatus: "matched" });
    expect(lines.find((l) => l.origTitle === "Totally Unknown Atlas")!.matchStatus).toBe("needs_review");
    expect(lines.find((l) => l.origTitle === "Bright Path English")).toMatchObject({ origQty: null, qtyRequested: 35 });
    expect(await stage()).toMatchObject({ batchId: s1.batchId, duplicate: true, status: "committed" });

    const [a, b] = await Promise.all([
      submitRequest(db, { requestId: r.id, userId: amaka, organisationId: greenfield }),
      submitRequest(db, { requestId: r.id, userId: amaka, organisationId: greenfield }),
    ]);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
    expect(await events(db, "request_submitted")).toHaveLength(1);
    expect(await events(db, "import_completed")).toHaveLength(1);
  });

  it("SC-SCH-08: clarification round trip moves status and keeps notes staff-only", async () => {
    const r = await db.transaction(async (tx) => {
      const x = await createRequest(tx, { organisationId: greenfield, title: "SS 1", intakeSource: "portal", actor: { id: amaka, type: "school" } });
      await addLines(tx, x.id, [{ raw: "New Horizon Mathematics 5th ed x 5", section: "SS 1", title: "New Horizon Mathematics", author: null, publisher: null, edition: "5th ed", isbn: null, qty: 5, notes: null }]);
      return x;
    });
    await submitRequest(db, { requestId: r.id, userId: amaka, organisationId: greenfield });
    await staffRequestAction(db, { requestId: r.id, staffId: tunde, action: "pick_up" });
    await expect(staffRequestAction(db, { requestId: r.id, staffId: tunde, action: "ask_clarification" })).rejects.toBeInstanceOf(DomainError);
    await staffRequestAction(db, { requestId: r.id, staffId: tunde, action: "ask_clarification", message: "Hardback or paperback?" });
    await addRequestMessage(db, { requestId: r.id, actor: { id: amaka, type: "school" }, body: "Paperback please", organisationId: greenfield });
    const v = await requestForSchool(db, amaka, r.ref);
    expect(v.request.status).toBe("in_review");
    expect(v.events.filter((e) => e.kind === "message").map((e) => e.body)).toEqual(["Hardback or paperback?", "Paperback please"]);
    expect(v.lines[0]).toMatchObject({ editionId: maths5, matchStatus: "matched" });
  });

  it("only publishes analytics without personal data", async () => {
    const rows = await db.select().from(outboxEvent);
    const text = JSON.stringify(rows.map((r) => r.payload));
    expect(text).not.toMatch(/Bello|0803|Greenfield|Supplier margin/);
    void analyticsEvent;
    void title;
    void sql;
  });
});
