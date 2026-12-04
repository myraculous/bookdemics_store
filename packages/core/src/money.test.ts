import { describe, expect, it } from "vitest";
import { applyBasisPoints, formatNaira, kobo, parseNaira, sum } from "./money";

describe("money (kobo)", () => {
  it("parses naira input into kobo", () => {
    expect(parseNaira("6,500")).toBe(650_000n);
    expect(parseNaira("₦1,240,000")).toBe(124_000_000n);
    expect(parseNaira("6500.5")).toBe(650_050n);
    expect(parseNaira("NGN 10")).toBe(1_000n);
    expect(() => parseNaira("6.555")).toThrow();
    expect(() => parseNaira("ten")).toThrow();
  });
  it("formats kobo as naira", () => {
    expect(formatNaira(850_000n)).toBe("₦8,500");
    expect(formatNaira(124_000_000n)).toBe("₦1,240,000");
    expect(formatNaira(650_050n)).toBe("₦6,500.50");
    expect(formatNaira(-150_000n)).toBe("-₦1,500");
  });
  it("rejects unsafe numbers", () => {
    expect(() => kobo(1.5)).toThrow();
    expect(kobo("123")).toBe(123n);
  });
  it("sums and applies basis points with half-up rounding", () => {
    expect(sum([1n, 2n, 3n])).toBe(6n);
    expect(applyBasisPoints(1_500_000n, 1000)).toBe(150_000n); // 10% of ₦15,000 = ₦1,500 (AC-07)
    expect(applyBasisPoints(5n, 1000)).toBe(1n); // 0.5 kobo rounds up
    expect(applyBasisPoints(4n, 1000)).toBe(0n);
  });
});
