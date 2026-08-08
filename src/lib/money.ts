import { CENTS_PER_UNIT, MINUTES_PER_HOUR } from "@/lib/constants";

/** Converts integer minor units into the major unit (3000 -> 30). */
export function centsToUnits(cents: number): number {
  return cents / CENTS_PER_UNIT;
}

/** Converts a major-unit amount into integer minor units (30 -> 3000). */
export function unitsToCents(units: number): number {
  return Math.round(units * CENTS_PER_UNIT);
}

/**
 * Formats an amount for display, e.g. 504000 -> "$5,040.00".
 * The invoice is issued in English, so the locale is fixed rather than taken
 * from the runtime.
 */
export function formatCents(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(centsToUnits(cents));
}

/**
 * Formats an amount dropping the minor unit, e.g. 504000 -> "$5,040". For chart
 * labels and other tight spots where the cents are noise rather than precision.
 */
export function formatCentsCompact(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(centsToUnits(cents));
}

/**
 * Multiplies a duration by an hourly rate. Both operands are integers, so the
 * only rounding happens once, at the end.
 */
export function calculateAmountCents(
  minutes: number,
  hourlyRateCents: number,
): number {
  return Math.round((minutes * hourlyRateCents) / MINUTES_PER_HOUR);
}
