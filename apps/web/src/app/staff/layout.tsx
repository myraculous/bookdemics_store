/** Staff Console shell (S-STF). Each page and action re-checks roles on the server. */
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { StaffNav } from "./staff-nav";

export const metadata: Metadata = { title: { default: "Staff Console", template: "%s · Staff Console" }, robots: { index: false } };

export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white md:grid md:grid-cols-[220px_1fr]">
      <nav aria-label="Staff" className="border-b border-line bg-ivory-50 p-4 md:border-b-0 md:border-r">
        <Link href="/staff" className="font-serif text-xl text-ink-900">
          Bookdemics
        </Link>
        <p className="text-sm text-ink-500">Staff Console</p>
        <StaffNav />
      </nav>
      <main id="main" className="min-w-0 p-4 md:p-8">
        {children}
      </main>
    </div>
  );
}
