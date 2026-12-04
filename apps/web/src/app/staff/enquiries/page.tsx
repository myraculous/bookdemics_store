/** Sourcing enquiries from the public store (PUB-011 → SRC). Full sourcing arrives in SL-3. */
import { formatLagosDateTime } from "@bookdemics/core";
import { getDb, schema } from "@bookdemics/db";
import { EmptyState } from "@bookdemics/ui";
import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { hasStaffRole } from "@/lib/authz";
import { staffPage } from "@/lib/staff";
import { enquiryStatusAction } from "../actions";
import { Forbidden } from "../forbidden";

export const metadata: Metadata = { title: "Enquiries" };
export const dynamic = "force-dynamic";

const LABEL = { new: "New", in_progress: "In progress", quoted: "Quoted", closed: "Closed" } as const;

export default async function EnquiriesPage() {
  const ctx = await staffPage(undefined, "/staff/enquiries");
  if (ctx === "forbidden") return <Forbidden />;
  const canEdit = hasStaffRole(ctx.roles, "sales_sourcing");
  const e = schema.sourcingEnquiry;
  const rows = await getDb()
    .select({ q: e, editionLabel: schema.edition.editionLabel, sku: schema.edition.sku, title: schema.title.name })
    .from(e)
    .leftJoin(schema.edition, eq(schema.edition.id, e.editionId))
    .leftJoin(schema.title, eq(schema.title.id, schema.edition.titleId))
    .orderBy(desc(e.createdAt))
    .limit(100);
  return (
    <>
      <h1 className="text-3xl">Sourcing enquiries</h1>
      <p className="mt-1 text-sm text-ink-500">Customers asking for books we don&apos;t have in stock. Call or WhatsApp them with a price and date.</p>
      {rows.length === 0 ? (
        <div className="mt-6"><EmptyState title="No enquiries yet" body="Requests from out-of-stock book pages appear here." /></div>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {rows.map(({ q, title, editionLabel, sku }) => (
            <li key={q.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-ink-900">
                  {title ? `${title} (${editionLabel}, ${sku})` : q.requestedText} <span className="tabular">× {q.qty}</span>
                </p>
                <p className="text-ink-500">
                  {q.contactName} · <a className="tabular text-emerald-700 underline" href={`tel:${q.contactPhone}`}>{q.contactPhone}</a>
                  {q.contactEmail ? ` · ${q.contactEmail}` : ""}
                </p>
                <p className="text-ink-500">
                  {formatLagosDateTime(q.createdAt)}
                  {q.neededBy ? ` · needed by ${q.neededBy}` : ""}
                </p>
              </div>
              {canEdit ? (
                <form action={enquiryStatusAction} className="flex gap-2">
                  <input type="hidden" name="id" value={q.id} />
                  <label className="sr-only" htmlFor={`st-${q.id}`}>Status</label>
                  <select id={`st-${q.id}`} name="status" defaultValue={q.status} className="min-h-11 rounded-md border border-line px-2 text-sm">
                    {Object.entries(LABEL).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <button className="min-h-11 rounded-md border border-line px-3 text-sm">Update</button>
                </form>
              ) : (
                <span className="text-sm">{LABEL[q.status]}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
