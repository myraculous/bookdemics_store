/** S-STF-08 Order detail with fulfilment, payment, cancel and return actions (ORD-009, PAY-003). */
import { formatLagosDateTime, formatNaira, toLagosDate } from "@bookdemics/core";
import { getDb, orderDetail } from "@bookdemics/db";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { hasStaffRole } from "@/lib/authz";
import { staffPage } from "@/lib/staff";
import { orderAction, recordPaymentAction, returnAction } from "../../actions";
import { Forbidden } from "../../forbidden";
import { METHOD_LABEL, STATUS_LABEL, StatusPill } from "../../status";
import { ActionForm } from "../../ui";

export const metadata: Metadata = { title: "Order" };
export const dynamic = "force-dynamic";

type Snap = { title: string; edition: string; isbn13: string | null; publisher: string | null; year: number | null; sku?: string };
const input = "min-h-11 w-full min-w-0 rounded-md border border-line px-3";

export default async function StaffOrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const ctx = await staffPage(undefined, `/staff/orders/${ref}`);
  if (ctx === "forbidden") return <Forbidden />;
  const d = await orderDetail(getDb(), { ref });
  if (!d) notFound();
  const o = d.order;
  const canFulfil = hasStaffRole(ctx.roles, "fulfilment");
  const canFinance = hasStaffRole(ctx.roles, "finance");
  const fulfilable = ["confirmed", "preparing", "partially_dispatched"].includes(o.status);
  const cancellable = ["pending_payment", "payment_review", "confirmed", "preparing", "partially_dispatched"].includes(o.status);
  const address = o.deliveryAddress as { line1?: string; area?: string; city?: string; landmark?: string; pickup?: string } | null;
  const waiting = d.lines.reduce((s, l) => s + (l.qtyAllocated - l.qtyDispatched), 0);
  return (
    <>
      <p className="text-sm">
        <Link href="/staff/orders" className="text-emerald-700 underline-offset-2 hover:underline">Orders</Link>
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl tabular">{o.ref}</h1>
        <StatusPill status={o.status} />
      </div>
      <p className="text-sm text-ink-500">
        Placed {formatLagosDateTime(o.createdAt)} · {METHOD_LABEL[o.paymentMethod]} · payment {o.paymentStatus.replace("_", " ")}
      </p>
      {o.status === "payment_review" ? (
        <div className="mt-4">
          <InlineAlert tone="warning" title="Check this payment">
            The amount received didn&apos;t match, or the payment arrived after the hold ran out and stock was short. Contact the customer, then record any extra payment or cancel.
          </InlineAlert>
        </div>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <section className="rounded-lg border border-line p-4">
            <h2 className="font-serif text-xl">Items</h2>
            <div className="relative overflow-x-auto">
              <table className="mt-2 w-full min-w-[520px] text-left text-sm">
                <thead className="text-ink-500">
                  <tr>
                    <th className="py-1 pr-2">Book</th>
                    <th className="py-1 pr-2 text-right">Qty</th>
                    <th className="py-1 pr-2 text-right">Allocated</th>
                    <th className="py-1 pr-2 text-right">Sent</th>
                    <th className="py-1 pr-2 text-right">Delivered</th>
                    <th className="py-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d.lines.map((l) => {
                    const s = l.snapshot as Snap;
                    return (
                      <tr key={l.id}>
                        <td className="py-2 pr-2">
                          <span className="font-medium">{s.title}</span>
                          <span className="block text-ink-500">
                            {s.edition} · {s.publisher} {s.year} · {s.isbn13 ? `ISBN ${s.isbn13}` : "No ISBN"}
                          </span>
                        </td>
                        <td className="py-2 pr-2 text-right tabular">{l.qty}</td>
                        <td className="py-2 pr-2 text-right tabular">{l.qtyAllocated}</td>
                        <td className="py-2 pr-2 text-right tabular">{l.qtyDispatched}</td>
                        <td className="py-2 pr-2 text-right tabular">
                          {l.qtyDelivered}
                          {l.qtyReturned ? <span className="block text-amber-700">{l.qtyReturned} returned</span> : null}
                        </td>
                        <td className="py-2 text-right tabular">{formatNaira(l.lineTotalKobo)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular">{formatNaira(o.subtotalKobo)}</dd></div>
              <div className="flex justify-between"><dt>Delivery</dt><dd className="tabular">{formatNaira(o.deliveryFeeKobo)}</dd></div>
              <div className="flex justify-between font-semibold"><dt>Total</dt><dd className="tabular">{formatNaira(o.totalKobo)}</dd></div>
              <div className="flex justify-between"><dt>Paid</dt><dd className="tabular">{formatNaira(d.paidKobo)}</dd></div>
              <div className="flex justify-between"><dt>Balance</dt><dd className="tabular" data-testid="balance">{formatNaira(d.balanceKobo)}</dd></div>
            </dl>
          </section>

          <section className="rounded-lg border border-line p-4">
            <h2 className="font-serif text-xl">Shipments</h2>
            {d.shipments.length === 0 ? <p className="mt-1 text-sm text-ink-500">Nothing sent yet.</p> : null}
            <ul className="mt-2 space-y-3 text-sm">
              {d.shipments.map((s) => (
                <li key={s.id} className="rounded border border-line p-3">
                  <p className="font-medium">
                    Shipment {s.seq} · {s.status}
                    {s.carrier ? ` · ${s.carrier}` : ""}
                  </p>
                  <p className="text-ink-500">
                    {s.dispatchedAt ? `Sent ${formatLagosDateTime(s.dispatchedAt)}` : ""}
                    {s.deliveredAt ? ` · delivered ${formatLagosDateTime(s.deliveredAt)}` : ""}
                  </p>
                  <ul className="text-ink-500">
                    {d.shipmentLines
                      .filter((x) => x.shipmentId === s.id)
                      .map((x) => {
                        const line = d.lines.find((l) => l.id === x.orderLineId);
                        return <li key={x.orderLineId}>{(line?.snapshot as Snap | undefined)?.title} × {x.qty}</li>;
                      })}
                  </ul>
                  {canFulfil && s.status === "dispatched" ? (
                    <ActionForm action={orderAction} submit="Mark delivered" variant="secondary">
                      <input type="hidden" name="op" value="deliver" />
                      <input type="hidden" name="orderId" value={o.id} />
                      <input type="hidden" name="ref" value={o.ref} />
                      <input type="hidden" name="shipmentId" value={s.id} />
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          {canFulfil && d.lines.some((l) => l.qtyDelivered > l.qtyReturned) ? (
            <section className="rounded-lg border border-line p-4">
              <h2 className="font-serif text-xl">Record a return</h2>
              <p className="text-sm text-ink-500">Returns are accepted within 7 days of delivery (D-014). Resaleable copies go back into stock.</p>
              <ActionForm action={returnAction} submit="Record return" variant="secondary" className="mt-3 grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="ref" value={o.ref} />
                <label className="text-sm sm:col-span-2">
                  Book
                  <select name="orderLineId" className={input}>
                    {d.lines
                      .filter((l) => l.qtyDelivered > l.qtyReturned)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {(l.snapshot as Snap).title} ({l.qtyDelivered - l.qtyReturned} returnable)
                        </option>
                      ))}
                  </select>
                </label>
                <label className="text-sm">
                  Copies
                  <input name="qty" type="number" min={1} defaultValue={1} className={input} />
                </label>
                <label className="text-sm">
                  Condition
                  <select name="resaleable" className={input}>
                    <option value="yes">Resaleable, back to stock</option>
                    <option value="no">Damaged, write off</option>
                  </select>
                </label>
                <label className="text-sm sm:col-span-2">
                  Reason
                  <input name="reason" className={input} placeholder="Wrong edition, damaged in transit…" />
                </label>
              </ActionForm>
            </section>
          ) : null}

          <section className="rounded-lg border border-line p-4">
            <h2 className="font-serif text-xl">History</h2>
            <ol className="mt-2 space-y-1 text-sm">
              {d.history.map((h) => (
                <li key={h.id}>
                  <span className="text-ink-500">{formatLagosDateTime(h.at)}</span> · {h.fromStatus ? `${STATUS_LABEL[h.fromStatus] ?? h.fromStatus} → ` : ""}
                  {STATUS_LABEL[h.toStatus] ?? h.toStatus}
                  {h.reason ? <span className="text-ink-500"> ({h.reason.replaceAll("_", " ")})</span> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-lg border border-line p-4 text-sm">
            <h2 className="font-serif text-xl">Customer</h2>
            <p className="mt-1 font-medium">{o.contactName}</p>
            <p className="tabular">
              <a href={`tel:${o.contactPhone}`} className="text-emerald-700 underline">{o.contactPhone}</a>
            </p>
            {o.contactEmail ? <p>{o.contactEmail}</p> : null}
            <h3 className="mt-3 font-medium">Delivery</h3>
            <p>{d.zone?.name}</p>
            <p className="text-ink-500">{address?.pickup ?? [address?.line1, address?.area, address?.city].filter(Boolean).join(", ")}</p>
            {address?.landmark ? <p className="text-ink-500">Landmark: {address.landmark}</p> : null}
          </section>

          {canFulfil && fulfilable ? (
            <section className="rounded-lg border border-line p-4">
              <h2 className="font-serif text-xl">Fulfil</h2>
              {o.status === "confirmed" ? (
                <ActionForm action={orderAction} submit="Start preparing" variant="secondary">
                  <input type="hidden" name="op" value="prepare" />
                  <input type="hidden" name="orderId" value={o.id} />
                  <input type="hidden" name="ref" value={o.ref} />
                </ActionForm>
              ) : null}
              {waiting > 0 ? (
                <>
                  <ActionForm action={orderAction} submit={`Dispatch all ${waiting} remaining`} className="mt-3">
                    <input type="hidden" name="op" value="dispatch_all" />
                    <input type="hidden" name="orderId" value={o.id} />
                    <input type="hidden" name="ref" value={o.ref} />
                    <label className="block text-sm">
                      Rider or carrier (optional)
                      <input name="carrier" className={input} />
                    </label>
                  </ActionForm>
                  <details className="mt-4">
                    <summary className="cursor-pointer text-sm font-medium text-emerald-700">Send part of the order</summary>
                    <ActionForm action={orderAction} submit="Dispatch these copies" variant="secondary" className="mt-2 space-y-2">
                      <input type="hidden" name="op" value="dispatch_some" />
                      <input type="hidden" name="orderId" value={o.id} />
                      <input type="hidden" name="ref" value={o.ref} />
                      {d.lines
                        .filter((l) => l.qtyAllocated > l.qtyDispatched)
                        .map((l) => (
                          <label key={l.id} className="block text-sm">
                            {(l.snapshot as Snap).title} (up to {l.qtyAllocated - l.qtyDispatched})
                            <input name={`qty:${l.id}`} type="number" min={0} max={l.qtyAllocated - l.qtyDispatched} defaultValue={0} className={input} />
                          </label>
                        ))}
                      <label className="block text-sm">
                        Rider or carrier (optional)
                        <input name="carrier" className={input} />
                      </label>
                    </ActionForm>
                  </details>
                </>
              ) : (
                <p className="mt-2 text-sm text-ink-500">Everything allocated has been sent.</p>
              )}
            </section>
          ) : null}

          {canFinance && d.balanceKobo > 0n && !["cancelled"].includes(o.status) ? (
            <section className="rounded-lg border border-line p-4">
              <h2 className="font-serif text-xl">Record payment</h2>
              <p className="text-sm text-ink-500">For a bank transfer, cash, POS or cheque received outside the site. Match the transfer reference to {o.ref}.</p>
              <ActionForm action={recordPaymentAction} submit="Record payment" className="mt-2 space-y-2">
                <input type="hidden" name="orderId" value={o.id} />
                <input type="hidden" name="ref" value={o.ref} />
                <input type="hidden" name="idempotencyKey" value={randomUUID()} />
                <label className="block text-sm">
                  Amount (₦)
                  <input name="amount" inputMode="decimal" defaultValue={(Number(d.balanceKobo) / 100).toString()} className={input} />
                </label>
                <label className="block text-sm">
                  Method
                  <select name="method" className={input}>
                    <option value="transfer">Bank transfer</option>
                    <option value="cash">Cash</option>
                    <option value="pos">POS</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </label>
                <label className="block text-sm">
                  Bank or receipt reference
                  <input name="reference" className={input} />
                </label>
                <label className="block text-sm">
                  Date paid
                  <input name="paidOn" type="date" defaultValue={toLagosDate(new Date())} className={input} />
                </label>
              </ActionForm>
            </section>
          ) : null}

          {d.payments.length ? (
            <section className="rounded-lg border border-line p-4 text-sm">
              <h2 className="font-serif text-xl">Payments</h2>
              <ul className="mt-1 space-y-1">
                {d.payments.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <span>
                      {p.method.replace("_", " ")} · {formatLagosDateTime(p.paidAt)}
                      {p.reference ? <span className="block text-ink-500">{p.reference}</span> : null}
                    </span>
                    <span className="tabular">{formatNaira(p.amountKobo)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {cancellable && (canFulfil || canFinance) ? (
            <section className="rounded-lg border border-rose-700/30 p-4">
              <h2 className="font-serif text-xl">Cancel order</h2>
              <p className="text-sm text-ink-500">Copies not yet sent go back into stock. Refunds are handled by finance.</p>
              <ActionForm action={orderAction} submit="Cancel order" variant="secondary" confirm={`Cancel ${o.ref}? This can't be undone.`}>
                <input type="hidden" name="op" value="cancel" />
                <input type="hidden" name="orderId" value={o.id} />
                <input type="hidden" name="ref" value={o.ref} />
                <label className="block text-sm">
                  Reason
                  <input name="reason" className={input} placeholder="Customer asked to cancel" />
                </label>
              </ActionForm>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
