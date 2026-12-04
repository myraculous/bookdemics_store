/** S-STF-11 Catalogue import: template, upload or paste, then preview (CAT-004, IMP-*). */
import { formatLagosDateTime } from "@bookdemics/core";
import { getDb, schema } from "@bookdemics/db";
import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { staffPage } from "@/lib/staff";
import { stageImportAction } from "../../actions";
import { Forbidden } from "../../forbidden";
import { ActionForm } from "../../ui";

export const metadata: Metadata = { title: "Catalogue import" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  const ctx = await staffPage("catalogue", "/staff/catalogue/import");
  if (ctx === "forbidden") return <Forbidden what="catalogue import" />;
  const recent = await getDb()
    .select()
    .from(schema.importBatch)
    .where(eq(schema.importBatch.targetType, "catalogue"))
    .orderBy(desc(schema.importBatch.createdAt))
    .limit(10);
  return (
    <>
      <h1 className="text-3xl">Catalogue import</h1>
      <ol className="mt-4 max-w-2xl list-decimal space-y-1 pl-5 text-ink-700">
        <li>
          <a href="/staff/catalogue/template" className="font-medium text-emerald-700 underline" download>
            Download the CSV template
          </a>{" "}
          and fill one row per edition. Each edition needs its own SKU. ISBN is optional.
        </li>
        <li>Upload the file or paste the rows below. Nothing changes until you review and confirm.</li>
        <li>Rows with problems are skipped and listed so you can fix and re-import them.</li>
      </ol>
      <ActionForm action={stageImportAction} submit="Check file" className="mt-6 max-w-2xl space-y-3">
        <label className="block text-sm">
          CSV file
          <input name="file" type="file" accept=".csv,text/csv" className="mt-1 block w-full min-w-0 text-sm" />
        </label>
        <label className="block text-sm">
          Or paste CSV rows (include the header row)
          <textarea name="text" rows={6} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 font-mono text-xs" />
        </label>
      </ActionForm>
      {recent.length ? (
        <section className="mt-8 max-w-2xl">
          <h2 className="font-serif text-xl">Recent imports</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {recent.map((b) => (
              <li key={b.id} className="flex flex-wrap justify-between gap-2 py-2">
                <Link href={`/staff/catalogue/import/${b.id}`} className="text-emerald-700 underline">{b.filename}</Link>
                <span className="text-ink-500">
                  {formatLagosDateTime(b.createdAt)} · {b.status} · {b.rowsValid} ok, {b.rowsError} with problems
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
