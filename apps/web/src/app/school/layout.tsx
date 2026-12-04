/** School Portal shell (S-SCH). Pages resolve their own access; this only draws the frame. */
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: { default: "School Portal", template: "%s · Bookdemics for Schools" }, robots: { index: false } };

export default function SchoolLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-ivory-50">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/school" className="font-serif text-xl text-ink-900">
            Bookdemics <span className="text-sm font-sans text-ink-500">for Schools</span>
          </Link>
          <nav aria-label="School" className="flex gap-4 text-sm">
            <Link href="/school" className="text-ink-700 hover:text-emerald-700">Home</Link>
            <Link href="/school/requests" className="text-ink-700 hover:text-emerald-700">Requests</Link>
            <Link href="/school/requests/new" className="text-ink-700 hover:text-emerald-700">New request</Link>
            <Link href="/" className="text-ink-700 hover:text-emerald-700">Store</Link>
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto min-w-0 max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
