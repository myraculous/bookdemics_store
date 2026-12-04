/** S-STF-07 Orders list with status filter and ref/phone search. */
import { formatLagosDateTime, formatNaira, normaliseNgPhone } from "@bookdemics/core";
import { getDb, schema } from "@bookdemics/db";
import { EmptyState } from "@bookdemics/ui";
import { and, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { staffPage } from "@/lib/staff";
import { Forbidden } from "../forbidden";
import { METHOD_LABEL, STATUS_LABEL, StatusPill } from "../status";

export const metadata: Metadata = { title: "Orders" };
export const dynamic = "force-dynamic";

const FILTERS: Record<string, { label: string; statuses?: string[] }> = {
  all: { label: "All" },
  to_dispatch: { label: "To dispatch", statuses: ["confirmed", "preparing"] },
  partially_dispatched: { label: "Partly sent", statuses: ["partially_dispatched"] },
  payment_review: { label: "Payment review", statuses: ["payment_review"] },
  pending_payment: { label: "Waiting for payment", statuses: ["pending_payment"] },
  dispatched: { label: "Dispatched", statuses: ["dispatched"] },
  closed: { label: "Delivered or closed", statuses: ["delivered", "cancelled", "expired"] },
};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const ctx = await staffPage(undefined, "/staff/orders");
  if (ctx === "forbidden") return <Forbidden />;
  const { status = "all", q = "" } = await searchParams;
  const f = FILTERS[status] ?? FILTERS.all!;
  const o = schema.order;
  const conds: SQL[] = [];
  if (f.statuses) conds.push(inArray(o.status, f.statuses as (typeof o.status.enumValues)[number][]));
  const term = q.trim();
  if (term) {
    const phone = normaliseNgPhone(term);
    conds.push(or(ilike(o.ref, `%${term}%`), ilike(o.contactName, `%${term}%`), ...(phone ? [eq(o.contactPhone, phone)] : []))!);
  }
  const rows = await getDb().select().from(o).where(conds.length ? and(...conds) : undefined).orderBy(desc(o.createdAt)).limit(100);
  return (
    <>
      <h1 className="text-3xl">Orders</h1>
      <form className="mt-4 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="status" value={status} />
        <label className="sr-only" htmlFor="q">Search orders</label>
        <input id="q" name="q" defaultValue={term} placeholder="Order number, name or phone" className="min-h-11 w-full min-w-0 rounded-md border border-line px-3 sm:w-80" />
        <button className="min-h-11 rounded-md border border-line px-4">Search</button>
      </form>
      <nav aria-label="Order status" className="mt-4 flex gap-2 overflow-x-auto pb-2">
        {Object.entries(FILTERS).map(([k, v]) => (
          <Link
            key={k}
            href={`/staff/orders?status=${k}${term ? `&q=${encodeURIComponent(term)}` : ""}`}
            aria-current={k === status ? "page" : undefined}
            className={k === status ? "whitespace-nowrap rounded-full bg-ink-900 px-3 py-1 text-sm text-white" : "whitespace-nowrap rounded-full border border-line px-3 py-1 text-sm"}
          >
            {v.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="No orders here" body={term ? "Nothing matches that search." : "Orders in this state will appear here."} />
        </div>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-line rounded-lg border border-line md:hidden">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/staff/orders/${r.ref}`} className="block p-3">
                  <span className="flex justify-between gap-2">
                    <span className="font-medium tabular">{r.ref}</span>
                    <StatusPill status={r.status} />
                  </span>
                  <span className="block text-sm text-ink-500">
                    {r.contactName} · {formatNaira(r.totalKobo)} · {METHOD_LABEL[r.paymentMethod]}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <table className="mt-4 hidden w-full text-left text-sm md:table">
            <caption className="sr-only">Orders, {STATUS_LABEL[status] ?? f.label}</caption>
            <thead className="border-b border-line text-ink-500">
              <tr>
                <th className="py-2 pr-3">Order</th>
                <th className="py-2 pr-3">Placed</th>
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Payment</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 pr-3">
                    <Link href={`/staff/orders/${r.ref}`} className="font-medium tabular text-emerald-700 underline-offset-2 hover:underline">
                      {r.ref}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">{formatLagosDateTime(r.createdAt)}</td>
                  <td className="py-2 pr-3">
                    {r.contactName}
                    <span className="block text-ink-500 tabular">{r.contactPhone}</span>
                  </td>
                  <td className="py-2 pr-3"><StatusPill status={r.status} /></td>
                  <td className="py-2 pr-3">
                    {METHOD_LABEL[r.paymentMethod]}
                    <span className="block text-ink-500">{r.paymentStatus.replace("_", " ")}</span>
                  </td>
                  <td className="py-2 text-right tabular">{formatNaira(r.totalKobo)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
