"use server";
/**
 * School Portal server actions. Every action resolves the request through the user's own
 * memberships (orgAccess) so IDs from another school simply aren't found (AC-09).
 */
import { parseBooklistText } from "@bookdemics/core";
import {
  acceptInvitation,
  addLines,
  addRequestMessage,
  attachFileToRequest,
  changeLine,
  commitRequestImport,
  createRequest,
  discardRequestImport,
  DomainError,
  editionsByIds,
  getDb,
  NotFoundError,
  orgAccess,
  registerSchool,
  schema,
  schoolConfirmRequest,
  stageRequestImport,
  submitRequest,
  updateImportRow,
} from "@bookdemics/db";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { currentSession } from "@/lib/authz";
import { isPlaceholderName } from "@/lib/school";
import { getObject } from "@/lib/storage";
import { storeUpload } from "@/lib/uploads";
import { readAnonId, visitorAttribution } from "@/lib/visitor";

export type SchoolActionState = { ok?: boolean; error?: string; message?: string } | null;

async function signedIn() {
  const s = await currentSession();
  if (!s) throw new DomainError("signed_out", "Your session ended. Sign in again.");
  return s;
}

async function guard(fn: () => Promise<SchoolActionState>): Promise<SchoolActionState> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof NotFoundError) return { error: "We couldn't find that. It may have been removed." };
    if (err instanceof DomainError) return { error: err.message };
    if (err instanceof z.ZodError) return { error: err.issues[0]?.message ?? "Check the form and try again." };
    throw err;
  }
}

/** Load a request the user may act on, by id, with its organisation access. */
async function myRequest(userId: string, requestId: string) {
  const [r] = await getDb().select().from(schema.request).where(eq(schema.request.id, z.string().uuid().parse(requestId)));
  if (!r) throw new NotFoundError();
  const access = await orgAccess(getDb(), userId, r.organisationId);
  return { r, access };
}

// ───────────── Registration and invitations ─────────────

const registerSchema = z.object({
  contactName: z.string().trim().min(2, "Enter your name").max(100),
  jobTitle: z.string().trim().max(80).optional(),
  schoolName: z.string().trim().min(3, "Enter the school's name").max(150),
  city: z.string().trim().min(2, "Enter the city").max(60),
  area: z.string().trim().max(100).optional(),
  addressLine: z.string().trim().max(200).optional(),
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("").transform(() => undefined)),
});

export async function registerSchoolAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  let ok = false;
  const res = await guard(async () => {
    const s = await signedIn();
    const p = registerSchema.parse(Object.fromEntries(form));
    const levels = form.getAll("levels").map(String).filter((l) => ["nursery", "primary", "jss", "ss"].includes(l));
    if (!levels.length) throw new DomainError("levels", "Choose at least one level the school teaches");
    await getDb().update(schema.user).set({ name: p.contactName }).where(eq(schema.user.id, s.user.id));
    await registerSchool(getDb(), {
      userId: s.user.id,
      name: p.schoolName,
      city: p.city,
      area: p.area,
      addressLine: p.addressLine,
      email: p.email,
      phone: (s.user as { phoneNumber?: string | null }).phoneNumber ?? null,
      schoolLevels: levels,
      jobTitle: p.jobTitle,
      attribution: await (async () => { const a = await readAnonId(); return a ? ((await visitorAttribution(a)) as object) : null; })(),
    });
    ok = true;
    return null;
  });
  if (ok) redirect("/school?welcome=registered");
  return res;
}

/** Called right after phone sign-in on the invitation page (DF-06 step 2→3). Returns where to go. */
export async function acceptInviteAction(token: string): Promise<string> {
  const s = await currentSession();
  if (!s) return `/invite/${encodeURIComponent(token)}`;
  try {
    const isNewUser = Date.now() - new Date(s.user.createdAt).getTime() < 15 * 60_000;
    const r = await acceptInvitation(getDb(), { token, userId: s.user.id, isNewUser });
    if (isPlaceholderName(s.user.name)) {
      const [inv] = await getDb().select({ name: schema.invitation.contactName }).from(schema.invitation).where(eq(schema.invitation.acceptedByUserId, s.user.id)).limit(1);
      if (inv) await getDb().update(schema.user).set({ name: inv.name }).where(eq(schema.user.id, s.user.id));
    }
    return r.requestRef ? `/school/requests/${r.requestRef}${r.alreadyAccepted ? "" : "?welcome=1"}` : "/school";
  } catch (err) {
    if (err instanceof DomainError) return `/invite/${encodeURIComponent(token)}?error=${encodeURIComponent(err.code)}`;
    throw err;
  }
}

// ───────────── Requests ─────────────

const newRequestSchema = z.object({
  title: z.string().trim().min(2, "Give the list a name, for example JSS 1 2025/26").max(120),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined)),
  start: z.enum(["catalogue", "upload", "paste"]).default("catalogue"),
});

