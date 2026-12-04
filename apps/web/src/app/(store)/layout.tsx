import { cartView, getDb } from "@bookdemics/db";
import Link from "next/link";
import type { ReactNode } from "react";
import { readAnonId } from "@/lib/visitor";

export default async function StoreLayout({ children }: { children: ReactNode }) {
  const cart = await cartView(getDb(), await readAnonId());
  return (
    <>
      <header className="border-b border-line bg-ivory-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link href="/" className="font-serif text-2xl text-ink-900">
            Bookdemics
          </Link>
          <form action="/search" role="search" className="order-last flex w-full min-w-0 gap-2 md:order-none md:w-auto md:flex-1">
            <label htmlFor="site-q" className="sr-only">
              Search by title, author, ISBN, class or subject
            </label>
            <input
              id="site-q"
              name="q"
              type="search"
              placeholder="Title, author, ISBN, class or subject"
              className="min-h-11 min-w-0 flex-1 rounded-md border border-line bg-white px-3 text-ink-900 placeholder:text-ink-500"
            />
            <button className="min-h-11 rounded-md bg-ink-900 px-4 text-white">Search</button>
          </form>
          <nav aria-label="Main" className="ml-auto flex items-center gap-4 text-sm md:ml-0">
            <Link href="/books" className="hover:text-emerald-700">
              Browse
            </Link>
            <Link href="/schools" className="hover:text-emerald-700">
              For schools
            </Link>
            <Link href="/track" className="hover:text-emerald-700">
              Track order
            </Link>
            <Link href="/cart" className="inline-flex min-h-11 items-center gap-1 rounded-md border border-line bg-white px-3 font-medium text-ink-900 hover:border-emerald-700">
              Cart <span className="tabular rounded-full bg-emerald-700 px-2 text-xs text-white" aria-label={`${cart.itemCount} items`}>{cart.itemCount}</span>
            </Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className="mt-16 border-t border-line bg-ivory-100">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 text-sm md:grid-cols-3">
          <div>
            <p className="font-serif text-lg text-ink-900">Bookdemics</p>
            <p className="mt-2 text-ink-500">Books for schools, parents and readers. Based in Abuja.</p>
          </div>
          <div>
            <p className="font-semibold text-ink-900">Delivery</p>
            <p className="mt-2 text-ink-500">Abuja, Lagos and Port Harcourt, or pick up at our Abuja store. Other states on request.</p>
          </div>
          <div>
            <p className="font-semibold text-ink-900">Payment</p>
            <p className="mt-2 text-ink-500">Card, bank transfer or USSD via Paystack, bank transfer, and pay on delivery for eligible orders.</p>
          </div>
        </div>
      </footer>
    </>
  );
}
