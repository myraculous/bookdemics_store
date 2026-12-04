/** S-SCH-05 step 3 / DF-07: row preview with Fix, Choose edition, Possible repeat; then add to the list. */
import { formatNaira } from "@bookdemics/core";
import { editionsByIds, getDb, requestForSchool, requestImportPreview } from "@bookdemics/db";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/action-form";
import { formatIsbn } from "@/components/book";
import { orNotFound, schoolSession } from "@/lib/school";
import { commitImportAction, discardImportAction, importRowAction } from "../../../../actions";

export const metadata: Metadata = { title: "Check your list" };
export const dynamic = "force-dynamic";

const STATUS: Array<[string, string, (r: { errors: string[]; warnings: string[]; resolution: string }) => boolean]> = [
  ["all", "All", () => true],
  ["fix", "Fix", (r) => r.resolution !== "skip" && r.errors.length > 0],
  ["choose", "Choose edition", (r) => r.resolution !== "skip" && r.warnings.includes("choose_edition")],
  ["repeat", "Possible repeat", (r) => r.resolution !== "skip" && r.warnings.includes("possible_repeat")],
  ["source", "Not in our catalogue", (r) => r.resolution !== "skip" && r.warnings.includes("unknown_title")],
  ["ok", "Ready", (r) => r.resolution !== "skip" && !r.errors.length && !r.warnings.some((w) => ["choose_edition", "possible_repeat"].includes(w))],
  ["skipped", "Removed", (r) => r.resolution === "skip"],
];
const ERR: Record<string, string> = { missing_title: "No title", invalid_qty: "Quantity isn't a number", missing_qty: "No quantity" };

