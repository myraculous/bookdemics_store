/**
 * Human-readable references (ADR-013). Sequence numbers come from Postgres sequences.
 */
import { toLagosDate } from "./lagos";

export const requestRef = (seq: number) => `R-${String(seq).padStart(4, "0")}`;
export const quoteVersionRef = (quoteSeq: number, version: number) =>
  `Q-${String(quoteSeq).padStart(4, "0")}-v${version}`;
export function orderRef(seqForDay: number, at: Date): string {
  const d = toLagosDate(at).replace(/-/g, "").slice(2); // YYMMDD
  return `BD-${d}-${String(seqForDay).padStart(4, "0")}`;
}

/** Normalise an ISBN-10 or ISBN-13 to ISBN-13 digits, or null if invalid. */
export function normaliseIsbn(input: string): string | null {
  const s = input.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{13}$/.test(s)) return isbn13CheckValid(s) ? s : null;
  if (/^\d{9}[\dX]$/.test(s)) {
    if (!isbn10CheckValid(s)) return null;
    const core = `978${s.slice(0, 9)}`;
    return core + isbn13CheckDigit(core);
  }
  return null;
}

function isbn10CheckValid(s: string): boolean {
  let total = 0;
  for (let i = 0; i < 10; i++) {
    const c = s[i]!;
    const v = c === "X" ? 10 : Number(c);
    total += v * (10 - i);
  }
  return total % 11 === 0;
}

function isbn13CheckDigit(first12: string): string {
  let total = 0;
  for (let i = 0; i < 12; i++) total += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return String((10 - (total % 10)) % 10);
}

function isbn13CheckValid(s: string): boolean {
  return isbn13CheckDigit(s.slice(0, 12)) === s[12];
}

/** True when the text looks like an ISBN search (used by PUB-001 search routing). */
export const looksLikeIsbn = (q: string) => /^[\d\s-]{10,17}[\dXx]?$/.test(q.trim()) && normaliseIsbn(q) !== null;
