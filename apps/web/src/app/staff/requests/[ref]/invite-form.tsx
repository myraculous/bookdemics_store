"use client";
/** C-11 invite: create the link, then copy the message or open WhatsApp. */
import { Button, InlineAlert } from "@bookdemics/ui";
import { useActionState, useState } from "react";
import { inviteAction, type InviteState } from "../../request-actions";

const input = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-line bg-white px-3";

export function InviteForm({ requestId }: { requestId: string }) {
  const [state, run, pending] = useActionState<InviteState, FormData>(inviteAction, null);
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <form action={run} className="space-y-2">
        <input type="hidden" name="requestId" value={requestId} />
        <label className="block text-sm font-medium">Contact name<input name="contactName" placeholder="Mrs. Bello" className={input} /></label>
        <label className="block text-sm font-medium">Email<input name="email" type="email" placeholder="name@school.com" className={input} /></label>
        <p className="text-xs text-ink-500">They sign in with a code sent to this email.</p>
        <label className="block text-sm font-medium">WhatsApp number (optional)<input name="phone" type="tel" placeholder="0803 000 0000" className={input} /></label>
        <fieldset className="text-sm">
          <legend className="font-medium">Role</legend>
          <div className="flex flex-wrap gap-3">
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="roles" value="approver" defaultChecked /> Approver</label>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="roles" value="buyer" /> Buyer</label>
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="roles" value="org_admin" /> School admin</label>
          </div>
        </fieldset>
        <Button type="submit" pending={pending} variant="secondary">Create invitation</Button>
      </form>
      {state?.error ? <div className="mt-2"><InlineAlert tone="error" title={state.error} /></div> : null}
      {state?.ok && state.text ? (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-medium">
            Message to send
            <textarea readOnly value={state.text} rows={4} className="mt-1 w-full min-w-0 rounded-md border border-line p-2 text-sm" data-testid="invite-message" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={async () => { await navigator.clipboard?.writeText(state.text!).catch(() => undefined); setCopied(true); }}>{copied ? "Copied" : "Copy message"}</Button>
            {state.whatsapp ? <a href={state.whatsapp} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-md border border-line px-4">Open WhatsApp</a> : null}
          </div>
          <p className="text-xs text-ink-500">The link works once, for this school only, for 14 days. It isn&apos;t shown again.</p>
        </div>
      ) : null}
    </div>
  );
}
