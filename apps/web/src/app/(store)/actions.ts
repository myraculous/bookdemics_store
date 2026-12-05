"use server";
/**
 * Public store server actions. All input is validated here (SEC-001); prices, stock,
 * fees and payment eligibility are recomputed on the server (PUB-008).
 */
import { normaliseNgPhone } from "@bookdemics/core";
import {
  addToCart,
  cartView,
  confirmContactVerification,
  DomainError,
  emitServerEvent,
  getDb,
  OutOfStockError,
  paymentOptions,
  placeOrder,
  schema,
  setCartQty,
  startContactVerification,
  editionsByIds,
} from "@bookdemics/db";
import { computeTotals, type PriceChange } from "@bookdemics/core";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { codeEmail, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { allowTestPayments } from "@/lib/flags";
import { paystackConfigured } from "@/lib/payments/paystack";
import { ensureAnonId, visitorAttribution } from "@/lib/visitor";

export type ActionState = { ok?: boolean; error?: string; message?: string } | null;

const addSchema = z.object({ editionId: z.string().uuid(), qty: z.coerce.number().int().min(1).max(500), next: z.enum(["cart", "stay"]).default("stay") });

export async function addToCartAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = addSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Choose a quantity between 1 and 500." };
  const anonymousId = await ensureAnonId();
  try {
    await addToCart(getDb(), { anonymousId, userId: null, editionId: parsed.data.editionId, qty: parsed.data.qty });
  } catch (err) {
    if (err instanceof DomainError) return { error: err.message };
    throw err;
  }
  revalidatePath("/", "layout");
  if (parsed.data.next === "cart") redirect("/cart");
  return { ok: true, message: "Added to your cart." };
}

export async function updateCartQtyAction(form: FormData) {
  const editionId = z.string().uuid().parse(form.get("editionId"));
  const qty = z.coerce.number().int().min(0).max(500).parse(form.get("qty"));
  const anonymousId = await ensureAnonId();
  await setCartQty(getDb(), anonymousId, editionId, qty);
  revalidatePath("/", "layout");
}

const enquirySchema = z.object({
  editionId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  requestedText: z.string().max(300).optional(),
  qty: z.coerce.number().int().min(1).max(5000),
  neededBy: z.string().max(40).optional(),
  name: z.string().trim().min(2, "Enter your name").max(100),
  phone: z.string().trim(),
  email: z.string().trim().email().optional().or(z.literal("").transform(() => undefined)),
});

/** PUB-011 sourcing enquiry. */
export async function sourcingEnquiryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = enquirySchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const phone = normaliseNgPhone(parsed.data.phone);
  if (!phone) return { error: "Enter a Nigerian phone number, for example 0803 000 0000." };
  if (!parsed.data.editionId && !parsed.data.requestedText) return { error: "Tell us which book you need." };
  const anonymousId = await ensureAnonId();
  const db = getDb();
  await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(schema.sourcingEnquiry)
      .values({
        editionId: parsed.data.editionId ?? null,
        requestedText: parsed.data.requestedText ?? null,
        qty: parsed.data.qty,
        neededBy: parsed.data.neededBy ?? null,
        contactName: parsed.data.name,
        contactPhone: phone,
        contactEmail: parsed.data.email ?? null,
        anonymousId,
      })
      .returning({ id: schema.sourcingEnquiry.id });
    await emitServerEvent(tx, {
      name: "sourcing_enquiry_submitted",
      eventId: `sourcing_enquiry_submitted:${row!.id}`,
      anonymousId,
      channel: "public",
      props: { qty: parsed.data.qty, sku_id: parsed.data.editionId ?? null },
    });
  });
  return { ok: true, message: "Thanks. We'll check with our suppliers and contact you, usually within 3–5 days." };
}

// ─────────────── Checkout ───────────────

export interface CheckoutQuote {
  ok: true;
  totals: { subtotal: string; delivery: string; total: string };
  methods: Array<{ id: string; label: string; available: boolean; note?: string; reason?: string }>;
  contactVerified: boolean;
  zoneKind: string | null;
}

/** Recalculate fee, total and payment options when zone, phone or email changes. */
export async function quoteCheckoutAction(input: { zoneId: string | null; phone: string; email?: string }): Promise<CheckoutQuote | { ok: false; error: string }> {
  const anonymousId = await ensureAnonId();
  const db = getDb();
  const cart = await cartView(db, anonymousId);
  if (cart.lines.length === 0) return { ok: false, error: "Your cart is empty." };
  const zone = input.zoneId ? (await db.select().from(schema.deliveryZone).where(eq(schema.deliveryZone.id, input.zoneId)))[0] : undefined;
  const totals = computeTotals(
    cart.lines.map((l) => ({ editionId: l.card.editionId, qty: l.qty, unitPriceKobo: l.card.priceKobo })),
    zone?.feeKobo ?? 0n,
  );
  const phone = normaliseNgPhone(input.phone);
  const opts = await paymentOptions(db, {
    zoneId: zone?.id ?? null,
    totalKobo: totals.totalKobo,
    allLinesInStock: cart.lines.every((l) => l.shortBy === 0),
    phone,
    email: validEmail(input.email),
    anonymousId,
    paystackConfigured: paystackConfigured(),
    allowTestPayments: allowTestPayments(),
  });
  return {
    ok: true,
    totals: { subtotal: totals.subtotalKobo.toString(), delivery: totals.deliveryFeeKobo.toString(), total: totals.totalKobo.toString() },
    methods: opts.methods,
    contactVerified: opts.contactVerified,
    zoneKind: zone?.kind ?? null,
  };
}

