/** S-STF-10 Stock levels with receipts and adjustments (INV-001…004, SC-STF-03). */
import { LOW_STOCK_THRESHOLD, formatLagosDateTime, normaliseIsbn } from "@bookdemics/core";
import { getDb, schema } from "@bookdemics/db";
import { EmptyState } from "@bookdemics/ui";
import { and, asc, desc, eq, ilike, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { hasStaffRole } from "@/lib/authz";
import { staffPage } from "@/lib/staff";
import { adjustStockAction } from "../actions";
import { Forbidden } from "../forbidden";
import { ActionForm } from "../ui";

export const metadata: Metadata = { title: "Stock" };
export const dynamic = "force-dynamic";

const REASONS = [
  ["count_correction", "Stock count correction"],
  ["damaged", "Damaged"],
  ["lost", "Lost or missing"],
  ["found", "Found"],
  ["supplier_delivery", "Supplier delivery"],
] as const;
const input = "min-h-11 w-full min-w-0 rounded-md border border-line px-3";

export default async function StockPage({ searchParams }: { searchParams: Promise<{ q?: string; filter?: string; edit?: string }> }) {
  const ctx = await staffPage(undefined, "/staff/stock");
  if (ctx === "forbidden") return <Forbidden />;
  const canAdjust = hasStaffRole(ctx.roles, ["catalogue", "fulfilment"]);
  const { q = "", filter = "all", edit } = await searchParams;
  const e = schema.edition;
  const sl = schema.stockLevel;
  const conds: SQL[] = [eq(e.status, "active")];
  const term = q.trim();
  if (term) {
    const isbn = normaliseIsbn(term);
    conds.push(or(ilike(schema.title.name, `%${term}%`), ilike(e.sku, `%${term}%`), ...(isbn ? [eq(e.isbn13, isbn)] : []))!);
  }
  if (filter === "low") conds.push(lt(sql`coalesce(${sl.onHand}, 0) - coalesce(${sl.reserved}, 0)`, LOW_STOCK_THRESHOLD));
  const db = getDb();
  const rows = await db
    .select({
      id: e.id,
      sku: e.sku,
      isbn13: e.isbn13,
      editionLabel: e.editionLabel,
      year: e.publicationYear,
      title: schema.title.name,
      onHand: sql<number>`coalesce(${sl.onHand}, 0)`,
      reserved: sql<number>`coalesce(${sl.reserved}, 0)`,
    })
    .from(e)
    .innerJoin(schema.title, eq(schema.title.id, e.titleId))
    .leftJoin(sl, eq(sl.editionId, e.id))
    .where(and(...conds))
    .orderBy(asc(sql`coalesce(${sl.onHand}, 0) - coalesce(${sl.reserved}, 0)`), asc(schema.title.name))
    .limit(80);
  const editing = edit ? rows.find((r) => r.id === edit) : undefined;
  const movements = editing
    ? await db.select().from(schema.stockMovement).where(eq(schema.stockMovement.editionId, editing.id)).orderBy(desc(schema.stockMovement.at)).limit(15)
    : [];
  const qs = (extra: Record<string, string>) => new URLSearchParams({ ...(term ? { q: term } : {}), filter, ...extra }).toString();
  return (
    <>
      <h1 className="text-3xl">Stock</h1>
      <p className="mt-1 text-sm text-ink-500">Abuja main store. Available = on hand − reserved for orders.</p>
      <form className="mt-4 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="filter" value={filter} />
        <label className="sr-only" htmlFor="q">Find a book</label>
        <input id="q" name="q" defaultValue={term} placeholder="Title, SKU or ISBN" className="min-h-11 w-full min-w-0 rounded-md border border-line px-3 sm:w-80" />
        <button className="min-h-11 rounded-md border border-line px-4">Find</button>
      </form>
      <nav aria-label="Stock filter" className="mt-3 flex gap-2">
        {[
          ["all", "All"],
          ["low", `Low (under ${LOW_STOCK_THRESHOLD})`],
        ].map(([k, label]) => (
          <Link key={k} href={`/staff/stock?${new URLSearchParams({ ...(term ? { q: term } : {}), filter: k! })}`} aria-current={k === filter ? "page" : undefined} className={k === filter ? "rounded-full bg-ink-900 px-3 py-1 text-sm text-white" : "rounded-full border border-line px-3 py-1 text-sm"}>
            {label}
          </Link>
        ))}
      </nav>

      {editing && canAdjust ? (
        <section className="mt-6 max-w-2xl rounded-lg border border-emerald-700/40 p-4" aria-labelledby="adjust-h">
          <h2 id="adjust-h" className="font-serif text-xl">{editing.title}</h2>
          <p className="text-sm text-ink-500">
            {editing.editionLabel} {editing.year} · {editing.sku} · on hand <span className="tabular">{editing.onHand}</span>, reserved <span className="tabular">{editing.reserved}</span>
          </p>
          <ActionForm action={adjustStockAction} submit="Save stock change" className="mt-3 grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="editionId" value={editing.id} />
            <input type="hidden" name="idempotencyKey" value={randomUUID()} />
            <label className="text-sm">
              Type
              <select name="kind" className={input}>
                <option value="receipt">Goods received (+)</option>
                <option value="adjustment">Adjustment (+ or −)</option>
              </select>
            </label>
            <label className="text-sm">
              Copies (use − to remove)
              <input name="delta" type="number" step={1} required className={input} />
            </label>
            <label className="text-sm">
              Reason
              <select name="reason" className={input}>
                {REASONS.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Note (optional)
              <input name="note" className={input} />
            </label>
          </ActionForm>
          <h3 className="mt-4 font-medium">Recent movements</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {movements.map((m) => (
              <li key={m.id}>
                <span className="text-ink-500">{formatLagosDateTime(m.at)}</span> · {m.type.replaceAll("_", " ")}{" "}
                {m.onHandDelta ? <span className="tabular">on hand {m.onHandDelta > 0 ? "+" : ""}{m.onHandDelta}</span> : null}{" "}
                {m.reservedDelta ? <span className="tabular">reserved {m.reservedDelta > 0 ? "+" : ""}{m.reservedDelta}</span> : null}
                {m.reasonCode ? <span className="text-ink-500"> ({m.reasonCode.replaceAll("_", " ")})</span> : null}
              </li>
            ))}
          </ul>
          <Link href={`/staff/stock?${qs({})}`} className="mt-3 inline-block text-sm text-emerald-700 underline">Close</Link>
        </section>
      ) : null}

      {rows.length === 0 ? (
        <div className="mt-6"><EmptyState title="No books found" body="Try a title, SKU or the full ISBN." /></div>
      ) : (
        <div className="relative mt-4 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-line text-ink-500">
              <tr>
                <th className="py-2 pr-3">Book</th>
                <th className="py-2 pr-3">SKU</th>
                <th className="py-2 pr-3 text-right">On hand</th>
                <th className="py-2 pr-3 text-right">Reserved</th>
                <th className="py-2 pr-3 text-right">Available</th>
                <th className="py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => {
                const avail = r.onHand - r.reserved;
                return (
                  <tr key={r.id}>
                    <td className="py-2 pr-3">
                      {r.title}
                      <span className="block text-ink-500">{r.editionLabel} {r.year}</span>
                    </td>
                    <td className="py-2 pr-3 tabular">{r.sku}</td>
                    <td className="py-2 pr-3 text-right tabular">{r.onHand}</td>
                    <td className="py-2 pr-3 text-right tabular">{r.reserved}</td>
                    <td className={`py-2 pr-3 text-right tabular ${avail < LOW_STOCK_THRESHOLD ? "font-semibold text-amber-700" : ""}`}>{avail}</td>
                    <td className="py-2 text-right">
                      {canAdjust ? (
                        <Link href={`/staff/stock?${qs({ edit: r.id })}`} className="text-emerald-700 underline" aria-label={`Adjust stock for ${r.title} ${r.editionLabel}`}>
                          Adjust
                        </Link>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
