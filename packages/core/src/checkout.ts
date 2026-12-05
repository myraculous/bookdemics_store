/**
 * Pure checkout rules (PUB-008, PUB-010, BR-POD). The database layer supplies facts;
 * these functions decide. Kept pure so they are unit-tested exhaustively.
 */
import type { Kobo } from "./money";

export interface PricedLine {
  editionId: string;
  qty: number;
  unitPriceKobo: Kobo;
}

export interface Totals {
  subtotalKobo: Kobo;
  discountKobo: Kobo;
  taxKobo: Kobo;
  deliveryFeeKobo: Kobo;
  totalKobo: Kobo;
}

/** Books are 0% VAT (D-012). Tax hook kept for future non-book categories. */
export function computeTotals(lines: PricedLine[], deliveryFeeKobo: Kobo, discountKobo: Kobo = 0n, taxKobo: Kobo = 0n): Totals {
  const subtotalKobo = lines.reduce((s, l) => s + l.unitPriceKobo * BigInt(l.qty), 0n);
  if (discountKobo < 0n || discountKobo > subtotalKobo) throw new RangeError("discount must be between 0 and the subtotal");
  return {
    subtotalKobo,
    discountKobo,
    taxKobo,
    deliveryFeeKobo,
    totalKobo: subtotalKobo - discountKobo + taxKobo + deliveryFeeKobo,
  };
}

export type PodIneligibleReason =
  | "method_disabled"
  | "zone_not_eligible"
  | "over_cap"
  | "needs_sourcing"
  | "contact_not_verified"
  | "recent_failed_pod";

export interface PodFacts {
  methodEnabled: boolean;
  zonePodEligible: boolean;
  totalKobo: Kobo;
  capKobo: Kobo;
  allLinesInStock: boolean;
  /** The buyer confirmed a one-time code sent to their email (D-019; was phone/SMS). */
  contactVerified: boolean;
  /** Verified school member with POD eligibility can skip phone OTP (BR-POD). */
  verifiedSchoolMemberWithPod?: boolean;
  recentFailedPod: boolean;
}

/** BR-POD. Returns the first reason POD is unavailable, in the order shoppers can act on. */
export function podEligibility(f: PodFacts): { eligible: true } | { eligible: false; reason: PodIneligibleReason } {
  if (!f.methodEnabled) return { eligible: false, reason: "method_disabled" };
  if (!f.zonePodEligible) return { eligible: false, reason: "zone_not_eligible" };
  if (f.totalKobo > f.capKobo) return { eligible: false, reason: "over_cap" };
  if (!f.allLinesInStock) return { eligible: false, reason: "needs_sourcing" };
  if (f.recentFailedPod) return { eligible: false, reason: "recent_failed_pod" };
  if (!f.contactVerified && !f.verifiedSchoolMemberWithPod) return { eligible: false, reason: "contact_not_verified" };
  return { eligible: true };
}

export const POD_REASON_TEXT: Record<PodIneligibleReason, (capNaira: string) => string> = {
  method_disabled: () => "Pay on delivery isn't available right now.",
  zone_not_eligible: () => "Pay on delivery is available in Abuja, Lagos and Port Harcourt delivery zones.",
  over_cap: (cap) => `Pay on delivery isn't available for orders above ${cap}.`,
  needs_sourcing: () => "Pay on delivery is only for books we have in stock.",
  contact_not_verified: () => "Confirm your email address to pay on delivery.",
  recent_failed_pod: () => "Pay on delivery isn't available for this phone number. Please pay online or by transfer.",
};

export interface PriceChange {
  editionId: string;
  kind: "price_changed" | "unavailable" | "qty_reduced";
  before: { unitPriceKobo?: Kobo; qty?: number };
  after: { unitPriceKobo?: Kobo; qty?: number };
}

/** Compare what the shopper saw with current server facts (PUB-008). */
export function diffCart(
  seen: Array<{ editionId: string; qty: number; unitPriceKobo: Kobo }>,
  current: Map<string, { unitPriceKobo: Kobo; available: number; active: boolean }>,
): PriceChange[] {
  const changes: PriceChange[] = [];
  for (const s of seen) {
    const c = current.get(s.editionId);
    if (!c || !c.active || c.available <= 0) {
      changes.push({ editionId: s.editionId, kind: "unavailable", before: { qty: s.qty }, after: { qty: 0 } });
      continue;
    }
    if (c.unitPriceKobo !== s.unitPriceKobo) {
      changes.push({ editionId: s.editionId, kind: "price_changed", before: { unitPriceKobo: s.unitPriceKobo }, after: { unitPriceKobo: c.unitPriceKobo } });
    }
    if (c.available < s.qty) {
      changes.push({ editionId: s.editionId, kind: "qty_reduced", before: { qty: s.qty }, after: { qty: c.available } });
    }
  }
  return changes;
}

/** Nigerian phone normalisation to E.164 (+234…). Returns null when invalid. */
export function normaliseNgPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "");
  let national: string;
  if (digits.startsWith("+234")) national = digits.slice(4);
  else if (digits.startsWith("234")) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;
  if (!/^[789]\d{9}$/.test(national)) return null;
  return `+234${national}`;
}

export type StockBadgeStatus = "in_stock" | "low_stock" | "to_source" | "unavailable";
export const LOW_STOCK_THRESHOLD = 5;

export function stockStatus(available: number, sourceable: boolean): StockBadgeStatus {
  if (available > LOW_STOCK_THRESHOLD) return "in_stock";
  if (available > 0) return "low_stock";
  return sourceable ? "to_source" : "unavailable";
}
