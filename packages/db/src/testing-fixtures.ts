/** Minimal fixtures for integration tests (synthetic data only). */
import type { Db } from "./client";
import { deliveryZone, edition, location, publisher, title } from "./schema";
import * as inventory from "./services/inventory";

export async function baseFixtures(db: Db) {
  await db.insert(location).values({ slug: inventory.DEFAULT_LOCATION_SLUG, name: "Abuja main store" }).onConflictDoNothing();
  const [pub] = await db.insert(publisher).values({ name: "Savannah Press", slug: "savannah-press" }).returning();
  const [zone] = await db
    .insert(deliveryZone)
    .values({ slug: "abuja-central", name: "Abuja Central", city: "Abuja", feeKobo: 200_000n, eta: "1–2 days", podEligible: true })
    .returning();
  return { publisherId: pub!.id, zoneId: zone!.id };
}

export async function makeEdition(db: Db, opts: { publisherId: string; name: string; priceKobo: bigint; onHand: number; isbn13?: string }) {
  const slug = opts.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Math.random().toString(36).slice(2, 7);
  const [t] = await db.insert(title).values({ slug, name: opts.name, category: "textbook", authors: ["A. Writer"] }).returning();
  const [e] = await db
    .insert(edition)
    .values({ titleId: t!.id, sku: `T-${slug}`, slug, editionLabel: "1st ed.", publisherId: opts.publisherId, priceKobo: opts.priceKobo, isbn13: opts.isbn13 })
    .returning();
  if (opts.onHand > 0) {
    await db.transaction((tx) =>
      inventory.adjustOnHand(tx, { editionId: e!.id, delta: opts.onHand, type: "receipt", reasonCode: "test_seed", actorId: null }),
    );
  }
  return e!;
}
