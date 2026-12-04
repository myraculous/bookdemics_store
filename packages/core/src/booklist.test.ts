import { describe, expect, it } from "vitest";
import { detectMapping, extractQty, lineFromRow, normaliseClassName, parseBooklistText, repeatKey } from "./booklist";

describe("normaliseClassName", () => {
  it.each([
    ["pry 3", "Primary 3"],
    ["Primary three", "Primary 3"],
    ["P3", "Primary 3"],
    ["J.S.S 1", "JSS 1"],
    ["JSS1", "JSS 1"],
    ["SSS2", "SS 2"],
    ["Basic 4", "Primary 4"],
    ["Nursery 2", "Nursery 2"],
    ["Mathematics", null],
  ])("%s → %s", (input, out) => expect(normaliseClassName(input)).toBe(out));
});

describe("extractQty", () => {
  it.each([
    ["New Horizon Maths x 30", 30, null],
    ["New Horizon Maths x30", 30, null],
    ["New Horizon Maths - 40 copies", 40, null],
    ["New Horizon Maths (25)", 25, null],
    ["New Horizon Maths 45 copies", 45, null],
    ["New Horizon Maths qty: 12", 12, null],
    ["New Horizon Maths x ten", null, "ten"],
    ["New Horizon Maths x 0", null, "0"],
    ["New Horizon Maths", null, null],
  ])("%s", (text, qty, invalid) => {
    const r = extractQty(text);
    expect(r.qty).toBe(qty);
    expect(r.invalid).toBe(invalid);
    if (qty !== null || invalid !== null) expect(r.rest).toBe("New Horizon Maths");
  });
});

describe("parseBooklistText", () => {
  it("reads a WhatsApp export with headings, bullets, ISBNs and chatter (SC-SCH-04, AC-04)", () => {
    const text = [
      "[12/09/2025, 10:14] Mrs Bello: Good morning, please find our list below",
      "[12/09/2025, 10:14] Mrs Bello: *PRIMARY 3*",
      "[12/09/2025, 10:15] Mrs Bello: 1. Bright Path English for Primary 3 x 40",
      "[12/09/2025, 10:15] Mrs Bello: 2. New Horizon Mathematics 5th edition - 40 copies",
      "12/09/2025, 10:16 - Mrs Bello: JSS 1:",
      "12/09/2025, 10:16 - Mrs Bello: • Discover Basic Science ISBN 978-0-00-000012-5 (30)",
      "12/09/2025, 10:17 - Mrs Bello: Rain Over Jos Plateau by Ibrahim Sani x ten",
      "12/09/2025, 10:17 - Mrs Bello: <Media omitted>",
      "[12/09/2025, 10:18] Mrs Bello: image omitted",
      "Thank you",
    ].join("\n");
    const r = parseBooklistText(text);
    expect(r.ignored).toHaveLength(4);
    expect(r.lines).toHaveLength(4);
    expect(r.lines[0]).toMatchObject({ section: "Primary 3", title: "Bright Path English for Primary 3", qty: 40 });
    expect(r.lines[1]).toMatchObject({ section: "Primary 3", title: "New Horizon Mathematics", edition: "5th edition", qty: 40 });
    expect(r.lines[2]).toMatchObject({ section: "JSS 1", title: "Discover Basic Science", isbn: "9780000000125", qty: 30 });
    expect(r.lines[3]).toMatchObject({ section: "JSS 1", title: "Rain Over Jos Plateau", author: "Ibrahim Sani", qty: null, qtyInvalid: "ten" });
    expect(r.lines[0]!.raw).toContain("Mrs Bello"); // original kept verbatim
  });

  it("reads table-style rows from a document", () => {
    const r = parseBooklistText("S/N | Title | Author | Qty\n1 | Good Citizen Civic Education | Tunde Bakare | 35", "JSS 1");
    expect(r.lines).toEqual([expect.objectContaining({ title: "Good Citizen Civic Education", author: "Tunde Bakare", qty: 35, section: "JSS 1" })]);
  });

  it("flags repeats by class and normalised title", () => {
    expect(repeatKey("JSS 1", "New Horizon Mathematics", null)).toBe(repeatKey("JSS 1", "new horizon mathematics.", null));
    expect(repeatKey("JSS 1", "New Horizon Mathematics", null)).not.toBe(repeatKey("JSS 2", "New Horizon Mathematics", null));
  });
});

describe("spreadsheet mapping", () => {
  it("detects a header row below a title row", () => {
    const rows = [["Greenfield Academy JSS1 booklist"], ["S/N", "Title", "Author", "Qty", "Class"], ["1", "New Horizon Mathematics", "Musa Bello", "40", "JSS1"]];
    const d = detectMapping(rows);
    expect(d.headerRow).toBe(1);
    expect(d.mapping).toMatchObject({ title: 1, author: 2, qty: 3, class: 4 });
    expect(lineFromRow(rows[2]!, d.mapping, null)).toMatchObject({ title: "New Horizon Mathematics", qty: 40, section: "JSS 1" });
  });

  it("guesses columns when there is no header (SC-SCH-03)", () => {
    const rows = [["New Horizon Mathematics", "Musa Bello", "40"], ["Bright Path English", "Musa Bello", "35"]];
    const d = detectMapping(rows);
    expect(d.headerRow).toBeNull();
    expect(d.mapping).toMatchObject({ title: 0, author: 1, qty: 2 });
  });

  it("keeps an invalid quantity as text to fix", () => {
    expect(lineFromRow(["Book", "ten"], { title: 0, qty: 1 }, "JSS 1")).toMatchObject({ qty: null, qtyInvalid: "ten" });
  });
});
