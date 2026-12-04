import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./csv";

describe("csv", () => {
  it("parses quotes, commas and newlines", () => {
    expect(parseCsv('a,b\n"x, y","he said ""hi"""\r\n\n"multi\nline",2')).toEqual([
      ["a", "b"],
      ["x, y", 'he said "hi"'],
      ["multi\nline", "2"],
    ]);
  });
  it("round-trips and neutralises formulas", () => {
    expect(toCsv([["=SUM(A1)", "a,b"]])).toBe(`'=SUM(A1),"a,b"\r\n`);
    expect(parseCsv(toCsv([["x", "y\nz"]]))).toEqual([["x", "y\nz"]]);
  });
});
