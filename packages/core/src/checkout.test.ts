import { describe, expect, it } from "vitest";
import { computeTotals, diffCart, normaliseNgPhone, podEligibility, stockStatus } from "./checkout";

const base = {
  methodEnabled: true,
  zonePodEligible: true,
  totalKobo: 12_000_000n,
  capKobo: 15_000_000n,
  allLinesInStock: true,
  contactVerified: true,
  recentFailedPod: false,
};

describe("checkout rules", () => {
  it("computes totals in kobo (AC-01: ₦6,500 + ₦2,000 delivery = ₦8,500)", () => {
    expect(computeTotals([{ editionId: "a", qty: 1, unitPriceKobo: 650_000n }], 200_000n).totalKobo).toBe(850_000n);
    expect(() => computeTotals([{ editionId: "a", qty: 1, unitPriceKobo: 100n }], 0n, 200n)).toThrow();
  });

  it("applies BR-POD in order (SC-PUB-05)", () => {
    expect(podEligibility(base)).toEqual({ eligible: true });
    expect(podEligibility({ ...base, totalKobo: 18_000_000n })).toEqual({ eligible: false, reason: "over_cap" });
    expect(podEligibility({ ...base, zonePodEligible: false })).toEqual({ eligible: false, reason: "zone_not_eligible" });
    expect(podEligibility({ ...base, allLinesInStock: false })).toEqual({ eligible: false, reason: "needs_sourcing" });
    expect(podEligibility({ ...base, contactVerified: false })).toEqual({ eligible: false, reason: "contact_not_verified" });
    expect(podEligibility({ ...base, contactVerified: false, verifiedSchoolMemberWithPod: true })).toEqual({ eligible: true });
    expect(podEligibility({ ...base, recentFailedPod: true })).toEqual({ eligible: false, reason: "recent_failed_pod" });
    expect(podEligibility({ ...base, totalKobo: 15_000_000n })).toEqual({ eligible: true }); // cap is inclusive
  });

  it("detects price and stock changes since the shopper looked (SC-PUB-06)", () => {
    const current = new Map([
      ["a", { unitPriceKobo: 700_000n, available: 10, active: true }],
      ["b", { unitPriceKobo: 100_000n, available: 0, active: true }],
      ["c", { unitPriceKobo: 100_000n, available: 1, active: true }],
    ]);
    const changes = diffCart(
      [
        { editionId: "a", qty: 1, unitPriceKobo: 650_000n },
        { editionId: "b", qty: 1, unitPriceKobo: 100_000n },
        { editionId: "c", qty: 3, unitPriceKobo: 100_000n },
      ],
      current,
    );
    expect(changes.map((c) => `${c.editionId}:${c.kind}`)).toEqual(["a:price_changed", "b:unavailable", "c:qty_reduced"]);
  });

  it("normalises Nigerian phone numbers", () => {
    expect(normaliseNgPhone("0803 000 0101")).toBe("+2348030000101");
    expect(normaliseNgPhone("+234 800 000 0101")).toBe("+2348000000101");
    expect(normaliseNgPhone("12345")).toBeNull();
  });

  it("maps availability to stock badges", () => {
    expect(stockStatus(12, true)).toBe("in_stock");
    expect(stockStatus(1, true)).toBe("low_stock");
    expect(stockStatus(0, true)).toBe("to_source");
    expect(stockStatus(0, false)).toBe("unavailable");
  });
});
