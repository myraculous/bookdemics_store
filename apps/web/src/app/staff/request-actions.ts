"use server";
/** Staff intake and request workspace actions (S-STF-02/03, INT-003…006, INT-010…012, GRW-002). */
import { normaliseIsbn, parseBooklistText } from "@bookdemics/core";
import {
  addInternalNote,
  addLines,
  addRequestMessage,
  attachFileToRequest,
  changeLine,
  createInvitation,
  createRequest,
  createSchoolByStaff,
  DomainError,
  getDb,
  importFileAsLines,
  inviteMessage,
  NotFoundError,
  recordWhatsappFallback,
  revokeInvitation,
  saveTranscript,
  schema,
  setOrganisationStatus,
  staffRequestAction,
} from "@bookdemics/db";
import { eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { HttpError } from "@/lib/authz";
import { env } from "@/lib/env";
import { staffAction, type StaffActionState } from "@/lib/staff";
import { storeUpload } from "@/lib/uploads";

async function guard(fn: () => Promise<StaffActionState>): Promise<StaffActionState> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof NotFoundError) return { error: "Not found. It may have been removed." };
    if (err instanceof DomainError) return { error: err.message };
    if (err instanceof HttpError) return { error: err.status === 401 ? "Your session ended. Sign in again." : "Your role can't do this." };
    if (err instanceof z.ZodError) return { error: err.issues[0]?.message ?? "Check the form and try again." };
    throw err;
  }
}

const uuid = z.string().uuid();

async function requestById(id: string) {
  const [r] = await getDb().select().from(schema.request).where(eq(schema.request.id, uuid.parse(id)));
  if (!r) throw new NotFoundError();
  return r;
}

async function attachFiles(files: File[], r: { id: string; organisationId: string }, staffId: string) {
  const out: string[] = [];
  for (const f of files.filter((x) => x.size > 0).slice(0, 10)) {
    const { attachment, bytes } = await storeUpload(f, { userId: staffId, organisationId: r.organisationId });
    await getDb().transaction((tx) => attachFileToRequest(tx, { attachmentId: attachment.id, requestId: r.id, actor: { id: staffId, type: "staff" } }));
    if (attachment.kind === "spreadsheet" || (attachment.kind === "document" && /\.(docx|txt)$/i.test(attachment.filename))) {
      const res = await importFileAsLines(getDb(), { requestId: r.id, attachmentId: attachment.id, filename: attachment.filename, bytes, kind: attachment.kind, actorId: staffId });
      out.push(`${attachment.filename}: ${res.duplicate ? "already imported" : `${res.added} lines`}`);
    } else out.push(`${attachment.filename}: attached`);
  }
  return out;
}

const intakeSchema = z.object({
  organisationId: z.string().optional(),
  newSchoolName: z.string().trim().max(150).optional(),
  newSchoolCity: z.string().trim().max(60).optional(),
  source: z.enum(["whatsapp", "phone", "email", "walk_in"]),
  title: z.string().trim().min(2, "Give the request a name, for example Primary 3 list").max(120),
  pasted: z.string().max(50_000).optional(),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("").transform(() => undefined)),
});

/** S-STF-02: create a request for a school from a WhatsApp/phone/email message. */
export async function intakeAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  let ref: string | null = null;
  const res = await guard(async () => {
    const ctx = await staffAction(["sales_sourcing"]);
    const staffId = ctx.session.user.id;
    const p = intakeSchema.parse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
    if (!p.organisationId && !p.newSchoolName) throw new DomainError("school", "Choose a school or enter a new school's name");
    const pasted = p.pasted?.trim() ?? "";
    const parsed = pasted ? parseBooklistText(pasted) : { lines: [], ignored: [] };
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (!parsed.lines.length && !files.length) throw new DomainError("empty", "Paste the message or attach the files the school sent");
    const r = await getDb().transaction(async (tx) => {
      const orgId = p.organisationId ? uuid.parse(p.organisationId) : (await createSchoolByStaff(tx, { staffId, name: p.newSchoolName!, city: p.newSchoolCity || "Abuja", schoolLevels: [] })).id;
      const created = await createRequest(tx, { organisationId: orgId, title: p.title, intakeSource: p.source, actor: { id: staffId, type: "staff" }, sourceText: pasted || null, deliveryDeadline: p.deadline ?? null });
      await tx.update(schema.request).set({ status: "in_review" }).where(eq(schema.request.id, created.id));
      if (parsed.lines.length) await addLines(tx, created.id, parsed.lines);
      return created;
    });
    await attachFiles(files, r, staffId);
    await getDb().insert(schema.requestEvent).values({ requestId: r.id, organisationId: r.organisationId, kind: "status", actorId: staffId, actorType: "staff", body: `${parsed.lines.length} lines read from the message${parsed.ignored.length ? `, ${parsed.ignored.length} chat lines skipped` : ""}` });
    ref = r.ref;
    return null;
  });
  if (ref) redirect(`/staff/requests/${ref}`);
  return res;
}

