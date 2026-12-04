/** Import preview and commit (IMP-002/003): valid rows commit, flagged rows are reported. */
import { formatNaira } from "@bookdemics/core";
import { getDb, importPreview } from "@bookdemics/db";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { staffPage } from "@/lib/staff";
import { commitImportAction, discardImportAction } from "../../../actions";
import { Forbidden } from "../../../forbidden";
import { ActionForm } from "../../../ui";

export const metadata: Metadata = { title: "Import preview" };
export const dynamic = "force-dynamic";

type Parsed = { sku: string; title: string; editionLabel: string; priceKobo: string; receiveQty: number; isbn13: string | null };

export default async function ImportPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await staffPage("catalogue", `/staff/catalogue/import/${id}`);
  if (ctx === "forbidden") return <Forbidden what="catalogue import" />;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const p = await importPreview(getDb(), id);
  if (!p) notFound();
  const { batch, rows } = p;
  const bad = rows.filter((r) => r.errors.length);
  const created = rows.filter((r) => r.result === "created").length;
  const updated = rows.filter((r) => r.result === "updated").length;
  const received = rows.filter((r) => r.result).reduce((s, r) => s + ((r.parsed as Parsed).receiveQty || 0), 0);
  return (
    <>
      <p className="text-sm">
        <Link href="/staff/catalogue/import" className="text-emerald-700 underline">Catalogue import</Link>
      </p>
      <h1 className="mt-1 text-3xl">{batch.filename}</h1>
      <p className="mt-1 text-ink-500" data-testid="import-summary">
        {batch.rowsTotal} rows · <span className="text-emerald-700">{batch.rowsValid} ready</span> · <span className={batch.rowsError ? "text-rose-700" : ""}>{batch.rowsError} with problems</span> · {batch.status}
      </p>
      {batch.status === "staged" ? (
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <ActionForm action={commitImportAction} submit={`Import ${batch.rowsValid} rows`}>
            <input type="hidden" name="batchId" value={batch.id} />
          </ActionForm>
          <form action={discardImportAction}>
            <input type="hidden" name="batchId" value={batch.id} />
            <button className="mt-2 min-h-11 rounded-md border border-line px-4">Discard</button>
          </form>
        </div>
      ) : batch.status === "committed" ? (
        <div className="mt-4"><InlineAlert tone="success" title={`Imported: ${created} new, ${updated} updated, ${received} copies received, ${bad.length} rows skipped.`}>
            {bad.length ? "Fix the skipped rows below and import them again." : null}
          </InlineAlert></div>
      ) : (
        <div className="mt-4"><InlineAlert tone="info" title="This import was discarded." /></div>
      )}
      {bad.length ? (
        <section className="mt-6">
          <h2 className="font-serif text-xl">Rows to fix ({bad.length})</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {bad.map((r) => (
              <li key={r.id} className="rounded border border-rose-700/30 bg-rose-50 p-2">
                <span className="font-medium">Row {r.rowNumber}</span> {(r.raw as Record<string, string>).sku}: {r.errors.join("; ")}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="mt-6">
        <h2 className="font-serif text-xl">Rows</h2>
        <div className="relative overflow-x-auto">
          <table className="mt-2 w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line text-ink-500">
              <tr>
                <th className="py-1 pr-2">Row</th>
                <th className="py-1 pr-2">SKU</th>
                <th className="py-1 pr-2">Title</th>
                <th className="py-1 pr-2">Edition</th>
                <th className="py-1 pr-2 text-right">Price</th>
                <th className="py-1 pr-2 text-right">Receive</th>
                <th className="py-1">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.slice(0, 500).map((r) => {
                const x = r.parsed as Parsed;
                return (
                  <tr key={r.id}>
                    <td className="py-1 pr-2 tabular">{r.rowNumber}</td>
                    <td className="py-1 pr-2 tabular">{x.sku}</td>
                    <td className="py-1 pr-2">{x.title}</td>
                    <td className="py-1 pr-2">{x.editionLabel}</td>
                    <td className="py-1 pr-2 text-right tabular">{x.priceKobo !== "0" ? formatNaira(BigInt(x.priceKobo)) : "—"}</td>
                    <td className="py-1 pr-2 text-right tabular">{x.receiveQty || ""}</td>
                    <td className="py-1">
                      {r.errors.length ? <span className="text-rose-700">Skipped</span> : r.result ?? <span className="text-emerald-700">Ready</span>}
                      {r.warnings.length ? <span className="block text-ink-500">{r.warnings.join("; ")}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length > 500 ? <p className="mt-2 text-sm text-ink-500">Showing the first 500 rows.</p> : null}
      </section>
    </>
  );
}
