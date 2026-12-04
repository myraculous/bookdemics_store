import { describe, expect, it } from "vitest";
import { addBusinessDays, dueDate, endOfLagosDay, formatBusinessDate, isOverdue, toLagosDate } from "./lagos";

describe("Lagos business dates", () => {
  it("converts instants to the Lagos calendar date", () => {
    expect(toLagosDate(new Date("2026-01-11T22:59:59Z"))).toBe("2026-01-11");
    expect(toLagosDate(new Date("2026-01-11T23:00:00Z"))).toBe("2026-01-12");
  });
  it("computes 21-day due date from invoice date (AC-07)", () => {
    expect(dueDate("2026-01-12", 21)).toBe("2026-02-02");
    expect(formatBusinessDate("2026-02-02")).toBe("Mon 2 Feb 2026");
  });
  it("handles month and leap-year boundaries", () => {
    expect(dueDate("2028-02-15", 14)).toBe("2028-02-29");
    expect(dueDate("2026-12-20", 30)).toBe("2027-01-19");
  });
  it("is overdue from 00:00 Lagos the day after the due date", () => {
    expect(endOfLagosDay("2026-02-02").toISOString()).toBe("2026-02-02T23:00:00.000Z");
    expect(isOverdue("2026-02-02", new Date("2026-02-02T22:59:59Z"))).toBe(false);
    expect(isOverdue("2026-02-02", new Date("2026-02-02T23:00:00Z"))).toBe(true);
  });
  it("adds business days skipping weekends (sourcing estimate)", () => {
    expect(addBusinessDays("2026-12-04", 5)).toBe("2026-12-11"); // Fri + 5 business days
  });
});