export async function staffAddLinesAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  return guard(async () => {
    await staffAction(["sales_sourcing"]);
    const r = await requestById(String(form.get("requestId")));
    const text = z.string().trim().min(2, "Paste at least one line").max(50_000).parse(form.get("text"));
    const { lines, ignored } = parseBooklistText(text, String(form.get("section") ?? "").trim() || null);
    if (!lines.length) throw new DomainError("no_lines", "No book lines found in that text");
    const n = await getDb().transaction((tx) => addLines(tx, r.id, lines));
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, message: `Added ${n} lines${ignored.length ? ` (${ignored.length} skipped as chat)` : ""}.` };
  });
}

export async function staffUploadAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  return guard(async () => {
    const ctx = await staffAction(["sales_sourcing"]);
    const r = await requestById(String(form.get("requestId")));
    const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    if (!files.length) throw new DomainError("no_file", "Choose a file");
    const out = await attachFiles(files, r, ctx.session.user.id);
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, message: out.join(" · ") };
  });
}

async function editionByCode(code: string) {
  const c = code.trim();
  const isbn = normaliseIsbn(c);
  const [e] = await getDb()
    .select({ id: schema.edition.id })
    .from(schema.edition)
    .where(isbn ? or(eq(schema.edition.isbn13, isbn), eq(schema.edition.sku, c)) : eq(schema.edition.sku, c));
  if (!e) throw new DomainError("not_found", "No edition with that ISBN or SKU");
  return e.id;
}

export async function staffLineAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  return guard(async () => {
    const ctx = await staffAction(["sales_sourcing"]);
    const r = await requestById(String(form.get("requestId")));
    const op = z.enum(["qty", "edition", "code", "remove", "restore", "keep", "source", "section", "correction"]).parse(form.get("op"));
    const base = { lineId: uuid.parse(form.get("lineId")), actor: { id: ctx.session.user.id, type: "staff" as const }, organisationId: r.organisationId, reason: String(form.get("reason") ?? "").trim() || null };
    const db = getDb();
    if (op === "qty") await changeLine(db, { ...base, qty: z.coerce.number().int("Whole numbers only").min(1).parse(form.get("qty")) });
    if (op === "edition") await changeLine(db, { ...base, editionId: uuid.parse(form.get("editionId")) });
    if (op === "code") await changeLine(db, { ...base, editionId: await editionByCode(z.string().min(3, "Enter an ISBN or SKU").parse(form.get("code"))) });
    if (op === "source") await changeLine(db, { ...base, matchStatus: "needs_review" });
    if (op === "remove") await changeLine(db, { ...base, lineStatus: "excluded" });
    if (op === "restore") await changeLine(db, { ...base, lineStatus: "open" });
    if (op === "keep") await changeLine(db, { ...base, keepRepeat: true });
    if (op === "section") await changeLine(db, { ...base, section: z.string().trim().min(1).max(60).parse(form.get("section")) });
    if (op === "correction") {
      // INT-010 "Add correction from this note"
      const offset = String(form.get("offset") ?? "").trim();
      await changeLine(db, {
        ...base,
        qty: z.coerce.number().int("Whole numbers only").min(1, "Enter the corrected quantity").parse(form.get("qty")),
        source: "voice_note",
        attachmentId: uuid.parse(form.get("attachmentId")),
        audioOffsetS: offset ? z.coerce.number().int().min(0).max(36_000).parse(offset) : null,
        reason: base.reason ?? "From voice note",
      });
    }
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, message: "Saved." };
  });
}

export async function staffStatusAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  return guard(async () => {
    const ctx = await staffAction(["sales_sourcing"]);
    const r = await requestById(String(form.get("requestId")));
    const action = z.enum(["pick_up", "ask_clarification", "share_for_confirmation", "confirm", "cancel"]).parse(form.get("action"));
    const res = await staffRequestAction(getDb(), { requestId: r.id, staffId: ctx.session.user.id, action, message: String(form.get("message") ?? "") });
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, message: `Request is now ${res.status.replaceAll("_", " ")}.` };
  });
}

