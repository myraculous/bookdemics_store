/**
 * Who may view an order page (PUB-009): the browser that placed it, or anyone holding
 * a signed tracking link (issued after matching order number + phone). Unknown → 404.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "./env";

export function trackingToken(orderRef: string): string {
  return createHmac("sha256", env().BETTER_AUTH_SECRET).update(`track:${orderRef}`).digest("base64url").slice(0, 32);
}

export function validTrackingToken(orderRef: string, token: string | undefined): boolean {
  if (!token) return false;
  const a = Buffer.from(trackingToken(orderRef));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
