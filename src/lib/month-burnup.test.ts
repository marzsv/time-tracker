import { describe, expect, test } from "vitest";
import { buildMonthPeriod, parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { buildMonthBurnup, type BurnupEntry } from "@/lib/month-burnup";

const WEEKDAYS_ONLY = false;
const EVERY_DAY = true;
const HALF_DAY_MINUTES = DEFAULT_ENTRY_MINUTES / 2;

/** August 2026: the 1st and 2nd are a weekend, the 3rd is a Monday. */
const AUGUST_2026 = buildMonthPeriod(2026, 8);
const AUGUST_DAY_COUNT = 31;

function entryOn(date: string, minutes: number): BurnupEntry {
  return { date: parseCalendarDate(date), minutes };
}

describe("buildMonthBurnup", () => {
  test("materialises every calendar day of the month", () => {
    // Arrange
    const today = parseCalendarDate("2026-08-07");

    // Act
    const { points } = buildMonthBurnup(AUGUST_2026, [], WEEKDAYS_ONLY, today);

    // Assert
    expect(points).toHaveLength(AUGUST_DAY_COUNT);
    expect(points[0].dayOfMonth).toBe(1);
    expect(points[points.length - 1].dayOfMonth).toBe(AUGUST_DAY_COUNT);
  });

  test("the pace stays flat over a weekend and climbs on working days", () => {
    // Arrange
    const today = parseCalendarDate("2026-08-07");

    // Act
    const { points } = buildMonthBurnup(AUGUST_2026, [], WEEKDAYS_ONLY, today);

    // Assert: Saturday 1st and Sunday 2nd demand nothing; Monday 3rd does.
    expect(points[0].paceMinutes).toBe(0);
    expect(points[1].paceMinutes).toBe(0);
    expect(points[2].paceMinutes).toBe(DEFAULT_ENTRY_MINUTES);
  });

  test("the pace climbs every day when weekends are worked", () => {
    // Arrange
    const today = parseCalendarDate("2026-08-07");

    // Act
    const { points } = buildMonthBurnup(AUGUST_2026, [], EVERY_DAY, today);

    // Assert
    expect(points[0].paceMinutes).toBe(DEFAULT_ENTRY_MINUTES);
    expect(points[1].paceMinutes).toBe(2 * DEFAULT_ENTRY_MINUTES);
  });

  test("accumulates the logged minutes, merging entries of the same day", () => {
    // Arrange
    const today = parseCalendarDate("2026-08-07");
    const entries = [
      entryOn("2026-08-03", HALF_DAY_MINUTES),
      entryOn("2026-08-03", HALF_DAY_MINUTES),
      entryOn("2026-08-04", HALF_DAY_MINUTES),
    ];

    // Act
    const { points } = buildMonthBurnup(
      AUGUST_2026,
      entries,
      WEEKDAYS_ONLY,
      today,
    );

    // Assert
    expect(points[2].loggedMinutes).toBe(DEFAULT_ENTRY_MINUTES);
    expect(points[3].loggedMinutes).toBe(
      DEFAULT_ENTRY_MINUTES + HALF_DAY_MINUTES,
    );
  });

  test("the logged line stops at today instead of running to month end", () => {
    // Arrange
    const today = parseCalendarDate("2026-08-07");
    const entries = [entryOn("2026-08-03", DEFAULT_ENTRY_MINUTES)];

    // Act
    const { points, todayDayOfMonth } = buildMonthBurnup(
      AUGUST_2026,
      entries,
      WEEKDAYS_ONLY,
      today,
    );

    // Assert
    expect(todayDayOfMonth).toBe(7);
    expect(points[6].loggedMinutes).toBe(DEFAULT_ENTRY_MINUTES);
    expect(points[7].loggedMinutes).toBeNull();
  });

  test("a month entirely in the past keeps the logged line to its end", () => {
    // Arrange
    const today = parseCalendarDate("2026-09-15");

    // Act
    const { points, todayDayOfMonth } = buildMonthBurnup(
      AUGUST_2026,
      [],
      WEEKDAYS_ONLY,
      today,
    );

    // Assert
    expect(todayDayOfMonth).toBeNull();
    expect(points.every((point) => point.loggedMinutes !== null)).toBe(true);
  });

  test("a month entirely in the future carries no logged line at all", () => {
    // Arrange
    const today = parseCalendarDate("2026-07-15");

    // Act
    const { points, todayDayOfMonth } = buildMonthBurnup(
      AUGUST_2026,
      [],
      WEEKDAYS_ONLY,
      today,
    );

    // Assert
    expect(todayDayOfMonth).toBeNull();
    expect(points.every((point) => point.loggedMinutes === null)).toBe(true);
  });
});