export type InviteState = { ok?: boolean; error?: string; text?: string; link?: string; whatsapp?: string | null } | null;

/** DF-06 step 1: invitation link + copyable WhatsApp message (C-11). The raw token is shown once, here. */
export async function inviteAction(_prev: InviteState, form: FormData): Promise<InviteState> {
  try {
    const ctx = await staffAction(["sales_sourcing"]);
    const r = await requestById(String(form.get("requestId")));
    const roles = form.getAll("roles").map(String).filter((x): x is "buyer" | "approver" | "org_admin" => ["buyer", "approver", "org_admin"].includes(x));
    const res = await createInvitation(getDb(), {
      organisationId: r.organisationId,
      requestId: r.id,
      contactName: String(form.get("contactName") ?? ""),
      phone: String(form.get("phone") ?? "").trim() || null,
      email: String(form.get("email") ?? "").trim() || null,
      roles: roles.length ? roles : ["approver"],
      staffId: ctx.session.user.id,
      intakeSource: r.intakeSource,
    });
    const link = `${env().APP_URL}/invite/${res.token}`;
    const text = inviteMessage({ contactName: res.invitation.contactName, orgName: res.orgName, link, requestRef: r.ref });
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, text, link, whatsapp: res.invitation.phone ? `https://wa.me/${res.invitation.phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}` : null };
  } catch (err) {
    if (err instanceof DomainError) return { error: err.message };
    if (err instanceof HttpError) return { error: "Your role can't invite contacts." };
    throw err;
  }
}

export async function revokeInviteAction(form: FormData) {
  const ctx = await staffAction(["sales_sourcing"]);
  const r = await requestById(String(form.get("requestId")));
  await revokeInvitation(getDb(), { invitationId: uuid.parse(form.get("invitationId")), staffId: ctx.session.user.id });
  revalidatePath(`/staff/requests/${r.ref}`);
}

export async function transcriptAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  return guard(async () => {
    const ctx = await staffAction(["sales_sourcing"]);
    const r = await requestById(String(form.get("requestId")));
    const attachmentId = uuid.parse(form.get("attachmentId"));
    const [a] = await getDb().select().from(schema.attachment).where(eq(schema.attachment.id, attachmentId));
    if (!a || a.ownerId !== r.id) throw new NotFoundError();
    await saveTranscript(getDb(), { attachmentId, text: String(form.get("transcript") ?? ""), staffId: ctx.session.user.id });
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, message: "Transcript saved." };
  });
}

export async function noteAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  return guard(async () => {
    const ctx = await staffAction();
    const r = await requestById(String(form.get("requestId")));
    const kind = z.enum(["note", "message"]).parse(form.get("kind"));
    const body = String(form.get("body") ?? "");
    if (kind === "note") await addInternalNote(getDb(), { requestId: r.id, staffId: ctx.session.user.id, body });
    else await addRequestMessage(getDb(), { requestId: r.id, actor: { id: ctx.session.user.id, type: "staff" }, body });
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, message: kind === "note" ? "Note saved (staff only)." : "Message sent to the school." };
  });
}

export async function fallbackAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  return guard(async () => {
    const ctx = await staffAction(["sales_sourcing"]);
    const r = await requestById(String(form.get("requestId")));
    await recordWhatsappFallback(getDb(), {
      organisationId: r.organisationId,
      requestId: r.id,
      step: z.enum(schema.FALLBACK_STEPS).parse(form.get("step")),
      reasonCode: z.enum(["couldnt_sign_in", "no_smartphone", "prefers_whatsapp", "link_expired", "other"]).parse(form.get("reason")),
      note: String(form.get("note") ?? "").trim() || null,
      staffId: ctx.session.user.id,
    });
    revalidatePath(`/staff/requests/${r.ref}`);
    return { ok: true, message: "Recorded. Carry on with the school on WhatsApp." };
  });
}

export async function schoolStatusAction(form: FormData) {
  const ctx = await staffAction(["sales_sourcing", "admin"]);
  await setOrganisationStatus(getDb(), { organisationId: uuid.parse(form.get("organisationId")), status: z.enum(["active", "suspended"]).parse(form.get("status")), staffId: ctx.session.user.id });
  revalidatePath("/staff/schools");
}
