"use client";
import { Button, InlineAlert } from "@bookdemics/ui";
import { useActionState } from "react";
import { addToCartAction, sourcingEnquiryAction, type ActionState } from "./actions";

export function AddToCartForm({ editionId, max, disabled }: { editionId: string; max: number; disabled?: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(addToCartAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="editionId" value={editionId} />
      <div className="flex items-end gap-3">
        <div>
          <label htmlFor="qty" className="block text-sm font-medium text-ink-900">
            Quantity
          </label>
          <input
            id="qty"
            name="qty"
            type="number"
            inputMode="numeric"
            min={1}
            max={Math.max(1, Math.min(max, 500))}
            defaultValue={1}
            className="tabular mt-1 min-h-11 w-24 rounded-md border border-line bg-white px-3"
          />
        </div>
        <Button type="submit" name="next" value="stay" pending={pending} disabled={disabled} className="flex-1">
          Add to cart
        </Button>
      </div>
      <div aria-live="polite">
        {state?.error ? <InlineAlert tone="error" title="Couldn't add this book">{state.error}</InlineAlert> : null}
        {state?.ok ? (
          <InlineAlert tone="success" title={state.message ?? "Added"}>
            <a href="/cart" className="font-medium underline">
              Go to cart and check out
            </a>
          </InlineAlert>
        ) : null}
      </div>
    </form>
  );
}

export function EnquiryForm({ editionId, defaultText, compact }: { editionId?: string; defaultText?: string; compact?: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(sourcingEnquiryAction, null);
  if (state?.ok) return <InlineAlert tone="success" title="Request received">{state.message}</InlineAlert>;
  const input = "mt-1 min-h-11 w-full rounded-md border border-line bg-white px-3";
  return (
    <form action={action} className="space-y-3" noValidate>
      {editionId ? <input type="hidden" name="editionId" value={editionId} /> : null}
      {state?.error ? <InlineAlert tone="error" title="Check the form">{state.error}</InlineAlert> : null}
      {!editionId ? (
        <div>
          <label htmlFor="enq-text" className="block text-sm font-medium text-ink-900">
            Book title, author, edition or ISBN
          </label>
          <input id="enq-text" name="requestedText" defaultValue={defaultText} required className={input} />
        </div>
      ) : null}
      <div className={compact ? "grid grid-cols-2 gap-3" : "grid gap-3 md:grid-cols-2"}>
        <div>
          <label htmlFor="enq-qty" className="block text-sm font-medium text-ink-900">
            Copies needed
          </label>
          <input id="enq-qty" name="qty" type="number" min={1} defaultValue={1} className={input} />
        </div>
        <div>
          <label htmlFor="enq-by" className="block text-sm font-medium text-ink-900">
            Needed by <span className="font-normal text-ink-500">(optional)</span>
          </label>
          <input id="enq-by" name="neededBy" type="date" className={input} />
        </div>
        <div>
          <label htmlFor="enq-name" className="block text-sm font-medium text-ink-900">
            Your name
          </label>
          <input id="enq-name" name="name" autoComplete="name" required className={input} />
        </div>
        <div>
          <label htmlFor="enq-phone" className="block text-sm font-medium text-ink-900">
            Phone (WhatsApp)
          </label>
          <input id="enq-phone" name="phone" type="tel" autoComplete="tel" required className={input} />
        </div>
      </div>
      <Button type="submit" variant="secondary" pending={pending}>
        Ask us to source it
      </Button>
    </form>
  );
}
