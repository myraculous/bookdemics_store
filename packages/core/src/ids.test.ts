import { describe, expect, it } from "vitest";
import { looksLikeIsbn, normaliseIsbn, orderRef, quoteVersionRef, requestRef } from "./ids";

describe("ids and ISBNs", () => {
  it("normalises ISBN-10 and ISBN-13", () => {
    expect(normaliseIsbn("978-0-306-40615-7")).toBe("9780306406157");
    expect(normaliseIsbn("0-306-40615-2")).toBe("9780306406157");
    expect(normaliseIsbn("978-0-306-40615-8")).toBeNull();
    expect(looksLikeIsbn("9780306406157")).toBe(true);
    expect(looksLikeIsbn("new gen maths")).toBe(false);
  });
  it("formats references", () => {
    expect(requestRef(42)).toBe("R-0042");
    expect(quoteVersionRef(1042, 2)).toBe("Q-1042-v2");
    expect(orderRef(7, new Date("2026-01-11T23:30:00Z"))).toBe("BD-260112-0007");
  });
});
