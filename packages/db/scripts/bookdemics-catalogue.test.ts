import { describe, expect, it } from "vitest";
import { classesFor, cleanName, describeProduct, loadSnapshot, subjectsFor, type WooProduct } from "./bookdemics-catalogue";

const product = (over: Partial<WooProduct>): WooProduct => ({
  id: 1,
  name: "x",
  prices: { price: "250000", regular_price: "300000", currency_minor_unit: 2 },
  categories: [],
  images: [],
  is_in_stock: true,
  ...over,
});

describe("Bookdemics shop catalogue clean-up (D-020)", () => {
  it("pulls authors out of names and decodes entities", () => {
    expect(cleanName("The 5 Love Languages: The Secret to Love that Lasts &#8211; Gary Chapman")).toEqual({ name: "The 5 Love Languages: The Secret to Love that Lasts", authors: ["Gary Chapman"] });
    expect(cleanName("Zero To One: Notes On Startups By Peter Thiel , Blake Masters").authors).toEqual(["Peter Thiel", "Blake Masters"]);
    expect(cleanName("The 80/20 Principle: The Secret To Success By Achieving More With Less").authors).toEqual(["Richard Koch"]);
    expect(cleanName("Collins Phonics and Spelling – Ages 6-7")).toEqual({ name: "Collins Phonics and Spelling – Ages 6-7", authors: [] });
  });

  it("puts ALL-CAPS names in title case", () => {
    expect(cleanName("BOND 11+ ASSESSMENT PAPERS MATHS 5-6 YRS").name).toBe("Bond 11+ Assessment Papers Maths 5-6 years");
  });

  it("maps ages and book numbers to Nigerian classes", () => {
    expect(classesFor("Collins English Skills (Book 3)")).toEqual(["Primary 3"]);
    expect(classesFor("Bond 11+ Assessment Papers English 7-8")).toEqual(["Primary 2"]);
    expect(classesFor("Get Set Mathematics Counting: Reception, Ages 4-5")).toEqual(["Nursery 2"]);
    expect(classesFor("Collins Primary Geography 1 & 2")).toEqual(["Primary 1", "Primary 2"]);
    expect(classesFor("Good to Great")).toEqual([]);
  });

  it("finds subjects, including reasoning bundles", () => {
    expect(subjectsFor("Bond 11+ bundle: English, Maths, Non-verbal Reasoning, Verbal Reasoning").sort()).toEqual(["English Language", "Mathematics", "Non-verbal Reasoning", "Verbal Reasoning"]);
    expect(subjectsFor("Oxford Bond 11+ Non-Verbal Reasoning Assessment Papers 7-8 Years")).toEqual(["Non-verbal Reasoning"]);
  });

  it("hides products without a sensible price", () => {
    expect(describeProduct(product({ prices: { price: "0", regular_price: "0", currency_minor_unit: 2 } })).issues).toEqual(["no_price"]);
    expect(describeProduct(product({ prices: { price: "2300", regular_price: "2300", currency_minor_unit: 2 } })).issues).toEqual(["price_too_low"]);
    expect(describeProduct(product({})).priceKobo).toBe(250_000n);
  });

  it("gives every product in the snapshot a unique slug", () => {
    const entries = loadSnapshot().products.map(describeProduct);
    expect(entries.length).toBeGreaterThanOrEqual(90);
    expect(new Set(entries.map((e) => e.slug)).size).toBe(entries.length);
    expect(entries.filter((e) => e.publisher === "Collins").length).toBeGreaterThan(20);
  });
});
