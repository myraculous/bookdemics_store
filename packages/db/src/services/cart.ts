/** Guest/customer cart (PUB-006). Prices shown are re-checked at checkout (PUB-008). */
import { and, eq, sql } from "drizzle-orm";
import type { Db, DbOrTx } from "../client";
import { cart, cartLine, edition } from "../schema";
import { emitServerEvent } from "../outbox";
import { editionsByIds, type EditionCard } from "./catalogue";
import { DomainError } from "./errors";

export const MAX_LINE_QTY = 500;

export async function openCartId(db: DbOrTx, anonymousId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: cart.id })
    .from(cart)
    .where(and(eq(cart.anonymousId, anonymousId), eq(cart.status, "open")));
  return row?.id ?? null;
}

async function ensureCart(db: DbOrTx, anonymousId: string, userId: string | null): Promise<string> {
  await db.insert(cart).values({ anonymousId, userId }).onConflictDoNothing();
  const id = await openCartId(db, anonymousId);
  if (!id) throw new Error("cart not created");
  return id;
}

export async function addToCart(
  db: Db,
  input: { anonymousId: string; userId: string | null; editionId: string; qty: number; channel?: "public" | "portal" },
) {
  if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > MAX_LINE_QTY) throw new DomainError("invalid_qty", "Choose a quantity between 1 and 500");
  return db.transaction(async (tx) => {
    const [ed] = await tx.select().from(edition).where(eq(edition.id, input.editionId));
    if (!ed || ed.status === "withdrawn") throw new DomainError("not_found", "This book isn't available");
    const cartId = await ensureCart(tx, input.anonymousId, input.userId);
    await tx
      .insert(cartLine)
      .values({ cartId, editionId: ed.id, qty: input.qty, addedPriceKobo: ed.priceKobo })
      .onConflictDoUpdate({
        target: [cartLine.cartId, cartLine.editionId],
        set: { qty: sql`least(${cartLine.qty} + ${input.qty}, ${MAX_LINE_QTY})`, addedPriceKobo: ed.priceKobo },
      });
    await tx.update(cart).set({ updatedAt: new Date() }).where(eq(cart.id, cartId));
    const [card] = await editionsByIds(tx, [ed.id]);
    await emitServerEvent(tx, {
      name: "cart_item_added",
      eventId: crypto.randomUUID(),
      anonymousId: input.anonymousId,
      userId: input.userId,
      channel: input.channel ?? "public",
      props: { sku_id: ed.id, qty: input.qty, unit_price_kobo: ed.priceKobo, stock_status: card?.stock ?? "unavailable" },
    });
    return cartId;
  });
}

export async function setCartQty(db: Db, anonymousId: string, editionId: string, qty: number) {
  const cartId = await openCartId(db, anonymousId);
  if (!cartId) return;
  if (qty <= 0) {
    await db.delete(cartLine).where(and(eq(cartLine.cartId, cartId), eq(cartLine.editionId, editionId)));
  } else {
    if (!Number.isInteger(qty) || qty > MAX_LINE_QTY) throw new DomainError("invalid_qty", "Choose a quantity between 1 and 500");
    await db.update(cartLine).set({ qty }).where(and(eq(cartLine.cartId, cartId), eq(cartLine.editionId, editionId)));
  }
}

export interface CartView {
  cartId: string | null;
  lines: Array<{ card: EditionCard; qty: number; addedPriceKobo: bigint; priceChanged: boolean; shortBy: number }>;
  subtotalKobo: bigint;
  itemCount: number;
}

export async function cartView(db: DbOrTx, anonymousId: string | null): Promise<CartView> {
  const empty: CartView = { cartId: null, lines: [], subtotalKobo: 0n, itemCount: 0 };
  if (!anonymousId) return empty;
  const cartId = await openCartId(db, anonymousId);
  if (!cartId) return empty;
  const rows = await db.select().from(cartLine).where(eq(cartLine.cartId, cartId)).orderBy(cartLine.addedAt);
  const cards = new Map((await editionsByIds(db, rows.map((r) => r.editionId))).map((c) => [c.editionId, c]));
  const lines = rows.flatMap((r) => {
    const card = cards.get(r.editionId);
    if (!card) return [];
    return [{ card, qty: r.qty, addedPriceKobo: r.addedPriceKobo, priceChanged: r.addedPriceKobo !== card.priceKobo, shortBy: Math.max(0, r.qty - card.available) }];
  });
  return {
    cartId,
    lines,
    subtotalKobo: lines.reduce((s, l) => s + l.card.priceKobo * BigInt(l.qty), 0n),
    itemCount: lines.reduce((s, l) => s + l.qty, 0),
  };
}

export async function markCartOrdered(tx: DbOrTx, cartId: string) {
  await tx.update(cart).set({ status: "ordered", updatedAt: new Date() }).where(eq(cart.id, cartId));
}
