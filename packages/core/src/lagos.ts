/**
 * Business dates for customers are Africa/Lagos (UTC+1, no DST). ADR-013, NFR-003.
 * A "business date" is a calendar date string YYYY-MM-DD in Lagos.
 */
export const LAGOS_TZ = "Africa/Lagos";
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

export type BusinessDate = string; // YYYY-MM-DD

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function assertBusinessDate(d: string): asserts d is BusinessDate {
  if (!DATE_RE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`))) {
    throw new RangeError(`Invalid business date: ${d}`);
  }
}

/** The Lagos calendar date of an instant. */
export function toLagosDate(instant: Date): BusinessDate {
  return new Date(instant.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: BusinessDate, days: number): BusinessDate {
  assertBusinessDate(date);
  const t = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Add business days (Mon–Fri); used for sourcing estimates (BR-SRC-EST). */
export function addBusinessDays(date: BusinessDate, days: number): BusinessDate {
  let d = date;
  let added = 0;
  while (added < days) {
    d = addDays(d, 1);
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d;
}

/** Instant at which a Lagos business date ends (start of next Lagos day). */
export function endOfLagosDay(date: BusinessDate): Date {
  assertBusinessDate(date);
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000 - LAGOS_OFFSET_MS);
}

/** Due date = basis date + term days (BR-DUE). */
export function dueDate(basis: BusinessDate, termDays: number): BusinessDate {
  if (!Number.isInteger(termDays) || termDays < 0) throw new RangeError("termDays must be a non-negative integer");
  return addDays(basis, termDays);
}

/** Overdue from 00:00 Lagos on the day after the due date. */
export function isOverdue(due: BusinessDate, now: Date): boolean {
  return now.getTime() >= endOfLagosDay(due).getTime();
}

/** "Mon 2 Feb 2026" */
export function formatBusinessDate(date: BusinessDate): string {
  assertBusinessDate(date);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(",", "");
}

/** "4 Dec 2026, 7:25 pm" in Lagos time, for timelines and receipts. */
export function formatLagosDateTime(instant: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: LAGOS_TZ,
  }).format(instant);
}
