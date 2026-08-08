import { describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { buildWeekSummary, type WeekSummaryEntry } from "@/lib/week-summary";

const HALF_DAY_MINUTES = DEFAULT_ENTRY_MINUTES / 2;

function entryOn(
  date: string,
  minutes: number,
  invoiceStatus: string | null = null,
): WeekSummaryEntry {
  return { date: parseCalendarDate(date), minutes, invoiceStatus };
}

describe("buildWeekSummary", () => {
  test("returns zeros for a week without entries", () => {
    // Arrange
    const entries: WeekSummaryEntry[] = [];

    // Act
    const summary = buildWeekSummary(entries);

    // Assert
    expect(summary.totalMinutes).toBe(0);
    expect(summary.fullDayCount).toBe(0);
    expect(summary.unbilledMinutes).toBe(0);
  });

  test("aggregates totals and counts full days across entries", () => {
    // Arrange
    const entries = [
      entryOn("2026-08-03", HALF_DAY_MINUTES),
      entryOn("2026-08-03", HALF_DAY_MINUTES),
      entryOn("2026-08-04", HALF_DAY_MINUTES),
    ];

    // Act
    const summary = buildWeekSummary(entries);

    // Assert
    expect(summary.totalMinutes).toBe(
      DEFAULT_ENTRY_MINUTES + HALF_DAY_MINUTES,
    );
    expect(summary.fullDayCount).toBe(1);
  });

  test("counts entries on draft invoices as unbilled", () => {
    // Arrange
    const entries = [
      entryOn("2026-08-03", DEFAULT_ENTRY_MINUTES, "issued"),
      entryOn("2026-08-04", HALF_DAY_MINUTES, "draft"),
      entryOn("2026-08-05", HALF_DAY_MINUTES, null),
    ];

    // Act
    const summary = buildWeekSummary(entries);

    // Assert
    expect(summary.unbilledMinutes).toBe(DEFAULT_ENTRY_MINUTES);
  });
});
