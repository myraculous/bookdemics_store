/** S-PUB-13 bulk-order landing (PUB-012). The School Portal itself arrives in SL-2. */
import type { Metadata } from "next";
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
        <p className="text-ink-700">The online School Portal is opening soon. Until then, send your list to our team on WhatsApp and we&apos;ll set up your school.</p>
      </section>
    </main>
  );
}
