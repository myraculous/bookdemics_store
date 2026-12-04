import { describe, expect, it } from "vitest";
import { checkDeclaredUpload, MB, sniffMatches } from "./uploads";

describe("upload policy (SEC-004, SC-SEC-02)", () => {
  it("rejects oversize and disallowed types", () => {
    expect(checkDeclaredUpload("list.xlsx", 30 * MB)).toEqual({ ok: false, reason: "too_large" });
    expect(checkDeclaredUpload("setup.exe", 1000)).toEqual({ ok: false, reason: "type_not_allowed" });
    expect(checkDeclaredUpload("note.ogg", 24 * MB)).toMatchObject({ ok: true, kind: "audio" });
  });
  it("detects an executable renamed to .xlsx", () => {
    const mz = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    expect(sniffMatches("list.xlsx", mz)).toBe(false);
    expect(sniffMatches("list.xlsx", new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBe(true);
  });
  it("accepts plain text CSV and rejects binary CSV", () => {
    expect(sniffMatches("list.csv", new TextEncoder().encode("Title,Qty\nMaths,30\n"))).toBe(true);
    expect(sniffMatches("list.csv", new Uint8Array([0x00, 0x01, 0x02]))).toBe(false);
  });
});
