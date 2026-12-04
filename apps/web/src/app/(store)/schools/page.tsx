/** S-PUB-13 bulk-order landing (PUB-012): register, sign in, or send the list on WhatsApp. */
import type { Metadata } from "next";
import Link from "next/link";
import { Track } from "@/components/track";

export const metadata: Metadata = {
  title: "Books for schools",
  description: "Send your booklist and get a quote with line-by-line availability, delivery and credit terms for approved schools.",
};

export default function SchoolsPage() {
  return (
    <main id="main">
      <Track event="landing_viewed" props={{ page_type: "bulk", slug: "/schools" }} />
      <section className="hero-gradient">
        <div className="mx-auto max-w-3xl px-4 py-16 text-center">
          <h1 className="text-4xl">Your whole booklist, sorted.</h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-ink-500">
            Send us your list in any format. We confirm editions, source what&apos;s missing in 3–5 days, and send a clear quote you can approve.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/school/register" className="inline-flex min-h-12 items-center rounded-md bg-emerald-700 px-6 font-medium text-white hover:bg-emerald-600">Register your school</Link>
            <Link href="/sign-in/phone?next=/school" className="inline-flex min-h-12 items-center rounded-md border border-line bg-white px-6 font-medium">Sign in</Link>
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-5xl gap-6 px-4 py-12 md:grid-cols-3">
        {[
          ["1. Send your list", "Excel, Word, a photo, or a WhatsApp message with voice notes. We'll enter it for you."],
          ["2. Review and approve", "See every title, edition and quantity, what's in stock and what we're sourcing. Approve the quote online."],
          ["3. Delivered, invoiced", "Delivery across Abuja, Lagos and Port Harcourt. Invoices and balances in one place. Credit for approved schools."],
        ].map(([h, b]) => (
          <div key={h} className="rounded-lg border border-line bg-white p-5">
            <h2 className="text-xl">{h}</h2>
            <p className="mt-2 text-ink-500">{b}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto max-w-3xl px-4 text-center">
        <p className="text-ink-700">Prefer WhatsApp? Send your list, photos or voice notes to our team and we&apos;ll enter it for you, then send you a link to check it.</p>
      </section>
    </main>
  );
}
