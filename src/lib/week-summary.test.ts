import { describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { DAY_REPORT_MAX_LENGTH, DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import {
  buildWeekSummary,
  combineDayOneLiners,
  type WeekSummaryEntry,
} from "@/lib/week-summary";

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

describe("combineDayOneLiners", () => {
  test("returns a single one-liner unchanged", () => {
    // Arrange
    const oneLiners = ["ABC-1 Reviewed the checkout flow"];

    // Act
    const combined = combineDayOneLiners(oneLiners);

    // Assert
    expect(combined).toBe("ABC-1 Reviewed the checkout flow");
  });

  test("concatenates several one-liners into one text", () => {
    // Arrange
    const oneLiners = [
      "ABC-1 Reviewed the checkout flow",
      "ABC-2 Fixed the invoice totals",
    ];

    // Act
    const combined = combineDayOneLiners(oneLiners);

    // Assert
    expect(combined).toBe(
      "ABC-1 Reviewed the checkout flow · ABC-2 Fixed the invoice totals",
    );
  });

  test("drops blank one-liners instead of leaving dangling separators", () => {
    // Arrange
    const oneLiners = ["ABC-1 Reviewed the checkout flow", "   ", ""];

    // Act
    const combined = combineDayOneLiners(oneLiners);

    // Assert
    expect(combined).toBe("ABC-1 Reviewed the checkout flow");
  });

  test("keeps a day that fits the report limit untouched", () => {
    // Arrange
    const oneLiners = [
      "ABC-1 Reviewed the checkout flow",
      "ABC-2 Fixed totals",
    ];

    // Act
    const combined = combineDayOneLiners(oneLiners);

    // Assert
    expect(combined).toBe(
      "ABC-1 Reviewed the checkout flow · ABC-2 Fixed totals",
    );
  });

  test("fits several long one-liners within the report limit", () => {
    // Arrange
    const longOneLiner = `ABC-1 ${"word ".repeat(40)}end`;
    const oneLiners = [longOneLiner, longOneLiner, longOneLiner];

    // Act
    const combined = combineDayOneLiners(oneLiners);

    // Assert
    expect(combined.length).toBeLessThanOrEqual(DAY_REPORT_MAX_LENGTH);
    expect(combined.split(" · ")).toHaveLength(oneLiners.length);
  });

  test("gives the room a short one-liner leaves unused to the long ones", () => {
    // Arrange
    const shortOneLiner = "ABC-1 Standup";
    const longOneLiner = `ABC-2 ${"word ".repeat(60)}end`;

    // Act
    const combined = combineDayOneLiners([longOneLiner, shortOneLiner]);

    // Assert
    const [fittedLong, fittedShort] = combined.split(" · ");
    expect(fittedShort).toBe(shortOneLiner);
    expect(fittedLong.startsWith("ABC-2 word")).toBe(true);
    expect(combined.length).toBeLessThanOrEqual(DAY_REPORT_MAX_LENGTH);
    expect(combined.length).toBeGreaterThan(
      DAY_REPORT_MAX_LENGTH - "word ".length,
    );
  });
});
