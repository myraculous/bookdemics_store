/**
 * Paystack webhook (PAY-002, INV-RULE-06). Signature-checked, stored once per event,
 * then re-verified with the Paystack API before anything is marked paid.
 */
import { confirmOnlinePayment, getDb, schema } from "@bookdemics/db";
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { validWebhookSignature, verifyTransaction } from "@/lib/payments/paystack";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validWebhookSignature(raw, req.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  const body = JSON.parse(raw) as { event: string; data?: { id?: number; reference?: string } };
  const eventId = `${body.event}:${body.data?.id ?? createHash("sha256").update(raw).digest("hex")}`;
  const db = getDb();
  const inserted = await db
    .insert(schema.webhookEvent)
    .values({ provider: "paystack", eventId, payload: body })
    .onConflictDoNothing()
    .returning({ id: schema.webhookEvent.id });
  if (inserted.length === 0) return NextResponse.json({ ok: true, duplicate: true });
  if (body.event === "charge.success" && body.data?.reference) {
    const v = await verifyTransaction(body.data.reference);
    if (v?.success) {
      await confirmOnlinePayment(db, { paymentReference: body.data.reference, provider: "paystack", providerReference: v.providerReference, amountKobo: v.amountKobo, paidAt: v.paidAt });
    }
  }
  return NextResponse.json({ ok: true });
}
