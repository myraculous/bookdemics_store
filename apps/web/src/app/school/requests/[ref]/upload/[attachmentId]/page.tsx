/** S-SCH-05 steps 1–2: choose the sheet, header row and columns, with a preview of the first rows. */
import { getDb, requestForSchool, SCHOOL_EDITABLE } from "@bookdemics/db";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/action-form";
import { orNotFound, schoolSession } from "@/lib/school";
import { inspectForMapping } from "@/lib/school-files";
import { stageSpreadsheetAction } from "../../../../actions";

export const metadata: Metadata = { title: "Match your columns" };
export const dynamic = "force-dynamic";

const FIELDS = [
  ["title", "Book title"],
  ["qty", "Quantity"],
  ["class", "Class"],
  ["author", "Author"],
  ["isbn", "ISBN"],
  ["publisher", "Publisher"],
  ["edition", "Edition"],
] as const;
const sel = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-2";

export default async function MappingPage({ params, searchParams }: { params: Promise<{ ref: string; attachmentId: string }>; searchParams: Promise<{ sheet?: string }> }) {
  const { ref, attachmentId } = await params;
  const { sheet } = await searchParams;
  if (!z.string().uuid().safeParse(attachmentId).success) notFound();
  const { session } = await schoolSession(`/school/requests/${ref}/upload/${attachmentId}`);
  const view = await orNotFound(requestForSchool(getDb(), session.user.id, ref));
  if (!SCHOOL_EDITABLE.includes(view.request.status)) notFound();
  const info = await orNotFound(inspectForMapping(view.request.organisationId, view.request.id, attachmentId, sheet));
  const width = Math.max(1, ...info.preview.map((r) => r.length));
  const header = info.headerRow !== null ? info.preview[info.headerRow] : null;
  const colName = (c: number) => `Column ${String.fromCharCode(65 + c)}${header?.[c] ? `: ${header[c]}` : ""}`;
  return (
    <>
      <p className="text-sm"><Link href={`/school/requests/${ref}`} className="text-emerald-700 underline">{ref}</Link></p>
      <h1 className="mt-1 text-3xl">Match your columns</h1>
      <p className="mt-1 text-ink-500">{info.attachment.filename}. We&apos;ve guessed the columns; check them before we read the rows.</p>
      {info.sheets.length > 1 ? (
        <nav aria-label="Sheets" className="mt-4 flex flex-wrap gap-2 text-sm">
          {info.sheets.map((s) => (
            <Link key={s.name} href={`?sheet=${encodeURIComponent(s.name)}`} aria-current={s.name === info.sheet ? "page" : undefined} className={s.name === info.sheet ? "rounded-full bg-ink-900 px-3 py-1 text-white" : "rounded-full border border-line px-3 py-1"}>
              {s.name} <span className="opacity-70">({s.rows} rows)</span>
            </Link>
          ))}
        </nav>
      ) : null}
      <div className="relative mt-4 overflow-x-auto rounded-lg border border-line bg-white">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">First rows of {info.sheet}</caption>
          <thead className="bg-ivory-100"><tr><th className="p-2">Row</th>{Array.from({ length: width }, (_, c) => <th key={c} className="p-2">{String.fromCharCode(65 + c)}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {info.preview.map((row, i) => (
              <tr key={i} className={i === info.headerRow ? "bg-emerald-50 font-medium" : ""}>
                <td className="p-2 tabular text-ink-500">{i + 1}</td>
                {Array.from({ length: width }, (_, c) => <td key={c} className="whitespace-nowrap p-2">{row[c]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ActionForm action={stageSpreadsheetAction} submit="Check rows" className="mt-4 rounded-lg border border-line bg-white p-4">
        <input type="hidden" name="requestId" value={view.request.id} />
        <input type="hidden" name="attachmentId" value={attachmentId} />
        <input type="hidden" name="sheet" value={info.sheet} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium">
            Header row
            <select name="headerRow" defaultValue={info.headerRow === null ? "none" : String(info.headerRow)} className={sel}>
              <option value="none">No header row</option>
              {info.preview.map((_, i) => <option key={i} value={i}>Row {i + 1}</option>)}
            </select>
          </label>
          {FIELDS.map(([k, label]) => (
            <label key={k} className="text-sm font-medium">
              {label}
              <select name={`map_${k}`} defaultValue={info.mapping[k] === undefined ? "" : String(info.mapping[k])} className={sel}>
                <option value="">{k === "title" ? "Choose a column" : "Not in this file"}</option>
                {Array.from({ length: width }, (_, c) => <option key={c} value={c}>{colName(c)}</option>)}
              </select>
            </label>
          ))}
        </div>
      </ActionForm>
    </>
  );
}
