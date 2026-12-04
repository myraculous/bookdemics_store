/** S-PUB-08 Payment handoff (PAY-001): Paystack redirect, test payment, or transfer instructions. */
import { getDb, getSetting, orderDetail } from "@bookdemics/db";
import { formatLagosDateTime, formatNaira } from "@bookdemics/core";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { readAnonId } from "@/lib/visitor";
import { payWithPaystackAction, payWithTestAction } from "../../pay-actions";

export const metadata: Metadata = { title: "Payment", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function PayPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const db = getDb();
  const d = await orderDetail(db, { ref });
  const anon = await readAnonId();
  if (!d || d.order.anonymousId !== anon) notFound();
  const o = d.order;
  if (o.status !== "pending_payment") redirect(`/orders/${o.ref}`);
  const instructions = await getSetting(db, "payments.manualTransferInstructions");
  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-3xl">Pay for order {o.ref}</h1>
      <p className="mt-2 text-lg">
        Total <span className="tabular font-semibold text-ink-900">{formatNaira(o.totalKobo)}</span>
      </p>
      {o.reservationExpiresAt ? (
        <p className="mt-1 text-sm text-ink-500">We&apos;re holding your books until {formatLagosDateTime(o.reservationExpiresAt)} (Lagos time).</p>
      ) : null}
      <div className="mt-6 space-y-4">
        {o.paymentMethod === "paystack" ? (
          <form action={payWithPaystackAction}>
            <input type="hidden" name="ref" value={o.ref} />
            <button className="min-h-12 w-full rounded-md bg-emerald-700 px-5 font-medium text-white hover:bg-emerald-600">Pay {formatNaira(o.totalKobo)} with Paystack</button>
          </form>
        ) : null}
        {o.paymentMethod === "test" ? (
          <>
            <InlineAlert tone="warning" title="Test payment">
              This is a test checkout. No money will move. Use it to try the full order flow.
            </InlineAlert>
            <form action={payWithTestAction}>
              <input type="hidden" name="ref" value={o.ref} />
              <button className="min-h-12 w-full rounded-md bg-emerald-700 px-5 font-medium text-white hover:bg-emerald-600">Approve test payment</button>
            </form>
          </>
        ) : null}
        {o.paymentMethod === "manual_transfer" ? (
          <InlineAlert tone="info" title="Pay by bank transfer">
            <p>{instructions}</p>
            <p className="mt-2">
              Amount: <strong className="tabular">{formatNaira(o.totalKobo)}</strong> · Reference: <strong>{o.ref}</strong>
            </p>
            <p className="mt-2">We&apos;ll confirm your order as soon as the transfer arrives.</p>
            <a href={`/orders/${o.ref}`} className="mt-2 inline-block font-medium underline">
              View your order
            </a>
          </InlineAlert>
        ) : null}
      </div>
    </main>
  );
}
