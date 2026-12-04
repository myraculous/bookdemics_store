/** S-PUB-09 confirmation and S-PUB-10 tracking (PUB-009). */
import { getDb, orderDetail } from "@bookdemics/db";
import { formatLagosDateTime, formatNaira } from "@bookdemics/core";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { trackingToken, validTrackingToken } from "@/lib/order-access";
import { readAnonId } from "@/lib/visitor";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };
export const dynamic = "force-dynamic";

const STEPS = [
  { key: "confirmed", label: "Confirmed" },
  { key: "preparing", label: "Preparing" },
  { key: "dispatched", label: "Dispatched" },
  { key: "delivered", label: "Delivered" },
] as const;
const RANK: Record<string, number> = { pending_payment: -1, payment_review: -1, confirmed: 0, preparing: 1, partially_dispatched: 1.5, dispatched: 2, delivered: 3 };

const METHOD_LABEL: Record<string, string> = { paystack: "Paystack", test: "Test payment", manual_transfer: "Bank transfer", pod: "Pay on delivery", credit: "Credit" };

export default async function OrderPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ t?: string; placed?: string }> }) {
  const { ref } = await params;
  const { t, placed } = await searchParams;
  const d = await orderDetail(getDb(), { ref });
  const anon = await readAnonId();
  if (!d || (d.order.anonymousId !== anon && !validTrackingToken(ref, t))) notFound();
  const o = d.order;
  const rank = RANK[o.status] ?? -1;
  const address = o.deliveryAddress as { line1?: string; area?: string; city?: string; pickup?: string } | null;
  return (
    <main id="main" className="mx-auto max-w-3xl px-4 py-10">
      {placed && o.status === "confirmed" ? (
        <InlineAlert tone="success" title="Thank you. Your order is confirmed.">
          We&apos;ve reserved your books. Keep this page or your order number to track delivery.
        </InlineAlert>
      ) : null}
      {o.status === "pending_payment" ? (
        <InlineAlert tone="warning" title="Waiting for payment">
          {o.paymentMethod === "manual_transfer" ? `Transfer ${formatNaira(o.totalKobo)} with reference ${o.ref}. We'll confirm when it arrives.` : "Your payment hasn't been confirmed yet."}{" "}
          {o.paymentMethod !== "manual_transfer" ? (
            <Link href={`/checkout/pay/${o.ref}`} className="font-medium underline">
              Complete payment
            </Link>
          ) : null}
        </InlineAlert>
      ) : null}
      {o.status === "expired" ? (
        <InlineAlert tone="error" title="This order expired">
          We didn&apos;t receive payment in time, so the books were released. If you paid, contact us with your order number.
        </InlineAlert>
      ) : null}
      {o.status === "payment_review" ? (
        <InlineAlert tone="warning" title="We're checking your payment">
          Our team will contact you shortly about this order.
        </InlineAlert>
      ) : null}
      {o.status === "cancelled" ? <InlineAlert tone="error" title="This order was cancelled" /> : null}

      <h1 className="mt-6 text-3xl">Order {o.ref}</h1>
      <p className="text-ink-500">Placed {formatLagosDateTime(o.createdAt)}</p>

      {rank >= 0 ? (
        <ol className="mt-6 grid grid-cols-4 gap-2" aria-label="Order progress">
          {STEPS.map((s, i) => {
            const done = rank >= i;
            return (
              <li key={s.key} className="text-center text-sm" aria-current={Math.floor(rank) === i ? "step" : undefined}>
                <span className={`mx-auto block h-2 rounded-full ${done ? "bg-emerald-700" : "bg-line"}`} />
                <span className={`mt-2 block ${done ? "font-medium text-ink-900" : "text-ink-500"}`}>{s.label}</span>
              </li>
            );
          })}
        </ol>
      ) : null}

      <section className="mt-8 rounded-lg border border-line bg-white p-4">
        <h2 className="font-serif text-xl">Items</h2>
        <ul className="mt-2 divide-y divide-line text-sm">
          {d.lines.map((l) => {
            const s = l.snapshot as { title: string; edition: string; isbn13: string | null; publisher: string | null; year: number | null };
            return (
              <li key={l.id} className="flex justify-between gap-4 py-2">
                <span>
                  <span className="font-medium text-ink-900">{s.title}</span> <span className="tabular">× {l.qty}</span>
                  <span className="block text-ink-500">
                    {s.edition} · {s.publisher} {s.year} · {s.isbn13 ? `ISBN ${s.isbn13}` : "No ISBN"}
                  </span>
                  {l.qtyDispatched > 0 && l.qtyDispatched < l.qty ? <span className="block text-amber-700">{l.qtyDispatched} of {l.qty} sent</span> : null}
                </span>
                <span className="tabular">{formatNaira(l.lineTotalKobo)}</span>
              </li>
            );
          })}
        </ul>
        <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular">{formatNaira(o.subtotalKobo)}</dd></div>
          <div className="flex justify-between"><dt>Delivery ({d.zone?.name})</dt><dd className="tabular">{formatNaira(o.deliveryFeeKobo)}</dd></div>
          <div className="flex justify-between font-semibold text-ink-900"><dt>Total</dt><dd className="tabular">{formatNaira(o.totalKobo)}</dd></div>
          <div className="flex justify-between"><dt>Payment</dt><dd>{METHOD_LABEL[o.paymentMethod]} · {o.paymentStatus.replace("_", " ")}</dd></div>
        </dl>
      </section>

      <section className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-white p-4 text-sm">
          <h2 className="font-serif text-lg">Delivery</h2>
          <p className="mt-1">{address?.pickup ?? [address?.line1, address?.area, address?.city].filter(Boolean).join(", ")}</p>
          <p className="text-ink-500">{d.zone?.eta}</p>
        </div>
        <div className="rounded-lg border border-line bg-white p-4 text-sm">
          <h2 className="font-serif text-lg">Shipments</h2>
          {d.shipments.length === 0 ? <p className="mt-1 text-ink-500">Not sent yet.</p> : null}
          <ul className="mt-1 space-y-1">
            {d.shipments.map((s) => (
              <li key={s.id}>
                Shipment {s.seq}: {s.status}
                {s.dispatchedAt ? ` · sent ${formatLagosDateTime(s.dispatchedAt)}` : ""}
                {s.deliveredAt ? ` · delivered ${formatLagosDateTime(s.deliveredAt)}` : ""}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <p className="mt-6 text-sm text-ink-500">
        Tracking link for another device:{" "}
        <Link href={`/orders/${o.ref}?t=${trackingToken(o.ref)}`} className="break-all text-emerald-700 underline">
          /orders/{o.ref}?t=…
        </Link>
      </p>
    </main>
  );
}
