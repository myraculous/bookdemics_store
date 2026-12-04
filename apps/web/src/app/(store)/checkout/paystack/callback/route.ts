/** Paystack redirects the shopper here; we verify server-side before confirming (PAY-002). */
import { confirmOnlinePayment, getDb, schema } from "@bookdemics/db";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { verifyTransaction } from "@/lib/payments/paystack";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const reference = new URL(req.url).searchParams.get("reference") ?? "";
  const [o] = await getDb().select().from(schema.order).where(eq(schema.order.paymentReference, reference));
  if (!o) return NextResponse.redirect(`${env().APP_URL}/track`);
  const v = await verifyTransaction(reference);
  if (v?.success) {
    await confirmOnlinePayment(getDb(), { paymentReference: reference, provider: "paystack", providerReference: v.providerReference, amountKobo: v.amountKobo, paidAt: v.paidAt });
    return NextResponse.redirect(`${env().APP_URL}/orders/${o.ref}?placed=1`);
  }
  return NextResponse.redirect(`${env().APP_URL}/checkout/pay/${o.ref}?failed=1`);
}