export default async function ImportPreviewPage({ params, searchParams }: { params: Promise<{ ref: string; batchId: string }>; searchParams: Promise<{ show?: string; again?: string }> }) {
  const { ref, batchId } = await params;
  const { show = "all", again } = await searchParams;
  if (!z.string().uuid().safeParse(batchId).success) notFound();
  const { session } = await schoolSession(`/school/requests/${ref}/import/${batchId}`);
  const view = await orNotFound(requestForSchool(getDb(), session.user.id, ref));
  const { batch, rows } = await orNotFound(requestImportPreview(getDb(), batchId, view.request.id));
  const cards = new Map((await editionsByIds(getDb(), [...new Set(rows.flatMap((r) => r.parsed.match.candidates))])).map((c) => [c.editionId, c]));
  const filter = STATUS.find((s) => s[0] === show) ?? STATUS[0]!;
  const visible = rows.filter((r) => filter[2](r));
  const kept = rows.filter((r) => r.resolution !== "skip");
  const blocking = kept.filter((r) => r.errors.length || r.warnings.includes("choose_edition") || r.warnings.includes("possible_repeat")).length;
  const staged = batch.status === "staged";
  const hid = (rowId: string) => (
    <>
      <input type="hidden" name="requestId" value={view.request.id} />
      <input type="hidden" name="batchId" value={batch.id} />
      <input type="hidden" name="rowId" value={rowId} />
    </>
  );
  return (
    <>
      <p className="text-sm"><Link href={`/school/requests/${ref}`} className="text-emerald-700 underline">{ref}</Link></p>
      <h1 className="mt-1 text-3xl">Check your list</h1>
      <p className="mt-1 text-ink-500">{batch.filename}{batch.sheet ? ` · sheet ${batch.sheet}` : ""} · {rows.length} rows</p>
      {again ? <div className="mt-3"><InlineAlert tone="info" title="You've uploaded this file before">This is the earlier import. Nothing will be added twice.</InlineAlert></div> : null}
      {!staged ? <div className="mt-3"><InlineAlert tone="success" title={batch.status === "committed" ? "These books are already on your list." : "This import was discarded."} /></div> : null}
      <nav aria-label="Row status" className="mt-4 flex flex-wrap gap-2 text-sm">
        {STATUS.map(([k, label, fn]) => (
          <Link key={k} href={`?show=${k}`} aria-current={k === show ? "page" : undefined} className={k === show ? "rounded-full bg-ink-900 px-3 py-1 text-white" : "rounded-full border border-line px-3 py-1"} data-testid={`chip-${k}`}>
            {label} <span className="tabular">{rows.filter(fn).length}</span>
          </Link>
        ))}
      </nav>
      <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-white">
        {visible.map((r) => {
          const p = r.parsed;
          const skipped = r.resolution === "skip";
          const chosen = p.chosenEditionId ? cards.get(p.chosenEditionId) : undefined;
          return (
            <li key={r.id} className={`p-3 ${skipped ? "opacity-60" : ""}`} data-testid="import-row">
              <div className="flex flex-wrap justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-ink-500">Row {r.rowNumber}{p.section ? ` · ${p.section}` : ""}</p>
                  <p className="font-medium text-ink-900">{p.title || <span className="text-rose-700">No title</span>}</p>
                  <p className="text-xs text-ink-500"><q>{p.raw}</q></p>
                  {chosen ? <p className="text-sm text-emerald-700">✓ {chosen.editionLabel} {chosen.publicationYear} · {chosen.publisherName} · {formatIsbn(chosen.isbn13)}</p> : null}
                  {p.askSource ? <p className="text-sm text-amber-700">Bookdemics will find this book</p> : null}
                </div>
                <div className="text-right text-sm">
                  Qty <span className="tabular font-medium">{p.fixedQty ?? p.qty ?? (p.qtyInvalid ? <s className="text-rose-700">{p.qtyInvalid}</s> : "—")}</span>
                  <p className="mt-1 flex flex-wrap justify-end gap-1 text-xs">
                    {r.errors.map((e) => <span key={e} className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-700">! {ERR[e] ?? e}</span>)}
                    {r.warnings.includes("choose_edition") ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">? Choose edition</span> : null}
                    {r.warnings.includes("possible_repeat") ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">⧉ Possible repeat</span> : null}
                    {r.warnings.includes("unknown_title") ? <span className="rounded bg-ivory-100 px-1.5 py-0.5">Not in our catalogue</span> : null}
                    {skipped ? <span className="rounded bg-ivory-100 px-1.5 py-0.5">Removed</span> : null}
                  </p>
                </div>
              </div>
              {staged ? (
                <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-2">
                  {!skipped && (r.errors.includes("invalid_qty") || r.errors.includes("missing_qty")) ? (
                    <ActionForm action={importRowAction} submit="Save" variant="secondary" hideSuccess className="flex items-end gap-2">
                      {hid(r.id)}
                      <input type="hidden" name="op" value="qty" />
                      <label className="text-xs">Copies<input name="qty" type="number" min={1} aria-label={`Copies for row ${r.rowNumber}`} className="mt-1 min-h-11 w-24 rounded-md border border-line px-2" /></label>
                    </ActionForm>
                  ) : null}
                  {!skipped && p.match.candidates.length > 1 && !p.askSource ? (
                    <details open={r.warnings.includes("choose_edition")} className="min-w-0 max-w-full basis-full">
                      <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-emerald-700">Choose edition for row {r.rowNumber}</summary>
                      <ActionForm action={importRowAction} submit="Use this edition" variant="secondary" hideSuccess className="space-y-1">
                        {hid(r.id)}
                        <input type="hidden" name="op" value="edition" />
                        {p.match.candidates.map((id) => cards.get(id)).filter((c) => !!c).map((c) => (
                          <label key={c!.editionId} className="flex gap-2 rounded border border-line p-2 text-sm">
                            <input type="radio" name="editionId" value={c!.editionId} defaultChecked={c!.editionId === p.chosenEditionId} />
                            <span>{c!.titleName} · <strong>{c!.editionLabel}</strong> {c!.publicationYear} · {c!.publisherName}<span className="block text-ink-500">{formatIsbn(c!.isbn13)} · {formatNaira(c!.priceKobo)} · {c!.available > 0 ? `${c!.available} in stock` : "to source"}</span></span>
                          </label>
                        ))}
                      </ActionForm>
                      <ActionForm action={importRowAction} submit="None of these — ask Bookdemics to source" variant="ghost" hideSuccess>
                        {hid(r.id)}
                        <input type="hidden" name="op" value="source" />
                      </ActionForm>
                    </details>
                  ) : null}
                  {!skipped && r.warnings.includes("unknown_title") ? (
                    <ActionForm action={importRowAction} submit="Ask Bookdemics to source" variant="ghost" hideSuccess>
                      {hid(r.id)}
                      <input type="hidden" name="op" value="source" />
                    </ActionForm>
                  ) : null}
                  {!skipped && r.warnings.includes("possible_repeat") ? (
                    <ActionForm action={importRowAction} submit="Keep" variant="ghost" hideSuccess>
                      {hid(r.id)}
                      <input type="hidden" name="op" value="keep" />
                    </ActionForm>
                  ) : null}
                  <ActionForm action={importRowAction} submit={skipped ? "Put back" : "Remove"} variant="ghost" hideSuccess>
                    {hid(r.id)}
                    <input type="hidden" name="op" value={skipped ? "unskip" : "skip"} />
                  </ActionForm>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {staged ? (
        <div className="sticky bottom-0 mt-4 flex flex-wrap items-start gap-3 border-t border-line bg-ivory-50 py-3">
          <ActionForm action={commitImportAction} submit={`Add ${kept.length} books to my list`} testId="commit-import">
            <input type="hidden" name="requestId" value={view.request.id} />
            <input type="hidden" name="batchId" value={batch.id} />
            {blocking ? <p className="text-sm text-amber-700">{blocking} {blocking === 1 ? "row needs" : "rows need"} your attention first.</p> : null}
          </ActionForm>
          <form action={discardImportAction}>
            <input type="hidden" name="requestId" value={view.request.id} />
            <input type="hidden" name="batchId" value={batch.id} />
            <button className="mt-2 min-h-11 rounded-md border border-line px-4">Discard this file</button>
          </form>
        </div>
      ) : null}
    </>
  );
}
