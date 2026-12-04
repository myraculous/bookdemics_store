/**
 * Money is integer kobo (1 NGN = 100 kobo). ADR-013, D-008.
 * Values are bigint so totals for large school orders never lose precision.
 */
export type Kobo = bigint;

export const KOBO_PER_NAIRA = 100n;

export function kobo(value: bigint | number | string): Kobo {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new RangeError(`kobo must be a safe integer, got ${value}`);
    return BigInt(value);
  }
  if (!/^-?\d+$/.test(value)) throw new RangeError(`kobo must be an integer string, got "${value}"`);
  return BigInt(value);
}

/** Parse a naira amount typed by a person ("6,500", "6500.50", "₦6,500") into kobo. */
export function parseNaira(input: string): Kobo {
  const cleaned = input.replace(/[₦,\s]/g, "").replace(/^NGN/i, "");
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!m) throw new RangeError(`Not a naira amount: "${input}"`);
  const [, sign, whole, frac = ""] = m;
  const value = BigInt(whole!) * KOBO_PER_NAIRA + BigInt(frac.padEnd(2, "0"));
  return sign ? -value : value;
}

/** Format kobo as "₦1,240,000" or "₦6,500.50" (kobo shown only when non-zero). */
export function formatNaira(amount: Kobo, opts: { alwaysShowKobo?: boolean } = {}): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const whole = abs / KOBO_PER_NAIRA;
  const frac = abs % KOBO_PER_NAIRA;
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fracStr = frac !== 0n || opts.alwaysShowKobo ? `.${frac.toString().padStart(2, "0")}` : "";
  return `${negative ? "-" : ""}₦${wholeStr}${fracStr}`;
}

export function sum(values: Iterable<Kobo>): Kobo {
  let total = 0n;
  for (const v of values) total += v;
  return total;
}

/** Apply basis points (1% = 100 bp), rounding half up to the nearest kobo. */
export function applyBasisPoints(amount: Kobo, bp: number): Kobo {
  if (!Number.isInteger(bp)) throw new RangeError("basis points must be an integer");
  const numerator = amount * BigInt(bp);
  const q = numerator / 10_000n;
  const r = numerator % 10_000n;
  const absR = r < 0n ? -r : r;
  if (absR * 2n >= 10_000n) return numerator < 0n ? q - 1n : q + 1n;
  return q;
}