const validEmail = (v: string | undefined | null) => {
  const e = (v ?? "").trim().toLowerCase();
  return z.string().email().safeParse(e).success ? e : null;
};

/** BR-POD: confirm the buyer's email with a one-time code before pay on delivery (D-019: email, not SMS). */
export async function sendPodCodeAction(emailInput: string): Promise<{ ok: boolean; error?: string; message?: string }> {
  const email = validEmail(emailInput);
  if (!email) return { ok: false, error: "Enter your email address first." };
  const anonymousId = await ensureAnonId();
  const code = await startContactVerification(getDb(), anonymousId, email, env().DEMO_OTP);
  try {
    await sendEmail({ to: email, ...codeEmail(code, "pay-on-delivery") });
  } catch {
    return { ok: false, error: "We couldn't send the email. Check the address or choose another way to pay." };
  }
  return { ok: true, message: `We emailed a 6-digit code to ${email}.` };
}

export async function verifyPodCodeAction(emailInput: string, code: string): Promise<{ ok: boolean; error?: string }> {
  const email = validEmail(emailInput);
  if (!email || !/^\d{6}$/.test(code)) return { ok: false, error: "Enter the 6-digit code." };
  const anonymousId = await ensureAnonId();
  const ok = await confirmContactVerification(getDb(), anonymousId, email, code);
  return ok ? { ok: true } : { ok: false, error: "That code didn't match. Check it or send a new one." };
}

const submitSchema = z.object({
  idempotencyKey: z.string().uuid(),
  name: z.string().trim().min(2, "Enter your name").max(100),
  phone: z.string().trim().min(7, "Enter your phone number"),
  email: z.string().trim().email("Enter a valid email or leave it blank").optional().or(z.literal("").transform(() => undefined)),
  zoneId: z.string().uuid({ message: "Choose a delivery option" }),
  line1: z.string().trim().max(200).optional(),
  area: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  landmark: z.string().trim().max(200).optional(),
  paymentMethod: z.enum(["paystack", "test", "manual_transfer", "pod"], { message: "Choose how you'll pay" }),
  expectedTotal: z.string().regex(/^\d+$/),
  lines: z.string(),
});

export type SubmitState =
  | null
  | { status: "error"; error: string; field?: string }
  | { status: "changed"; changes: Array<PriceChange & { title: string }> }
  | { status: "out_of_stock"; items: Array<{ title: string; available: number }> };

export async function submitOrderAction(_prev: SubmitState, form: FormData): Promise<SubmitState> {
  const parsed = submitSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { status: "error", error: issue.message, field: String(issue.path[0]) };
  }
  const d = parsed.data;
  const phone = normaliseNgPhone(d.phone);
  if (!phone) return { status: "error", error: "Enter a Nigerian phone number, for example 0803 000 0000.", field: "phone" };
  const lines = z
    .array(z.object({ editionId: z.string().uuid(), qty: z.number().int().min(1).max(500), unitPriceKobo: z.string().regex(/^\d+$/) }))
    .min(1)
    .parse(JSON.parse(d.lines))
    .map((l) => ({ ...l, unitPriceKobo: BigInt(l.unitPriceKobo) }));
  const anonymousId = await ensureAnonId();
  const db = getDb();
  const cart = await cartView(db, anonymousId);
  try {
    const result = await placeOrder(db, {
      idempotencyKey: d.idempotencyKey,
      anonymousId,
      userId: null,
      cartId: cart.cartId,
      lines,
      contact: { name: d.name, phone, email: d.email ?? null },
      zoneId: d.zoneId,
      address: d.line1 ? { line1: d.line1, area: d.area, city: d.city, landmark: d.landmark } : null,
      paymentMethod: d.paymentMethod,
      expectedTotalKobo: BigInt(d.expectedTotal),
      attribution: await visitorAttribution(anonymousId),
      paystackConfigured: paystackConfigured(),
      allowTestPayments: allowTestPayments(),
    });
    if (result.status === "rejected") return { status: "error", error: result.reason };
    if (result.status === "changed") {
      const cards = await editionsByIds(db, result.changes.map((c) => c.editionId));
      return { status: "changed", changes: result.changes.map((c) => ({ ...c, title: cards.find((x) => x.editionId === c.editionId)?.titleName ?? "A book" })) };
    }
    revalidatePath("/", "layout");
    redirect(result.paymentMethod === "pod" ? `/orders/${result.orderRef}?placed=1` : `/checkout/pay/${result.orderRef}`);
  } catch (err) {
    if (err instanceof OutOfStockError) {
      const cards = await editionsByIds(db, err.shortages.map((s) => s.editionId));
      return {
        status: "out_of_stock",
        items: err.shortages.map((s) => ({ title: cards.find((c) => c.editionId === s.editionId)?.titleName ?? "A book", available: s.available })),
      };
    }
    throw err;
  }
}
