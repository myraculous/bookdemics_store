/** S-PUB-06 Cart (PUB-006). */
import { cartView, getDb } from "@bookdemics/db";
import { formatNaira } from "@bookdemics/core";
import { EmptyState, InlineAlert } from "@bookdemics/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { Cover, EditionBadge, Price } from "@/components/book";
import { readAnonId } from "@/lib/visitor";
import { updateCartQtyAction } from "../actions";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CartPage() {
  const cart = await cartView(getDb(), await readAnonId());
  if (cart.lines.length === 0) {
    return (
      <main id="main" className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-3xl">Your cart</h1>
        <div className="mt-6">
          <EmptyState
            title="Your cart is empty"
            body="Search by title, author or the ISBN on your booklist to find the right edition."
            action={
              <Link href="/books" className="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-4 font-medium text-white">
                Browse books
              </Link>
            }
          />
        </div>
      </main>
    );
  }
  const blocking = cart.lines.some((l) => l.shortBy > 0);
  return (
    <main id="main" className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-3xl">Your cart</h1>
      {cart.lines.some((l) => l.priceChanged) ? (
        <div className="mt-4">
          <InlineAlert tone="warning" title="Some prices have changed since you added them">
            The prices below are current. You&apos;ll confirm them before you pay.
          </InlineAlert>
        </div>
      ) : null}
      <ul className="mt-6 divide-y divide-line rounded-lg border border-line bg-white">
        {cart.lines.map((l) => (
          <li key={l.card.editionId} className="flex gap-4 p-4">
            <Cover card={l.card} size="sm" />
            <div className="min-w-0 flex-1">
              <Link href={`/books/${l.card.slug}`} className="font-serif text-lg text-ink-900 hover:text-emerald-700">
                {l.card.titleName}
              </Link>
              <EditionBadge card={l.card} />
              {l.priceChanged ? (
                <p className="text-sm text-amber-700">
                  Was {formatNaira(l.addedPriceKobo)}, now {formatNaira(l.card.priceKobo)}
                </p>
              ) : null}
              {l.shortBy > 0 ? (
                <p className="text-sm font-medium text-rose-700" role="alert">
                  {l.card.available === 0 ? "No longer in stock. Remove it or ask us to source it." : `Only ${l.card.available} left. Reduce the quantity to continue.`}
                </p>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <form action={updateCartQtyAction} className="flex items-center gap-2">
                  <input type="hidden" name="editionId" value={l.card.editionId} />
                  <label htmlFor={`q-${l.card.editionId}`} className="text-sm text-ink-500">
                    Qty
                  </label>
                  <input id={`q-${l.card.editionId}`} name="qty" type="number" min={0} max={500} defaultValue={l.qty} className="tabular min-h-11 w-20 rounded-md border border-line px-2" />
                  <button className="min-h-11 rounded-md border border-line px-3 text-sm hover:border-emerald-700">Update</button>
                </form>
                <form action={updateCartQtyAction}>
                  <input type="hidden" name="editionId" value={l.card.editionId} />
                  <input type="hidden" name="qty" value="0" />
                  <button className="min-h-11 px-2 text-sm text-rose-700 hover:underline">Remove</button>
                </form>
              </div>
            </div>
            <div className="text-right">
              <Price kobo={l.card.priceKobo * BigInt(l.qty)} />
              <p className="tabular text-xs text-ink-500">{formatNaira(l.card.priceKobo)} each</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-col items-end gap-3">
        <p className="text-lg">
          Subtotal <Price kobo={cart.subtotalKobo} className="ml-2" />
        </p>
        <p className="text-sm text-ink-500">Delivery is calculated at checkout.</p>
        {blocking ? (
          <span className="inline-flex min-h-11 items-center rounded-md bg-ink-500 px-6 font-medium text-white" aria-disabled="true">
            Fix the items above to check out
          </span>
        ) : (
          <Link href="/checkout" className="inline-flex min-h-11 items-center rounded-md bg-emerald-700 px-6 font-medium text-white hover:bg-emerald-600">
            Checkout
          </Link>
        )}
        <Link href="/schools" className="text-sm text-emerald-700 hover:underline">
          Ordering for a whole class? Start a bulk order.
        </Link>
      </div>
    </main>
  );
}
