import { requestTone, REQUEST_STATUS_LABEL } from "@/lib/request-labels";

export function RequestStatus({ status, labels = REQUEST_STATUS_LABEL }: { status: string; labels?: Record<string, string> }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${requestTone(status)}`}>{labels[status] ?? status}</span>;
}

/** C-06 original vs current value: original struck through beside the new value, with the source. */
export function Changed({ from, to, source, reason }: { from: string | null; to: string; source?: string | null; reason?: string | null }) {
  if (from === null || from === to) return <span className="tabular">{to}</span>;
  return (
    <span className="tabular">
      <s className="text-ink-500" aria-label={`was ${from}`}>{from}</s> <span className="font-semibold text-ink-900">{to}</span>
      {source === "voice_note" ? (
        <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-amber-50 px-1 text-xs text-amber-700" title={reason ?? "From a voice note"}>
          <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3 fill-current"><path d="M8 10a2 2 0 0 0 2-2V3a2 2 0 1 0-4 0v5a2 2 0 0 0 2 2Zm4-2a.5.5 0 0 1 1 0 5 5 0 0 1-4.5 4.98V15h-1v-2.02A5 5 0 0 1 3 8a.5.5 0 0 1 1 0 4 4 0 0 0 8 0Z" /></svg>
          voice note
        </span>
      ) : null}
      {reason ? <span className="block text-xs text-ink-500">{reason}</span> : null}
    </span>
  );
}