export async function newRequestAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  let ref: string | null = null;
  let start = "catalogue";
  const res = await guard(async () => {
    const s = await signedIn();
    const p = newRequestSchema.parse(Object.fromEntries(form));
    start = p.start;
    const orgId = z.string().uuid().parse(form.get("organisationId"));
    await orgAccess(getDb(), s.user.id, orgId, ["buyer", "approver"]);
    const r = await getDb().transaction(async (tx) => {
      const x = await createRequest(tx, { organisationId: orgId, title: p.title, intakeSource: "portal", actor: { id: s.user.id, type: "school" }, deliveryDeadline: p.deadline ?? null });
      return x;
    });
    ref = r.ref;
    return null;
  });
  if (ref) redirect(`/school/requests/${ref}?add=${start}`);
  return res;
}

export async function addFromCatalogueAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  return guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const editionId = z.string().uuid().parse(form.get("editionId"));
    const qty = z.coerce.number().int().min(1, "Enter how many copies").max(100_000).parse(form.get("qty"));
    const section = z.string().trim().min(1, "Enter the class").max(60).parse(form.get("section"));
    const [card] = await editionsByIds(getDb(), [editionId]);
    if (!card) throw new NotFoundError();
    await getDb().transaction((tx) =>
      addLines(tx, r.id, [
        { raw: `${card.titleName} (${card.editionLabel}) x ${qty}`, section, title: card.titleName, author: card.authors.join(", ") || null, publisher: card.publisherName, edition: card.editionLabel, isbn: card.isbn13, qty, notes: null, editionId },
      ]),
    );
    revalidatePath(`/school/requests/${r.ref}`);
    return { ok: true, message: `Added ${card.titleName} × ${qty} to ${section}.` };
  });
}

export async function pasteListAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  return guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const text = z.string().trim().min(3, "Paste your list first").max(50_000).parse(form.get("text"));
    const section = z.string().trim().max(60).optional().parse(form.get("section") || undefined);
    const { lines, ignored } = parseBooklistText(text, section ?? null);
    if (!lines.length) throw new DomainError("no_lines", "We couldn't find any books in that text. Put one book per line, with the quantity, for example: New Horizon Mathematics x 30");
    const n = await getDb().transaction((tx) => addLines(tx, r.id, lines));
    revalidatePath(`/school/requests/${r.ref}`);
    return { ok: true, message: `Added ${n} books${ignored.length ? `. ${ignored.length} lines didn't look like books and were left out.` : "."}` };
  });
}

/** Upload a booklist file (C-09). Spreadsheets go to the mapping step, Word/text straight to the preview. */
export async function uploadListAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  let target: string | null = null;
  const res = await guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new DomainError("no_file", "Choose a file to upload");
    const { attachment, bytes } = await storeUpload(file, { userId: s.user.id, organisationId: r.organisationId });
    await getDb().transaction((tx) => attachFileToRequest(tx, { attachmentId: attachment.id, requestId: r.id, actor: { id: s.user.id, type: "school" } }));
    if (attachment.kind === "spreadsheet") target = `/school/requests/${r.ref}/upload/${attachment.id}`;
    else if (attachment.kind === "document") {
      const st = await stageRequestImport(getDb(), { requestId: r.id, attachmentId: attachment.id, filename: attachment.filename, bytes, kind: "document", actorId: s.user.id });
      target = `/school/requests/${r.ref}/import/${st.batchId}`;
    } else {
      revalidatePath(`/school/requests/${r.ref}`);
      return { ok: true, message: "File attached. We'll read it and type up the list for you when you send it." };
    }
    return null;
  });
  if (target) redirect(target);
  return res;
}

const mappingField = z.preprocess((v) => (v === "" || v === null || v === undefined ? undefined : Number(v)), z.number().int().min(0).max(100).optional());

export async function stageSpreadsheetAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  let target: string | null = null;
  const res = await guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const attachmentId = z.string().uuid().parse(form.get("attachmentId"));
    const [a] = await getDb()
      .select()
      .from(schema.attachment)
      .where(and(eq(schema.attachment.id, attachmentId), eq(schema.attachment.organisationId, r.organisationId), eq(schema.attachment.ownerId, r.id)));
    if (!a) throw new NotFoundError();
    const headerRaw = String(form.get("headerRow") ?? "");
    const mapping = Object.fromEntries(
      (["title", "author", "qty", "class", "isbn", "publisher", "edition"] as const).map((k) => [k, mappingField.parse(form.get(`map_${k}`))]).filter(([, v]) => v !== undefined),
    );
    const st = await stageRequestImport(getDb(), {
      requestId: r.id,
      attachmentId: a.id,
      filename: a.filename,
      bytes: await getObject(a.storageKey),
      kind: "spreadsheet",
      sheet: String(form.get("sheet") ?? "") || null,
      headerRow: headerRaw === "none" ? null : headerRaw === "" ? undefined : Number(headerRaw),
      mapping,
      actorId: s.user.id,
    });
    target = `/school/requests/${r.ref}/import/${st.batchId}${st.duplicate ? "?again=1" : ""}`;
    return null;
  });
  if (target) redirect(target);
  return res;
}

