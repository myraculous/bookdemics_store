"use client";
import { formatNaira } from "@bookdemics/core";
import { Button, InlineAlert } from "@bookdemics/ui";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import {
  quoteCheckoutAction,
  sendPodCodeAction,
  submitOrderAction,
  verifyPodCodeAction,
  type CheckoutQuote,
  type SubmitState,
} from "../actions";

type Line = { editionId: string; title: string; edition: string; isbn13: string | null; qty: number; unitPriceKobo: string };
type Zone = { id: string; name: string; city: string; kind: string; feeKobo: string; eta: string };

const field = "mt-1 min-h-11 w-full rounded-md border border-line bg-white px-3 aria-[invalid=true]:border-rose-700";
const naira = (k: string) => formatNaira(BigInt(k));

export function CheckoutForm({ lines, zones }: { lines: Line[]; zones: Zone[] }) {
  const router = useRouter();
  const [idempotencyKey, setKey] = useState(() => crypto.randomUUID());
  const [zoneId, setZoneId] = useState<string>("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [method, setMethod] = useState<string>("");
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [, startQuote] = useTransition();
  const [code, setCode] = useState("");
  const [podMsg, setPodMsg] = useState<{ tone: "info" | "error" | "success"; text: string } | null>(null);
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitOrderAction, null);

  const zone = zones.find((z) => z.id === zoneId);
  const subtotal = useMemo(() => lines.reduce((s, l) => s + BigInt(l.unitPriceKobo) * BigInt(l.qty), 0n), [lines]);

  function refreshQuote(nextZone = zoneId, nextPhone = phone, nextEmail = email) {
    startQuote(async () => {
      const q = await quoteCheckoutAction({ zoneId: nextZone || null, phone: nextPhone, email: nextEmail });
      if (!q.ok) setQuoteError(q.error);
      else {
        setQuote(q);
        setQuoteError(null);
        if (method && !q.methods.find((m) => m.id === method)?.available) setMethod("");
      }
    });
  }

  useEffect(() => {
    refreshQuote();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A changed/out-of-stock answer means a new attempt: use a fresh idempotency key.
  // (Adjusting state during render when the action result changes, per React docs.)
  const [seenState, setSeenState] = useState(state);
  if (state !== seenState) {
    setSeenState(state);
    if (state && state.status !== "error") setKey(crypto.randomUUID());
  }

  const total = quote?.totals.total ?? subtotal.toString();
  const pod = quote?.methods.find((m) => m.id === "pod");
  const fieldError = state?.status === "error" ? state.field : undefined;

  return (
    <form action={action} className="mt-6 grid gap-8 md:grid-cols-[1fr_340px]" noValidate>
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="expectedTotal" value={total} />
      <input type="hidden" name="lines" value={JSON.stringify(lines.map((l) => ({ editionId: l.editionId, qty: l.qty, unitPriceKobo: l.unitPriceKobo })))} />

      <div className="space-y-8">
        {state?.status === "error" ? (
          <InlineAlert tone="error" title="We couldn't place your order">
            {state.error}
          </InlineAlert>
        ) : null}
        {state?.status === "changed" ? (
          <InlineAlert tone="warning" title="Something changed since you opened checkout">
            <ul className="list-disc pl-5">
              {state.changes.map((c) => (
                <li key={c.editionId + c.kind}>
                  {c.title}:{" "}
                  {c.kind === "price_changed"
                    ? `price is now ${formatNaira(c.after.unitPriceKobo!)} (was ${formatNaira(c.before.unitPriceKobo!)})`
                    : c.kind === "qty_reduced"
                      ? `only ${c.after.qty} left`
                      : "no longer in stock"}
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => router.push("/cart")} className="mt-2 font-medium underline">
              Review your cart
            </button>
          </InlineAlert>
        ) : null}
        {state?.status === "out_of_stock" ? (
          <InlineAlert tone="error" title="Sorry, the last copy was just taken">
            <ul className="list-disc pl-5">
              {state.items.map((i) => (
                <li key={i.title}>
                  {i.title}: {i.available === 0 ? "none left" : `${i.available} left`}
                </li>
              ))}
            </ul>
            <a href="/cart" className="mt-2 inline-block font-medium underline">
              Update your cart, or ask us to source it
            </a>
          </InlineAlert>
        ) : null}

        <fieldset className="space-y-3">
          <legend className="font-serif text-xl text-ink-900">1. Contact</legend>
          <div>
            <label htmlFor="name" className="block font-medium text-ink-900">Full name</label>
            <input id="name" name="name" autoComplete="name" required aria-invalid={fieldError === "name"} className={field} />
          </div>
          <div>
            <label htmlFor="phone" className="block font-medium text-ink-900">Phone number</label>
            <input
              id="phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              required
              placeholder="0803 000 0000"
              aria-invalid={fieldError === "phone"}
              className={field}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={() => refreshQuote(zoneId, phone)}
            />
            <p className="mt-1 text-sm text-ink-500">We&apos;ll send order updates here. WhatsApp is fine.</p>
          </div>
          <div>
            <label htmlFor="email" className="block font-medium text-ink-900">
              Email <span className="font-normal text-ink-500">(optional; needed for pay on delivery)</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              aria-invalid={fieldError === "email"}
              className={field}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => refreshQuote(zoneId, phone, email)}
            />
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="font-serif text-xl text-ink-900">2. Delivery</legend>
          <div className="space-y-2">
            {zones.map((z) => (
              <label key={z.id} className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 ${zoneId === z.id ? "border-emerald-700 bg-emerald-50" : "border-line bg-white"}`}>
                <input
                  type="radio"
                  name="zoneId"
                  value={z.id}
                  checked={zoneId === z.id}
                  onChange={() => {
                    setZoneId(z.id);
                    refreshQuote(z.id, phone);
                  }}
                  className="mt-1 size-4 accent-emerald-700"
                />
                <span className="flex-1">
                  <span className="block font-medium text-ink-900">{z.name}</span>
                  <span className="block text-sm text-ink-500">{z.eta}</span>
                </span>
                <span className="tabular text-sm font-medium">{z.kind === "quote" ? "Quoted" : BigInt(z.feeKobo) === 0n ? "Free" : naira(z.feeKobo)}</span>
              </label>
            ))}
          </div>
          {zone?.kind === "quote" ? (
            <InlineAlert tone="info" title="We'll quote delivery to your state">
              Message us on WhatsApp with your order and address, or choose pick-up.
            </InlineAlert>
          ) : null}
          {zone?.kind === "delivery" ? (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="md:col-span-2">
                <label htmlFor="line1" className="block font-medium text-ink-900">Street address</label>
                <input id="line1" name="line1" autoComplete="street-address" required className={field} />
              </div>
              <div>
                <label htmlFor="area" className="block font-medium text-ink-900">Area / district</label>
                <input id="area" name="area" className={field} />
              </div>
              <div>
                <label htmlFor="city" className="block font-medium text-ink-900">City</label>
                <input id="city" name="city" defaultValue={zone.city} className={field} />
              </div>
              <div className="md:col-span-2">
                <label htmlFor="landmark" className="block font-medium text-ink-900">
                  Landmark <span className="font-normal text-ink-500">(helps the rider)</span>
                </label>
                <input id="landmark" name="landmark" className={field} />
              </div>
            </div>
          ) : null}
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="font-serif text-xl text-ink-900">3. Payment</legend>
          {quoteError ? <InlineAlert tone="error" title="Couldn't load payment options">{quoteError}</InlineAlert> : null}
          {(quote?.methods ?? []).map((m) => (
            <label
              key={m.id}
              className={`flex items-start gap-3 rounded-md border p-3 ${m.available ? "cursor-pointer bg-white" : "bg-ivory-100 text-ink-500"} ${method === m.id ? "border-emerald-700 bg-emerald-50" : "border-line"}`}
            >
              <input
                type="radio"
                name="paymentMethod"
                value={m.id}
                disabled={!m.available}
                checked={method === m.id}
                onChange={() => setMethod(m.id)}
                className="mt-1 size-4 accent-emerald-700"
              />
              <span>
                <span className="block font-medium text-ink-900">{m.label}</span>
                {m.note ? <span className="block text-sm">{m.note}</span> : null}
              </span>
            </label>
          ))}
          {pod && !pod.available && pod.reason === "contact_not_verified" ? (
            <div className="rounded-md border border-line bg-white p-3">
              <p className="text-sm text-ink-900">To pay on delivery, confirm your email address with a 6-digit code. Enter your email above, then send the code.</p>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    const r = await sendPodCodeAction(email);
                    setPodMsg(r.ok ? { tone: "info", text: r.message! } : { tone: "error", text: r.error! });
                  }}
                >
                  Send code
                </Button>
                <div>
                  <label htmlFor="pod-code" className="block text-sm font-medium">Code</label>
                  <input id="pod-code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className="tabular min-h-11 w-28 rounded-md border border-line px-3" />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    const r = await verifyPodCodeAction(email, code);
                    setPodMsg(r.ok ? { tone: "success", text: "Email confirmed." } : { tone: "error", text: r.error! });
                    if (r.ok) refreshQuote(zoneId, phone);
                  }}
                >
                  Confirm
                </Button>
              </div>
              {podMsg ? (
                <p role={podMsg.tone === "error" ? "alert" : "status"} className={`mt-2 text-sm ${podMsg.tone === "error" ? "text-rose-700" : "text-emerald-700"}`}>
                  {podMsg.text}
                </p>
              ) : null}
            </div>
          ) : null}
        </fieldset>
      </div>

      <aside className="h-fit rounded-lg border border-line bg-white p-4 md:sticky md:top-4" aria-labelledby="summary">
        <h2 id="summary" className="font-serif text-xl">
          4. Review
        </h2>
        <ul className="mt-3 divide-y divide-line text-sm">
          {lines.map((l) => (
            <li key={l.editionId} className="py-2">
              <p className="font-medium text-ink-900">
                {l.title} <span className="tabular text-ink-500">× {l.qty}</span>
              </p>
              <p className="text-ink-500">{l.edition}</p>
              <p className="tabular text-right">{formatNaira(BigInt(l.unitPriceKobo) * BigInt(l.qty))}</p>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd className="tabular">{formatNaira(subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Delivery</dt>
            <dd className="tabular">{zoneId ? naira(quote?.totals.delivery ?? "0") : "Choose an option"}</dd>
          </div>
          <div className="flex justify-between">
            <dt>VAT (books 0%)</dt>
            <dd className="tabular">₦0</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-2 text-base font-semibold text-ink-900">
            <dt>Total</dt>
            <dd className="tabular" aria-live="polite">{naira(total)}</dd>
          </div>
        </dl>
        <Button type="submit" pending={pending} disabled={!zoneId || !method || zone?.kind === "quote"} className="mt-4 w-full">
          Place order
        </Button>
        <p className="mt-2 text-xs text-ink-500">We check stock and prices again when you place your order.</p>
      </aside>
    </form>
  );
}
