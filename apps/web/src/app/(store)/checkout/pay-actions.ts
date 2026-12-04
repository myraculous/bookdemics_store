"use server";
import { confirmOnlinePayment, getDb, orderDetail } from "@bookdemics/db";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/lib/env";
import { allowTestPayments } from "@/lib/flags";
import { initializeTransaction } from "@/lib/payments/paystack";
import { readAnonId } from "@/lib/visitor";

async function ownOrder(form: FormData) {
  const ref = z.string().min(5).max(40).parse(form.get("ref"));
  const d = await orderDetail(getDb(), { ref });
  if (!d || d.order.anonymousId !== (await readAnonId())) throw new Error("Order not found");
  return d.order;
}

/** Test provider (non-production only): behaves like a verified online payment. */
export async function payWithTestAction(form: FormData) {
  if (!allowTestPayments()) throw new Error("Test payments are disabled");
  const o = await ownOrder(form);
  if (o.paymentMethod !== "test" || !o.paymentReference) throw new Error("Not a test order");
  await confirmOnlinePayment(getDb(), {
    paymentReference: o.paymentReference,
    provider: "test",
    providerReference: `test-${o.paymentReference}`,
    amountKobo: o.totalKobo,
    paidAt: new Date(),
  });
  redirect(`/orders/${o.ref}?placed=1`);
}

export async function payWithPaystackAction(form: FormData) {
  const o = await ownOrder(form);
  if (o.paymentMethod !== "paystack" || !o.paymentReference) throw new Error("Not a Paystack order");
  const url = await initializeTransaction({
    reference: o.paymentReference,
    amountKobo: o.totalKobo,
    // Paystack requires an email; guests without one get a non-deliverable placeholder.
    email: o.contactEmail ?? `${o.contactPhone.replace(/\D/g, "")}@guest.bookdemics.invalid`,
    callbackUrl: `${env().APP_URL}/checkout/paystack/callback`,
    orderRef: o.ref,
  });
  redirect(url);
}
