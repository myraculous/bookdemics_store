/** S-PUB-07 Checkout (PUB-007…010, DF-03). */
import { cartView, emitServerEvent, getDb, schema } from "@bookdemics/db";
import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { readAnonId } from "@/lib/visitor";
import { CheckoutForm } from "./checkout-form";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  const db = getDb();
  const anonymousId = await readAnonId();
  const cart = await cartView(db, anonymousId);
  if (cart.lines.length === 0) redirect("/cart");
  if (cart.lines.some((l) => l.shortBy > 0)) redirect("/cart");
  const zones = await db.select().from(schema.deliveryZone).where(eq(schema.deliveryZone.active, true)).orderBy(asc(schema.deliveryZone.sort));
  // EV-checkout_started, deduped per cart per hour.
  await emitServerEvent(db, {
    name: "checkout_started",
    eventId: `checkout_started:${cart.cartId}:${new Date().toISOString().slice(0, 13)}`,
    anonymousId,
    channel: "public",
    props: { cart_value_kobo: cart.subtotalKobo, item_count: cart.itemCount },
  });
  return (
    <main id="main" className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-3xl">Checkout</h1>
      <CheckoutForm
        lines={cart.lines.map((l) => ({
          editionId: l.card.editionId,
          title: l.card.titleName,
          edition: `${l.card.editionLabel} · ${l.card.publisherName ?? ""} ${l.card.publicationYear ?? ""}`.trim(),
          isbn13: l.card.isbn13,
          qty: l.qty,
          unitPriceKobo: l.card.priceKobo.toString(),
        }))}
        zones={zones.map((z) => ({ id: z.id, name: z.name, city: z.city, kind: z.kind, feeKobo: z.feeKobo.toString(), eta: z.eta }))}
      />
    </main>
  );
}
