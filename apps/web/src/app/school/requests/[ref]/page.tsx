/** S-SCH-03 request detail: lines by class (original vs current), primary action, files, timeline. */
import { formatLagosDateTime, formatNaira } from "@bookdemics/core";
import { getDb, requestForSchool, searchCatalogue, SCHOOL_EDITABLE, type RequestView } from "@bookdemics/db";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { formatIsbn } from "@/components/book";
import { Changed, RequestStatus } from "@/components/request-bits";
import { INTAKE_LABEL, MATCH_LABEL } from "@/lib/request-labels";
import { orNotFound, schoolSession } from "@/lib/school";
import { addFromCatalogueAction, dismissWelcomeAction, lineAction, messageAction, pasteListAction, requestStatusAction, uploadListAction } from "../../actions";

export const metadata: Metadata = { title: "Request" };
export const dynamic = "force-dynamic";

const input = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";
type Line = RequestView["lines"][number];

function lastChange(view: RequestView, lineId: string, field: string) {
  return [...view.changes].reverse().find((c) => c.requestLineId === lineId && c.field === field);
}

function LineRow({ view, l, editable }: { view: RequestView; l: Line; editable: boolean }) {
  const r = view.request;
  const qtyChange = lastChange(view, l.id, "qty");
  const excluded = l.lineStatus === "excluded";
  const hidden = (
    <>
      <input type="hidden" name="requestId" value={r.id} />
      <input type="hidden" name="lineId" value={l.id} />
    </>
  );
  return (
    <li className={`p-3 ${excluded ? "bg-ivory-50 opacity-70" : ""}`} data-testid="request-line">
      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          {l.card ? (
            <>
              <p className="font-medium text-ink-900">{l.card.titleName}</p>
              <p className="text-sm text-ink-500">
                {l.card.editionLabel} · {l.card.publisherName} {l.card.publicationYear} · {formatIsbn(l.card.isbn13)} · {formatNaira(l.card.priceKobo)}
              </p>
            </>
          ) : (
            <p className="font-medium text-ink-900">{l.origTitle ?? l.origText}</p>
          )}
          <p className="mt-1 text-xs text-ink-500">
            Your list said: <q>{l.origText}</q>
          </p>
          <p className="mt-1 flex flex-wrap gap-1 text-xs">
            <span className={`rounded px-1.5 py-0.5 ${l.matchStatus === "matched" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{MATCH_LABEL[l.matchStatus]}</span>
            {l.flags.includes("qty_missing") ? <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-700">Quantity needed</span> : null}
            {l.flags.includes("possible_repeat") ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">Possible repeat</span> : null}
            {excluded ? <span className="rounded bg-ivory-100 px-1.5 py-0.5">Removed</span> : null}
          </p>
        </div>
        <div className="text-right">
          <span className="text-sm text-ink-500">Qty </span>
          <span data-testid="line-qty">
            {l.flags.includes("qty_missing") ? <span className="text-rose-700">—</span> : <Changed from={qtyChange ? qtyChange.oldValue : null} to={String(l.qtyRequested)} source={qtyChange?.source} reason={qtyChange?.reason} />}
          </span>
        </div>
      </div>
      {editable && !excluded ? (
        <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-2">
          <ActionForm action={lineAction} submit="Update qty" variant="secondary" hideSuccess className="flex items-end gap-2">
            {hidden}
            <input type="hidden" name="op" value="qty" />
            <label className="text-xs">Copies<input name="qty" type="number" min={1} defaultValue={l.flags.includes("qty_missing") ? "" : l.qtyRequested} aria-label={`Copies of ${l.origTitle ?? "this book"}`} className="mt-1 min-h-11 w-24 rounded-md border border-line px-2" /></label>
          </ActionForm>
          {l.candidates.length > 1 || l.matchStatus === "suggested" ? (
            <details className="min-w-0 max-w-full">
              <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-emerald-700">{l.matchStatus === "ambiguous" ? "Choose edition" : "Change edition"}</summary>
              <ActionForm action={lineAction} submit="Use this edition" variant="secondary" hideSuccess className="mt-1 space-y-1">
                {hidden}
                <input type="hidden" name="op" value="edition" />
                {l.candidates.map((c) => (
                  <label key={c.editionId} className="flex gap-2 rounded border border-line bg-white p-2 text-sm">
                    <input type="radio" name="editionId" value={c.editionId} defaultChecked={c.editionId === l.editionId} />
                    <span>
                      {c.titleName} · <strong>{c.editionLabel}</strong> {c.publicationYear} · {c.publisherName}
                      <span className="block text-ink-500">{formatIsbn(c.isbn13)} · {formatNaira(c.priceKobo)} · {c.available > 0 ? `${c.available} in stock` : "to source"}</span>
                    </span>
                  </label>
                ))}
              </ActionForm>
              <ActionForm action={lineAction} submit="None of these — ask Bookdemics to source" variant="ghost" hideSuccess>
                {hidden}
                <input type="hidden" name="op" value="source" />
              </ActionForm>
            </details>
          ) : null}
          {l.flags.includes("possible_repeat") ? (
            <ActionForm action={lineAction} submit="Keep both" variant="ghost" hideSuccess>
              {hidden}
              <input type="hidden" name="op" value="keep" />
            </ActionForm>
          ) : null}
          <ActionForm action={lineAction} submit="Remove" variant="ghost" hideSuccess>
            {hidden}
            <input type="hidden" name="op" value="remove" />
          </ActionForm>
        </div>
      ) : null}
      {editable && excluded ? (
        <ActionForm action={lineAction} submit="Put back" variant="ghost" hideSuccess>
          {hidden}
          <input type="hidden" name="op" value="restore" />
        </ActionForm>
      ) : null}
    </li>
  );
}

export default async function SchoolRequestPage({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ welcome?: string; add?: string; q?: string; imported?: string }> }) {
  const { ref } = await params;
  const sp = await searchParams;
  const { session } = await schoolSession(`/school/requests/${ref}`);
  const view = await orNotFound(requestForSchool(getDb(), session.user.id, ref));
  const r = view.request;
  const editable = SCHOOL_EDITABLE.includes(r.status);
  const canAdd = ["draft", "needs_clarification"].includes(r.status);
  const live = view.lines.filter((l) => l.lineStatus !== "excluded");
  const showWelcome = r.createdByType === "staff" && !r.welcomeSeenAt && (sp.welcome === "1" || r.status === "awaiting_school_confirmation");
  const search = sp.add === "catalogue" && sp.q ? await searchCatalogue(getDb(), sp.q) : null;
  const sectionNames = view.sections.map((s) => s.name);
  return (
    <>
      <p className="text-sm"><Link href="/school/requests" className="text-emerald-700 underline">Requests</Link></p>
      {showWelcome ? (
        <section className="mt-3 rounded-lg border border-emerald-700/40 bg-emerald-50 p-4" aria-labelledby="welcome-h">
          <h2 id="welcome-h" className="font-serif text-xl text-emerald-700">Here&apos;s the list we prepared from your {INTAKE_LABEL[r.intakeSource] ?? "message"} message</h2>
          <p className="mt-1 text-ink-700">Check quantities and editions, then confirm. Where we changed something, you&apos;ll see your original crossed out beside the new value and why.</p>
          <form action={dismissWelcomeAction}><input type="hidden" name="requestId" value={r.id} /><button className="mt-2 min-h-11 text-sm text-emerald-700 underline">Got it</button></form>
        </section>
      ) : null}
      {sp.imported ? (
        <div className="mt-3"><InlineAlert tone="success" title={sp.imported === "again" ? "That file was already added to this list." : `Added ${sp.imported} books from your file.`} /></div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl"><span className="tabular">{r.ref}</span> · {r.title}</h1>
        <RequestStatus status={r.status} />
      </div>
      <p className="text-sm text-ink-500">
        {view.organisation.name} · {live.length} books · started {formatLagosDateTime(r.createdAt)} {r.createdByType === "staff" ? "by Bookdemics" : ""} via {INTAKE_LABEL[r.intakeSource]}
      </p>

      <div className="mt-4">
        {r.status === "draft" ? (
          <ActionForm action={requestStatusAction} submit="Send list to Bookdemics" testId="primary-action">
            <input type="hidden" name="requestId" value={r.id} />
            <input type="hidden" name="op" value="submit" />
          </ActionForm>
        ) : r.status === "awaiting_school_confirmation" ? (
          <ActionForm action={requestStatusAction} submit="Confirm list" testId="primary-action">
            <input type="hidden" name="requestId" value={r.id} />
            <input type="hidden" name="op" value="confirm" />
          </ActionForm>
        ) : r.status === "needs_clarification" ? (
          <InlineAlert tone="warning" title="Bookdemics asked a question">Read it in the conversation below and reply there.</InlineAlert>
        ) : r.status === "confirmed" ? (
          <InlineAlert tone="success" title="List confirmed">We&apos;re preparing your quote. Changing a line now sends the list back for review.</InlineAlert>
        ) : (
          <InlineAlert tone="info" title="Bookdemics is reviewing your list">We&apos;ll message you here if anything needs your input.</InlineAlert>
        )}
      </div>

      {canAdd ? (
        <section className="mt-6 rounded-lg border border-line bg-white p-4" aria-labelledby="add-h">
          <h2 id="add-h" className="font-serif text-xl">Add books</h2>
          <nav aria-label="Ways to add books" className="mt-2 flex flex-wrap gap-2 text-sm">
            {[["upload", "Upload a list"], ["paste", "Paste a list"], ["catalogue", "Search our catalogue"]].map(([k, l]) => (
              <Link key={k} href={`?add=${k}`} aria-current={sp.add === k ? "page" : undefined} className={sp.add === k ? "rounded-full bg-ink-900 px-3 py-1 text-white" : "rounded-full border border-line px-3 py-1"}>{l}</Link>
            ))}
          </nav>
          {sp.add === "upload" ? (
            <ActionForm action={uploadListAction} submit="Upload" className="mt-3 space-y-2">
              <input type="hidden" name="requestId" value={r.id} />
              <label className="block text-sm font-medium">
                Booklist file
                <input name="file" type="file" accept=".xlsx,.csv,.docx,.txt,.pdf,.jpg,.jpeg,.png" className="mt-1 block w-full min-w-0 text-sm" />
              </label>
              <p className="text-xs text-ink-500">Excel or CSV up to 20 MB: we&apos;ll show you the columns first. Word: we read tables and lines. PDF or photo: we type it up for you.</p>
            </ActionForm>
          ) : null}
          {sp.add === "paste" ? (
            <ActionForm action={pasteListAction} submit="Add these books" className="mt-3 space-y-2">
              <input type="hidden" name="requestId" value={r.id} />
              <label className="block text-sm font-medium">
                Class for lines without a heading (optional)
                <input name="section" list="sections" placeholder="JSS 1" className={input} />
              </label>
              <label className="block text-sm font-medium">
                Your list, one book per line
                <textarea name="text" rows={8} placeholder={"JSS 1\nNew Horizon Mathematics x 40\nBright Path English - 40 copies"} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 text-sm" />
              </label>
            </ActionForm>
          ) : null}
          {sp.add === "catalogue" ? (
            <div className="mt-3">
              <form className="flex gap-2" role="search">
                <input type="hidden" name="add" value="catalogue" />
                <label htmlFor="cat-q" className="sr-only">Search the catalogue</label>
                <input id="cat-q" name="q" defaultValue={sp.q ?? ""} placeholder="Title, ISBN or class" className="min-h-11 w-full min-w-0 rounded-md border border-line px-3" />
                <button className="min-h-11 rounded-md bg-ink-900 px-4 text-white">Search</button>
              </form>
              {search ? (
                <ul className="mt-3 divide-y divide-line">
                  {search.groups.flatMap((g) => g.editions).slice(0, 12).map((c) => (
                    <li key={c.editionId} className="grid gap-2 py-2 sm:grid-cols-[1fr_auto] sm:items-end">
                      <span className="text-sm">
                        <span className="font-medium">{c.titleName}</span> · {c.editionLabel} {c.publicationYear}
                        <span className="block text-ink-500">{c.publisherName} · {formatIsbn(c.isbn13)} · {formatNaira(c.priceKobo)}</span>
                      </span>
                      <ActionForm action={addFromCatalogueAction} submit="Add" variant="secondary" className="flex items-end gap-2">
                        <input type="hidden" name="requestId" value={r.id} />
                        <input type="hidden" name="editionId" value={c.editionId} />
                        <label className="text-xs">Class<input name="section" list="sections" defaultValue={c.classes[0] ?? sectionNames[0] ?? ""} className="mt-1 min-h-11 w-24 rounded-md border border-line px-2" /></label>
                        <label className="text-xs">Copies<input name="qty" type="number" min={1} defaultValue={1} className="mt-1 min-h-11 w-20 rounded-md border border-line px-2" /></label>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <datalist id="sections">{sectionNames.map((n) => <option key={n} value={n} />)}</datalist>
        </section>
      ) : null}

      <section className="mt-6" aria-labelledby="lines-h">
        <h2 id="lines-h" className="font-serif text-2xl">Books</h2>
        {view.lines.length === 0 ? <p className="mt-2 text-ink-500">No books yet.</p> : null}
        {view.sections.map((s) => {
          const lines = view.lines.filter((l) => l.sectionId === s.id);
          if (!lines.length) return null;
          return (
            <div key={s.id} className="mt-4">
              <h3 className="text-lg font-semibold">{s.name} <span className="text-sm font-normal text-ink-500">· {lines.filter((l) => l.lineStatus !== "excluded").length} books</span></h3>
              <ul className="mt-2 divide-y divide-line rounded-lg border border-line bg-white">
                {lines.map((l) => <LineRow key={l.id} view={view} l={l} editable={editable} />)}
              </ul>
            </div>
          );
        })}
      </section>

      {view.attachments.length ? (
        <section className="mt-6 rounded-lg border border-line bg-white p-4">
          <h2 className="font-serif text-xl">Files</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {view.attachments.map((a) => (
              <li key={a.id}>
                <a href={`/files/${a.id}`} className="text-emerald-700 underline">{a.filename}</a> <span className="text-ink-500">· {a.kind} · {formatLagosDateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6 rounded-lg border border-line bg-white p-4" aria-labelledby="timeline-h">
        <h2 id="timeline-h" className="font-serif text-xl">Conversation and history</h2>
        <ol className="mt-2 space-y-2 text-sm">
          {view.events.map((e) => (
            <li key={e.id} className={e.kind === "message" ? `rounded-md p-2 ${e.actorType === "staff" ? "bg-emerald-50" : "bg-ivory-100"}` : ""}>
              <span className="text-ink-500">{formatLagosDateTime(e.at)} · {e.actorType === "staff" ? "Bookdemics" : e.actorType === "school" ? "Your school" : "System"}</span>
              <span className="block">
                {e.kind === "attachment" ? `Added a file (${e.body})` : e.body ?? ""}
                {e.attachmentId && e.kind === "correction" ? <> · <a className="text-emerald-700 underline" href={`/files/${e.attachmentId}`}>source</a></> : null}
              </span>
            </li>
          ))}
        </ol>
        {!["cancelled", "closed"].includes(r.status) ? (
          <ActionForm action={messageAction} submit="Send message" variant="secondary" className="mt-3">
            <input type="hidden" name="requestId" value={r.id} />
            <label className="block text-sm font-medium">Message to Bookdemics<textarea name="body" rows={3} className="mt-1 w-full min-w-0 rounded-md border border-line p-2" /></label>
          </ActionForm>
        ) : null}
      </section>
    </>
  );
}