export async function importRowAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  return guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const op = z.enum(["qty", "edition", "source", "skip", "unskip", "keep"]).parse(form.get("op"));
    const base = { batchId: z.string().uuid().parse(form.get("batchId")), requestId: r.id, rowId: z.string().uuid().parse(form.get("rowId")) };
    if (op === "qty") await updateImportRow(getDb(), { ...base, qty: z.coerce.number().int("Use a whole number").min(1, "Enter at least 1").parse(form.get("qty")) });
    if (op === "edition") await updateImportRow(getDb(), { ...base, editionId: z.string().uuid().parse(form.get("editionId")) });
    if (op === "source") await updateImportRow(getDb(), { ...base, askSource: true });
    if (op === "skip") await updateImportRow(getDb(), { ...base, skip: true });
    if (op === "unskip") await updateImportRow(getDb(), { ...base, skip: false });
    if (op === "keep") await updateImportRow(getDb(), { ...base, keepRepeat: true });
    revalidatePath(`/school/requests/${r.ref}/import/${base.batchId}`);
    return { ok: true };
  });
}

export async function commitImportAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  let target: string | null = null;
  const res = await guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const batchId = z.string().uuid().parse(form.get("batchId"));
    const out = await commitRequestImport(getDb(), { batchId, requestId: r.id, actor: { id: s.user.id, type: "school" } });
    target = `/school/requests/${r.ref}?imported=${out.alreadyCommitted ? "again" : out.added}`;
    return null;
  });
  if (target) redirect(target);
  return res;
}

export async function discardImportAction(form: FormData) {
  const s = await signedIn();
  const { r } = await myRequest(s.user.id, String(form.get("requestId")));
  await discardRequestImport(getDb(), { batchId: z.string().uuid().parse(form.get("batchId")), requestId: r.id });
  redirect(`/school/requests/${r.ref}`);
}

export async function lineAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  return guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const op = z.enum(["qty", "edition", "remove", "restore", "keep", "source"]).parse(form.get("op"));
    const lineId = z.string().uuid().parse(form.get("lineId"));
    const base = { lineId, actor: { id: s.user.id, type: "school" as const }, organisationId: r.organisationId, reason: String(form.get("reason") ?? "").trim() || null };
    if (op === "qty") await changeLine(getDb(), { ...base, qty: z.coerce.number().int("Use a whole number").min(1, "Enter at least 1").max(100_000).parse(form.get("qty")) });
    if (op === "edition") {
      const editionId = z.string().uuid().parse(form.get("editionId"));
      const [l] = await getDb().select().from(schema.requestLine).where(and(eq(schema.requestLine.id, lineId), eq(schema.requestLine.organisationId, r.organisationId)));
      if (!l || !l.matchCandidates.includes(editionId)) throw new DomainError("bad_choice", "Choose one of the listed editions");
      await changeLine(getDb(), { ...base, editionId });
    }
    if (op === "source") await changeLine(getDb(), { ...base, matchStatus: "needs_review" });
    if (op === "remove") await changeLine(getDb(), { ...base, lineStatus: "excluded" });
    if (op === "restore") await changeLine(getDb(), { ...base, lineStatus: "open" });
    if (op === "keep") await changeLine(getDb(), { ...base, keepRepeat: true });
    revalidatePath(`/school/requests/${r.ref}`);
    return { ok: true, message: "Saved." };
  });
}

export async function requestStatusAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  return guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const op = z.enum(["submit", "confirm"]).parse(form.get("op"));
    if (op === "submit") {
      await orgAccess(getDb(), s.user.id, r.organisationId, ["buyer", "approver"]);
      await submitRequest(getDb(), { requestId: r.id, userId: s.user.id, organisationId: r.organisationId });
    } else {
      await orgAccess(getDb(), s.user.id, r.organisationId, ["approver", "buyer"]);
      await schoolConfirmRequest(getDb(), { requestId: r.id, userId: s.user.id, organisationId: r.organisationId });
    }
    revalidatePath(`/school/requests/${r.ref}`);
    return { ok: true, message: op === "submit" ? "Sent. Bookdemics will review your list and reply here." : "Thank you. Your list is confirmed; we'll prepare your quote." };
  });
}

export async function messageAction(_prev: SchoolActionState, form: FormData): Promise<SchoolActionState> {
  return guard(async () => {
    const s = await signedIn();
    const { r } = await myRequest(s.user.id, String(form.get("requestId")));
    const body = z.string().trim().min(1, "Write a message").max(2000).parse(form.get("body"));
    await addRequestMessage(getDb(), { requestId: r.id, actor: { id: s.user.id, type: "school" }, body, organisationId: r.organisationId });
    revalidatePath(`/school/requests/${r.ref}`);
    return { ok: true, message: "Sent." };
  });
}

export async function dismissWelcomeAction(form: FormData) {
  const s = await signedIn();
  const { r } = await myRequest(s.user.id, String(form.get("requestId")));
  await getDb().update(schema.request).set({ welcomeSeenAt: new Date() }).where(eq(schema.request.id, r.id));
  redirect(`/school/requests/${r.ref}`);
}
