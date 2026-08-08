import { MINUTES_PER_HOUR } from "@/lib/constants";

/** Decimal places shown when a duration is not a whole number of hours. */
const HOURS_DISPLAY_DECIMALS = 2;

/** Converts stored minutes into hours (480 -> 8). */
export function minutesToHours(minutes: number): number {
  return minutes / MINUTES_PER_HOUR;
}

/** Converts hours entered by the user into stored minutes (7.5 -> 450). */
export function hoursToMinutes(hours: number): number {
  return Math.round(hours * MINUTES_PER_HOUR);
}

/**
 * Formats a duration in hours dropping trailing zeros: 480 -> "8", 450 -> "7.5",
 * 440 -> "7.33". Used both in the interface and in the invoice quantity column.
 */
export function formatHours(minutes: number): string {
  const hours = minutesToHours(minutes);

  return String(Number(hours.toFixed(HOURS_DISPLAY_DECIMALS)));
}
