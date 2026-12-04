/** S-STF-03 request workspace: source panel (message, files, voice notes + transcript) beside the lines. */
import { formatLagosDateTime, formatNaira } from "@bookdemics/core";
import { getDb, NotFoundError, requestForStaff, STAFF_EDITABLE } from "@bookdemics/db";
import { InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { formatIsbn } from "@/components/book";
import { Changed, RequestStatus } from "@/components/request-bits";
import { INTAKE_LABEL, MATCH_LABEL, STAFF_REQUEST_STATUS_LABEL } from "@/lib/request-labels";
import { staffPage } from "@/lib/staff";
import { Forbidden } from "../../forbidden";
import { fallbackAction, noteAction, revokeInviteAction, staffAddLinesAction, staffLineAction, staffStatusAction, staffUploadAction, transcriptAction } from "../../request-actions";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Request" };
export const dynamic = "force-dynamic";
const input = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";
const small = "min-h-11 rounded-md border border-line px-2";

export default async function WorkspacePage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const ctx = await staffPage(undefined, `/staff/requests/${ref}`);
  if (ctx === "forbidden") return <Forbidden />;
  let v;
  try {
    v = await requestForStaff(getDb(), ref);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  const r = v.request;
  const editable = STAFF_EDITABLE.includes(r.status);
  const audio = v.attachments.filter((a) => a.kind === "audio");
  const hid = (lineId: string) => (
    <>
      <input type="hidden" name="requestId" value={r.id} />
      <input type="hidden" name="lineId" value={lineId} />
    </>
  );
  const status = (action: string, label: string, opts: { variant?: "primary" | "secondary" | "ghost"; message?: boolean; confirm?: string } = {}) => (
    <ActionForm action={staffStatusAction} submit={label} variant={opts.variant ?? "secondary"} confirm={opts.confirm} className={opts.message ? "w-full" : ""}>
      <input type="hidden" name="requestId" value={r.id} />
      <input type="hidden" name="action" value={action} />
      {opts.message ? <label className="block text-sm font-medium">Question for the school<textarea name="message" rows={2} className="mt-1 w-full min-w-0 rounded-md border border-line p-2" /></label> : null}
    </ActionForm>
  );
  const sectionName = (id: string | null) => v.sections.find((s) => s.id === id)?.name ?? "General";
  return (
    <>
      <p className="text-sm"><Link href="/staff/requests" className="text-emerald-700 underline">Requests</Link></p>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl tabular">{r.ref}</h1>
        <RequestStatus status={r.status} labels={STAFF_REQUEST_STATUS_LABEL} />
        <span className="text-sm text-ink-500">revision {r.revision}</span>
      </div>
      <p className="text-sm text-ink-500">
        {v.organisation.name}{v.organisation.status === "pending" ? " (not yet approved)" : ""} · {r.title} · {INTAKE_LABEL[r.intakeSource]} · created {formatLagosDateTime(r.createdAt)}
      </p>

      <div className="mt-4 flex flex-wrap items-start gap-2">
        {r.status === "submitted" ? status("pick_up", "Start review", { variant: "primary" }) : null}
        {["in_review", "submitted"].includes(r.status) && r.createdByType === "staff" ? status("share_for_confirmation", "Send to school to confirm", { variant: "primary" }) : null}
        {["in_review", "submitted"].includes(r.status) && r.createdByType === "school" ? status("confirm", "Confirm list", { variant: "primary" }) : null}
        {!["cancelled", "closed", "quoted"].includes(r.status) ? status("cancel", "Cancel request", { variant: "ghost", confirm: `Cancel ${r.ref}?` }) : null}
      </div>
      {["in_review", "submitted", "awaiting_school_confirmation"].includes(r.status) ? (
        <details className="mt-2 max-w-xl"><summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-emerald-700">Ask the school a question</summary>{status("ask_clarification", "Send question", { message: true })}</details>
      ) : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[380px_1fr]">
        <aside className="min-w-0 space-y-4" aria-label="Source">
          {r.sourceText ? (
            <section className="rounded-lg border border-line p-4">
              <h2 className="font-serif text-lg">Message as received</h2>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded bg-ivory-50 p-2 text-xs">{r.sourceText}</pre>
            </section>
          ) : null}
          <section className="rounded-lg border border-line p-4">
            <h2 className="font-serif text-lg">Files and voice notes</h2>
            {v.attachments.length === 0 ? <p className="mt-1 text-sm text-ink-500">None.</p> : null}
            <ul className="mt-2 space-y-3 text-sm">
              {v.attachments.map((a) => (
                <li key={a.id}>
                  <a href={`/files/${a.id}`} className="text-emerald-700 underline">{a.filename}</a> <span className="text-ink-500">· {a.kind}</span>
                  {a.kind === "audio" ? (
                    <>
                      <audio controls preload="none" src={`/files/${a.id}`} className="mt-1 w-full" aria-label={`Voice note ${a.filename}`} />
                      <ActionForm action={transcriptAction} submit="Save transcript" variant="secondary">
                        <input type="hidden" name="requestId" value={r.id} />
                        <input type="hidden" name="attachmentId" value={a.id} />
                        <label className="mt-1 block text-xs font-medium">
                          Transcription isn&apos;t set up — type what you hear
                          <textarea name="transcript" rows={3} defaultValue={a.transcriptConfirmed ?? ""} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 text-sm" />
                        </label>
                      </ActionForm>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
            {editable ? (
              <ActionForm action={staffUploadAction} submit="Attach" variant="secondary" className="mt-3">
                <input type="hidden" name="requestId" value={r.id} />
                <label className="block text-xs font-medium">Add files or voice notes<input name="files" type="file" multiple className="mt-1 block w-full min-w-0 text-sm" /></label>
              </ActionForm>
            ) : null}
          </section>
          <section className="rounded-lg border border-line p-4">
            <h2 className="font-serif text-lg">Invite school contact</h2>
            {v.invites.length ? (
              <ul className="mt-1 space-y-1 text-sm">
                {v.invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-2">
                    {i.contactName} · {i.phone ?? i.email} · {i.status}{i.openedAt ? " · opened" : ""}
                    {i.status === "active" ? (
                      <form action={revokeInviteAction}><input type="hidden" name="requestId" value={r.id} /><input type="hidden" name="invitationId" value={i.id} /><button className="text-xs text-rose-700 underline">Revoke</button></form>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="mt-2"><InviteForm requestId={r.id} /></div>
          </section>
          <section className="rounded-lg border border-line p-4">
            <h2 className="font-serif text-lg">School continued on WhatsApp</h2>
            <ActionForm action={fallbackAction} submit="Record" variant="secondary" className="mt-2 space-y-2">
              <input type="hidden" name="requestId" value={r.id} />
              <label className="block text-sm">Step<select name="step" className={input}><option value="sign_in">Signing in</option><option value="review_list">Reviewing the list</option><option value="upload">Uploading</option><option value="quote">Quote</option><option value="payment">Payment</option><option value="other">Other</option></select></label>
              <label className="block text-sm">Reason<select name="reason" className={input}><option value="couldnt_sign_in">Couldn&apos;t sign in</option><option value="no_smartphone">No smartphone or data</option><option value="prefers_whatsapp">Prefers WhatsApp</option><option value="link_expired">Link expired</option><option value="other">Other</option></select></label>
              <label className="block text-sm">Note (optional)<input name="note" className={input} /></label>
            </ActionForm>
            {v.fallbacks.length ? <p className="mt-2 text-xs text-ink-500">{v.fallbacks.length} recorded</p> : null}
          </section>
        </aside>

        <div className="min-w-0 space-y-4">
          <section className="rounded-lg border border-line p-4" aria-labelledby="lines-h">
            <h2 id="lines-h" className="font-serif text-xl">Lines <span className="text-sm font-sans text-ink-500">({v.lines.filter((l) => l.lineStatus !== "excluded").length})</span></h2>
            <ul className="mt-2 divide-y divide-line">
              {v.lines.map((l) => {
                const qc = [...v.changes].reverse().find((c) => c.requestLineId === l.id && c.field === "qty");
                const excluded = l.lineStatus === "excluded";
                return (
                  <li key={l.id} className={`py-3 ${excluded ? "opacity-60" : ""}`} data-testid="staff-line">
                    <div className="grid gap-2 md:grid-cols-[1fr_auto]">
                      <div className="min-w-0">
                        <p className="text-xs text-ink-500">{sectionName(l.sectionId)} · original: <q>{l.origText}</q></p>
                        {l.card ? (
                          <p className="font-medium">{l.card.titleName} <span className="font-normal text-ink-500">· {l.card.editionLabel} {l.card.publicationYear} · {l.card.sku} · {formatIsbn(l.card.isbn13)} · {formatNaira(l.card.priceKobo)} · {l.card.available} available</span></p>
                        ) : (
                          <p className="font-medium">{l.origTitle ?? l.origText}</p>
                        )}
                        <p className="mt-1 flex flex-wrap gap-1 text-xs">
                          <span className={`rounded px-1.5 py-0.5 ${l.matchStatus === "matched" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{MATCH_LABEL[l.matchStatus]}</span>
                          {l.flags.includes("qty_missing") ? <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-700">Quantity needed</span> : null}
                          {l.flags.includes("possible_repeat") ? <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">Possible repeat</span> : null}
                          {l.origNotes ? <span className="rounded bg-ivory-100 px-1.5 py-0.5">{l.origNotes}</span> : null}
                        </p>
                      </div>
                      <div className="text-right text-sm">
                        Qty <span data-testid="line-qty">{l.flags.includes("qty_missing") ? "—" : <Changed from={qc ? qc.oldValue : null} to={String(l.qtyRequested)} source={qc?.source} reason={qc?.reason} />}</span>
                      </div>
                    </div>
                    {editable && !excluded ? (
                      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-2">
                        <ActionForm action={staffLineAction} submit="Set qty" variant="secondary" hideSuccess className="flex items-end gap-1">
                          {hid(l.id)}
                          <input type="hidden" name="op" value="qty" />
                          <input name="qty" type="number" min={1} aria-label={`Quantity for ${l.origTitle ?? "line"}`} defaultValue={l.flags.includes("qty_missing") ? "" : l.qtyRequested} className={`${small} w-20`} />
                        </ActionForm>
                        {l.candidates.length > 1 ? (
                          <ActionForm action={staffLineAction} submit="Use edition" variant="secondary" hideSuccess className="flex items-end gap-1">
                            {hid(l.id)}
                            <input type="hidden" name="op" value="edition" />
                            <select name="editionId" defaultValue={l.editionId ?? ""} aria-label="Edition" className={`${small} max-w-56`}>
                              <option value="" disabled>Choose edition</option>
                              {l.candidates.map((c) => <option key={c.editionId} value={c.editionId}>{c.editionLabel} {c.publicationYear} · {c.sku}</option>)}
                            </select>
                          </ActionForm>
                        ) : null}
                        <ActionForm action={staffLineAction} submit="Match" variant="ghost" hideSuccess className="flex items-end gap-1">
                          {hid(l.id)}
                          <input type="hidden" name="op" value="code" />
                          <input name="code" placeholder="ISBN or SKU" aria-label="ISBN or SKU" className={`${small} w-36`} />
                        </ActionForm>
                        {audio.length ? (
                          <details className="basis-full">
                            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-emerald-700">Add correction from this note</summary>
                            <ActionForm action={staffLineAction} submit="Save correction" variant="secondary" className="grid gap-2 sm:grid-cols-4">
                              {hid(l.id)}
                              <input type="hidden" name="op" value="correction" />
                              <label className="text-xs sm:col-span-2">Voice note<select name="attachmentId" className={input}>{audio.map((a) => <option key={a.id} value={a.id}>{a.filename}</option>)}</select></label>
                              <label className="text-xs">New quantity<input name="qty" type="number" min={1} className={input} /></label>
                              <label className="text-xs">At (seconds, optional)<input name="offset" type="number" min={0} className={input} /></label>
                              <label className="text-xs sm:col-span-4">What they said<input name="reason" placeholder="make Primary 3 English 45 not 40" className={input} /></label>
                            </ActionForm>
                          </details>
                        ) : null}
                        {l.flags.includes("possible_repeat") ? (
                          <ActionForm action={staffLineAction} submit="Keep both" variant="ghost" hideSuccess>{hid(l.id)}<input type="hidden" name="op" value="keep" /></ActionForm>
                        ) : null}
                        <ActionForm action={staffLineAction} submit="Remove" variant="ghost" hideSuccess>{hid(l.id)}<input type="hidden" name="op" value="remove" /></ActionForm>
                      </div>
                    ) : null}
                    {editable && excluded ? <ActionForm action={staffLineAction} submit="Put back" variant="ghost" hideSuccess>{hid(l.id)}<input type="hidden" name="op" value="restore" /></ActionForm> : null}
                  </li>
                );
              })}
            </ul>
            {editable ? (
              <details className="mt-3">
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-emerald-700">Add more lines</summary>
                <ActionForm action={staffAddLinesAction} submit="Add lines" variant="secondary" className="space-y-2">
                  <input type="hidden" name="requestId" value={r.id} />
                  <label className="block text-xs">Class (for lines without a heading)<input name="section" className={input} /></label>
                  <label className="block text-xs">Lines<textarea name="text" rows={4} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 text-sm" /></label>
                </ActionForm>
              </details>
            ) : null}
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-line p-4">
              <h2 className="font-serif text-lg">Timeline (school can see)</h2>
              <ol className="mt-2 max-h-96 space-y-2 overflow-auto text-sm">
                {v.events.map((e) => (
                  <li key={e.id}>
                    <span className="text-ink-500">{formatLagosDateTime(e.at)} · {e.actorType}</span>
                    <span className="block">{e.kind === "status" && e.toStatus ? `${STAFF_REQUEST_STATUS_LABEL[e.toStatus] ?? e.toStatus}${e.body ? `: ${e.body}` : ""}` : e.kind === "attachment" ? `File added (${e.body})` : e.body}</span>
                  </li>
                ))}
              </ol>
              <ActionForm action={noteAction} submit="Send to school" variant="secondary" className="mt-2">
                <input type="hidden" name="requestId" value={r.id} />
                <input type="hidden" name="kind" value="message" />
                <label className="block text-xs">Message<textarea name="body" rows={2} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 text-sm" /></label>
              </ActionForm>
            </div>
            <div className="rounded-lg border border-amber-700/30 bg-amber-50/40 p-4">
              <h2 className="font-serif text-lg">Internal notes (staff only)</h2>
              <ul className="mt-2 space-y-2 text-sm">
                {v.notes.map((n) => <li key={n.id}><span className="text-ink-500">{formatLagosDateTime(n.at)}</span><span className="block">{n.body}</span></li>)}
              </ul>
              <ActionForm action={noteAction} submit="Add note" variant="secondary" className="mt-2">
                <input type="hidden" name="requestId" value={r.id} />
                <input type="hidden" name="kind" value="note" />
                <label className="block text-xs">Note<textarea name="body" rows={2} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 text-sm" /></label>
              </ActionForm>
            </div>
          </section>
          {!editable ? <InlineAlert tone="info" title={`This request is ${r.status.replaceAll("_", " ")}; lines are locked.`} /> : null}
        </div>
      </div>
    </>
  );
}
