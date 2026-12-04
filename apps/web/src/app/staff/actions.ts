"use server";
/**
 * Staff Console server actions (STF-*, ORD-009, INV-*, CAT-*). Roles are checked on every
 * call; inputs are validated with Zod; domain errors are returned as plain messages.
 */
import { parseNaira } from "@bookdemics/core";
import {
  cancelOrder,
  commitCatalogueImport,
  discardImport,
  dispatchShipment,
  DomainError,
  getDb,
  inventory,
  markPreparing,
  markShipmentDelivered,
  recordManualPayment,
  recordReturn,
  schema,
  stageCatalogueImport,
  writeAudit,
} from "@bookdemics/db";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { HttpError } from "@/lib/authz";
import { staffAction, type StaffActionState } from "@/lib/staff";

async function guard<T>(fn: () => Promise<T>): Promise<StaffActionState | T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof DomainError) return { error: err.message };
    if (err instanceof HttpError) return { error: err.status === 401 ? "Your session ended. Sign in again." : "Your role can't do this." };
    if (err instanceof z.ZodError) return { error: err.issues[0]?.message ?? "Check the form and try again." };
    throw err;
  }
}

const uuid = z.string().uuid();

// ───────────── Orders ─────────────

export async function orderAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const res = await guard(async () => {
    const op = z.enum(["prepare", "dispatch_all", "dispatch_some", "deliver", "cancel"]).parse(form.get("op"));
    const orderId = uuid.parse(form.get("orderId"));
    const ref = z.string().parse(form.get("ref"));
    const db = getDb();
    if (op === "cancel") {
      const ctx = await staffAction(["fulfilment", "finance"]);
      const reason = z.string().trim().min(3, "Give a reason for cancelling").max(300).parse(form.get("reason"));
      await cancelOrder(db, { orderId, actorId: ctx.session.user.id, reason });
      revalidatePath(`/staff/orders/${ref}`);
      return { ok: true, message: "Order cancelled. Reserved copies are back in stock." };
    }
    const ctx = await staffAction("fulfilment");
    const actorId = ctx.session.user.id;
    if (op === "prepare") await markPreparing(db, orderId, actorId);
    if (op === "dispatch_all" || op === "dispatch_some") {
      const carrier = z.string().trim().max(100).optional().parse(form.get("carrier") || undefined);
      let lines: Array<{ orderLineId: string; qty: number }> | undefined;
      if (op === "dispatch_some") {
        lines = [];
        for (const [k, v] of form.entries()) {
          if (!k.startsWith("qty:")) continue;
          const qty = z.coerce.number().int().min(0, "Quantities can't be negative").parse(v);
          if (qty > 0) lines.push({ orderLineId: uuid.parse(k.slice(4)), qty });
        }
        if (lines.length === 0) throw new DomainError("nothing_to_dispatch", "Enter at least one quantity to send");
      }
      const r = await dispatchShipment(db, { orderId, actorId, carrier: carrier ?? null, lines });
      revalidatePath(`/staff/orders/${ref}`);
      return { ok: true, message: `Shipment ${r.seq} dispatched.` };
    }
    if (op === "deliver") {
      const shipmentId = uuid.parse(form.get("shipmentId"));
      await markShipmentDelivered(db, { shipmentId, actorId });
    }
    revalidatePath(`/staff/orders/${ref}`);
    return { ok: true, message: "Saved." };
  });
  return res as StaffActionState;
}

const paymentSchema = z.object({
  orderId: uuid,
  ref: z.string(),
  idempotencyKey: z.string().min(8).max(80),
  amount: z.string().trim().min(1, "Enter the amount received"),
  method: z.enum(["transfer", "cash", "pos", "cheque"]),
  reference: z.string().trim().max(120).optional(),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date it was paid"),
  note: z.string().trim().max(500).optional(),
});

/** PAY-003: record a payment received outside the site. Idempotent per form render. */
export async function recordPaymentAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const res = await guard(async () => {
    const ctx = await staffAction("finance");
    const p = paymentSchema.parse(Object.fromEntries(form));
    let amountKobo: bigint;
    try {
      amountKobo = parseNaira(p.amount);
    } catch {
      throw new DomainError("invalid_amount", "Enter the amount in naira, for example 6500");
    }
    const r = await recordManualPayment(getDb(), {
      idempotencyKey: p.idempotencyKey,
      orderId: p.orderId,
      amountKobo,
      method: p.method,
      reference: p.reference || null,
      paidAt: new Date(`${p.paidOn}T12:00:00+01:00`),
      note: p.note || null,
      actorId: ctx.session.user.id,
    });
    revalidatePath(`/staff/orders/${p.ref}`);
    return { ok: true, message: `Payment recorded. Order is now ${r.paymentStatus.replace("_", " ")}.` };
  });
  return res as StaffActionState;
}

export async function returnAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const res = await guard(async () => {
    const ctx = await staffAction("fulfilment");
    const p = z
      .object({
        orderLineId: uuid,
        ref: z.string(),
        qty: z.coerce.number().int().min(1, "Return at least one copy"),
        resaleable: z.enum(["yes", "no"]),
        reason: z.string().trim().min(3, "Give a reason").max(200),
      })
      .parse(Object.fromEntries(form));
    await recordReturn(getDb(), { orderLineId: p.orderLineId, qty: p.qty, resaleable: p.resaleable === "yes", reason: p.reason, actorId: ctx.session.user.id });
    revalidatePath(`/staff/orders/${p.ref}`);
    return { ok: true, message: p.resaleable === "yes" ? "Return recorded and copies put back in stock." : "Return recorded (not resaleable)." };
  });
  return res as StaffActionState;
}

