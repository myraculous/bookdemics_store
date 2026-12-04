/** Order tracking by order number + phone (PUB-009, SC-PUB-09). */
import { normaliseNgPhone } from "@bookdemics/core";
import { getDb, schema } from "@bookdemics/db";
import { InlineAlert } from "@bookdemics/ui";
import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { trackingToken } from "@/lib/order-access";

export const metadata: Metadata = { title: "Track your order" };

async function track(form: FormData) {
  "use server";
  const ref = String(form.get("ref") ?? "").trim().toUpperCase();
  const phone = normaliseNgPhone(String(form.get("phone") ?? ""));
  if (ref && phone) {
    const [o] = await getDb()
      .select({ ref: schema.order.ref })
      .from(schema.order)
      .where(and(eq(schema.order.ref, ref), eq(schema.order.contactPhone, phone)));
    if (o) redirect(`/orders/${o.ref}?t=${trackingToken(o.ref)}`);
  }
  redirect("/track?notfound=1");
}

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ notfound?: string }> }) {
  const { notfound } = await searchParams;
  return (
    <main id="main" className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-3xl">Track your order</h1>
      {notfound ? (
        <div className="mt-4">
          <InlineAlert tone="error" title="We couldn't find that order">
            Check the order number (for example BD-261204-0001) and the phone number you used.
          </InlineAlert>
        </div>
      ) : null}
      <form action={track} className="mt-6 space-y-4">
        <div>
          <label htmlFor="ref" className="block font-medium text-ink-900">Order number</label>
          <input id="ref" name="ref" required placeholder="BD-261204-0001" className="mt-1 min-h-11 w-full rounded-md border border-line bg-white px-3 uppercase" />
        </div>
        <div>
          <label htmlFor="phone" className="block font-medium text-ink-900">Phone number used for the order</label>
          <input id="phone" name="phone" type="tel" required className="mt-1 min-h-11 w-full rounded-md border border-line bg-white px-3" />
        </div>
        <button className="min-h-11 w-full rounded-md bg-emerald-700 font-medium text-white hover:bg-emerald-600">Track order</button>
      </form>
    </main>
  );
}