// ───────────── Stock ─────────────

export async function adjustStockAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const res = await guard(async () => {
    const ctx = await staffAction(["catalogue", "fulfilment"]);
    const p = z
      .object({
        editionId: uuid,
        idempotencyKey: z.string().min(8).max(80),
        kind: z.enum(["receipt", "adjustment"]),
        delta: z.coerce.number().int("Use a whole number").refine((n) => n !== 0, "Enter a quantity other than zero").refine((n) => Math.abs(n) <= 100_000, "That quantity is too large"),
        reason: z.string().trim().min(2, "Choose a reason").max(60),
        note: z.string().trim().max(300).optional(),
      })
      .parse(Object.fromEntries(form));
    if (p.kind === "receipt" && p.delta < 0) throw new DomainError("invalid_qty", "A goods receipt must add copies");
    const r = await getDb().transaction((tx) =>
      inventory.adjustOnHand(tx, {
        editionId: p.editionId,
        delta: p.delta,
        type: p.kind,
        reasonCode: p.reason,
        note: p.note || null,
        actorId: ctx.session.user.id,
        idempotencyKey: `stock:${p.idempotencyKey}`,
      }),
    );
    revalidatePath("/staff/stock");
    return { ok: true, message: r.applied ? `Saved. On hand is now ${r.onHand} (${r.reserved} reserved).` : "Already saved." };
  });
  return res as StaffActionState;
}

// ───────────── Catalogue import ─────────────

export async function stageImportAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  let batchId: string | null = null;
  const res = await guard(async () => {
    const ctx = await staffAction("catalogue");
    const file = form.get("file");
    let text = String(form.get("text") ?? "");
    let filename = "pasted.csv";
    if (file instanceof File && file.size > 0) {
      if (file.size > 5 * 1024 * 1024) throw new DomainError("too_large", "Files up to 5 MB, please. Split larger catalogues.");
      if (!/\.csv$/i.test(file.name)) throw new DomainError("bad_type", "Upload a .csv file. In Excel, use Save As → CSV UTF-8.");
      text = await file.text();
      filename = file.name;
    }
    text = text.replace(/^﻿/, "");
    if (!text.trim()) throw new DomainError("empty", "Choose a CSV file or paste rows from the template.");
    const r = await stageCatalogueImport(getDb(), { filename, text, actorId: ctx.session.user.id });
    batchId = r.batchId;
    return null;
  });
  if (batchId) redirect(`/staff/catalogue/import/${batchId}`);
  return res as StaffActionState;
}

export async function commitImportAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const res = await guard(async () => {
    const ctx = await staffAction("catalogue");
    const id = uuid.parse(form.get("batchId"));
    const r = await commitCatalogueImport(getDb(), id, ctx.session.user.id);
    revalidatePath(`/staff/catalogue/import/${id}`);
    if (r.alreadyCommitted) return { ok: true, message: "This import was already committed." };
    return { ok: true, message: `Imported: ${r.created} new, ${r.updated} updated, ${r.received} copies received, ${r.skipped} rows skipped.` };
  });
  return res as StaffActionState;
}

export async function discardImportAction(form: FormData) {
  await staffAction("catalogue");
  const id = uuid.parse(form.get("batchId"));
  await discardImport(getDb(), id);
  redirect("/staff/catalogue/import");
}

// ───────────── Enquiries and zones ─────────────

export async function enquiryStatusAction(form: FormData) {
  const ctx = await staffAction("sales_sourcing");
  const id = uuid.parse(form.get("id"));
  const status = z.enum(["new", "in_progress", "quoted", "closed"]).parse(form.get("status"));
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.update(schema.sourcingEnquiry).set({ status }).where(eq(schema.sourcingEnquiry.id, id));
    await writeAudit(tx, { actorId: ctx.session.user.id, action: "enquiry.status", entityType: "sourcing_enquiry", entityId: id, after: { status } });
  });
  revalidatePath("/staff/enquiries");
}

export async function zoneAction(_prev: StaffActionState, form: FormData): Promise<StaffActionState> {
  const res = await guard(async () => {
    const ctx = await staffAction("admin");
    const p = z
      .object({
        id: uuid,
        fee: z.string().trim(),
        eta: z.string().trim().min(2, "Enter a delivery estimate").max(80),
        active: z.literal("on").optional(),
        podEligible: z.literal("on").optional(),
      })
      .parse(Object.fromEntries(form));
    let feeKobo: bigint;
    try {
      feeKobo = parseNaira(p.fee || "0");
    } catch {
      throw new DomainError("invalid_amount", "Enter the fee in naira, for example 2500");
    }
    if (feeKobo < 0n) throw new DomainError("invalid_amount", "Fees can't be negative");
    const db = getDb();
    await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.deliveryZone).where(eq(schema.deliveryZone.id, p.id)).for("update");
      if (!before) throw new DomainError("not_found", "Zone not found");
      const after = { feeKobo, eta: p.eta, active: p.active === "on", podEligible: p.podEligible === "on" && before.kind === "delivery" };
      await tx.update(schema.deliveryZone).set(after).where(eq(schema.deliveryZone.id, p.id));
      await writeAudit(tx, {
        actorId: ctx.session.user.id,
        action: "delivery_zone.updated",
        entityType: "delivery_zone",
        entityId: p.id,
        before: { feeKobo: before.feeKobo.toString(), eta: before.eta, active: before.active, podEligible: before.podEligible },
        after: { ...after, feeKobo: feeKobo.toString() },
      });
    });
    revalidatePath("/staff/settings/zones");
    return { ok: true, message: "Zone saved." };
  });
  return res as StaffActionState;
}
