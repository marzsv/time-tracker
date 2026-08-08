import { describe, expect, test } from "vitest";
import {
  buildMonthGrid,
  buildMonthPeriod,
  buildPeriodLabel,
  formatCalendarDate,
  formatFriendlyDate,
  formatFriendlyMonth,
  formatFriendlyWeekday,
  formatShortMonth,
  formatWeekRangeLabel,
  monthPeriodOf,
  parseCalendarDate,
  shiftMonth,
  toCalendarDate,
  weekPeriodOf,
} from "@/lib/calendar";
import { DAYS_PER_WEEK, MONTHS_PER_YEAR } from "@/lib/constants";

describe("parseCalendarDate", () => {
  test("parses an ISO date as UTC midnight", () => {
    // Arrange
    const value = "2025-03-31";

    // Act
    const parsed = parseCalendarDate(value);

    // Assert
    expect(parsed.toISOString()).toBe("2025-03-31T00:00:00.000Z");
  });

  test("rejects a value that is not a date", () => {
    // Arrange
    const value = "not-a-date";

    // Act & Assert
    expect(() => parseCalendarDate(value)).toThrow(/Invalid calendar date/);
  });
});

describe("formatCalendarDate", () => {
  test("round-trips with parseCalendarDate", () => {
    // Arrange
    const value = "2025-12-01";

    // Act
    const formatted = formatCalendarDate(parseCalendarDate(value));

    // Assert
    expect(formatted).toBe(value);
  });
});

describe("toCalendarDate", () => {
  test("strips the time so the day does not shift", () => {
    // Arrange
    const instant = new Date("2025-03-31T23:45:00.000Z");

    // Act
    const calendarDate = toCalendarDate(instant);

    // Assert
    expect(calendarDate.toISOString()).toBe("2025-03-31T00:00:00.000Z");
  });
});

describe("formatFriendlyDate", () => {
  test("formats the date in Spanish with a leading capital", () => {
    // Arrange
    const date = parseCalendarDate("2026-08-07");

    // Act
    const formatted = formatFriendlyDate(date);

    // Assert
    expect(formatted).toBe("Viernes, 7 de agosto de 2026");
  });

  test("does not shift the day across month boundaries", () => {
    // Arrange
    const date = parseCalendarDate("2025-03-31");

    // Act
    const formatted = formatFriendlyDate(date);

    // Assert
    expect(formatted).toBe("Lunes, 31 de marzo de 2025");
  });
});

describe("buildPeriodLabel", () => {
  test("matches the label used on the reference invoice", () => {
    // Arrange
    const year = 2025;
    const month = 3;

    // Act
    const label = buildPeriodLabel(year, month);

    // Assert
    expect(label).toBe("Mar 2025");
  });
});

describe("buildMonthPeriod", () => {
  test("covers a 31-day month from the first to the last day", () => {
    // Arrange
    const year = 2025;
    const month = 3;

    // Act
    const period = buildMonthPeriod(year, month);

    // Assert
    expect(formatCalendarDate(period.start)).toBe("2025-03-01");
    expect(formatCalendarDate(period.end)).toBe("2025-03-31");
    expect(period.label).toBe("Mar 2025");
  });

  test("handles February in a leap year", () => {
    // Arrange
    const year = 2024;
    const month = 2;

    // Act
    const period = buildMonthPeriod(year, month);

    // Assert
    expect(formatCalendarDate(period.end)).toBe("2024-02-29");
  });

  test("rolls over the year on December", () => {
    // Arrange
    const year = 2025;
    const month = 12;

    // Act
    const period = buildMonthPeriod(year, month);

    // Assert
    expect(formatCalendarDate(period.start)).toBe("2025-12-01");
    expect(formatCalendarDate(period.end)).toBe("2025-12-31");
  });

  test("rejects a month outside the calendar", () => {
    // Arrange
    const year = 2025;
    const month = 13;

    // Act & Assert
    expect(() => buildMonthPeriod(year, month)).toThrow(/Invalid month/);
  });
});

describe("weekPeriodOf", () => {
  test("starts the week on Monday for a mid-week date", () => {
    // Arrange
    const wednesday = parseCalendarDate("2026-08-05");

    // Act
    const week = weekPeriodOf(wednesday);

    // Assert
    expect(formatCalendarDate(week.start)).toBe("2026-08-03");
    expect(formatCalendarDate(week.end)).toBe("2026-08-09");
    expect(week.days).toHaveLength(DAYS_PER_WEEK);
  });

  test("keeps a Sunday in the week that started the previous Monday", () => {
    // Arrange
    const sunday = parseCalendarDate("2026-08-09");

    // Act
    const week = weekPeriodOf(sunday);

    // Assert
    expect(formatCalendarDate(week.start)).toBe("2026-08-03");
  });

  test("spans a month boundary without shifting days", () => {
    // Arrange
    const saturday = parseCalendarDate("2026-08-01");

    // Act
    const week = weekPeriodOf(saturday);

    // Assert
    expect(formatCalendarDate(week.start)).toBe("2026-07-27");
    expect(formatCalendarDate(week.end)).toBe("2026-08-02");
  });
});

describe("formatWeekRangeLabel", () => {
  test("labels a week contained in a single month", () => {
    // Arrange
    const week = weekPeriodOf(parseCalendarDate("2026-08-05"));

    // Act
    const label = formatWeekRangeLabel(week);

    // Assert
    expect(label).toBe("3–9 de agosto de 2026");
  });

  test("labels a week that crosses months", () => {
    // Arrange
    const week = weekPeriodOf(parseCalendarDate("2026-08-01"));

    // Act
    const label = formatWeekRangeLabel(week);

    // Assert
    expect(label).toBe("27 de julio – 2 de agosto de 2026");
  });
});

describe("formatFriendlyWeekday", () => {
  test("formats the weekday and day with a leading capital", () => {
    // Arrange
    const date = parseCalendarDate("2026-08-03");

    // Act
    const formatted = formatFriendlyWeekday(date);

    // Assert
    expect(formatted).toBe("Lunes 3");
  });
});

describe("monthPeriodOf", () => {
  test("returns the month a date belongs to", () => {
    // Arrange
    const date = parseCalendarDate("2025-03-17");

    // Act
    const period = monthPeriodOf(date);

    // Assert
    expect(period.label).toBe("Mar 2025");
    expect(formatCalendarDate(period.start)).toBe("2025-03-01");
  });
});

describe("shiftMonth", () => {
  test("keeps the day of month when it exists in the target month", () => {
    // Arrange
    const date = parseCalendarDate("2026-08-15");

    // Act
    const shifted = shiftMonth(date, -1);

    // Assert
    expect(formatCalendarDate(shifted)).toBe("2026-07-15");
  });

  test("clamps to the last day when the target month is shorter", () => {
    // Arrange
    const date = parseCalendarDate("2026-08-31");

    // Act
    const shifted = shiftMonth(date, 1);

    // Assert
    expect(formatCalendarDate(shifted)).toBe("2026-09-30");
  });

  test("crosses year boundaries in both directions", () => {
    // Arrange
    const december = parseCalendarDate("2025-12-10");
    const january = parseCalendarDate("2026-01-10");

    // Act & Assert
    expect(formatCalendarDate(shiftMonth(december, 1))).toBe("2026-01-10");
    expect(formatCalendarDate(shiftMonth(january, -1))).toBe("2025-12-10");
  });
});

describe("buildMonthGrid", () => {
  test("pads the first week so days align to their weekday column", () => {
    // Arrange: August 2026 starts on a Saturday.
    const AUGUST = 8;

    // Act
    const grid = buildMonthGrid(2026, AUGUST);

    // Assert
    expect(grid[0].slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(formatCalendarDate(grid[0][5] as Date)).toBe("2026-08-01");
    expect(grid.every((week) => week.length === DAYS_PER_WEEK)).toBe(true);
  });

  test("contains every day of the month exactly once", () => {
    // Arrange
    const AUGUST = 8;
    const DAYS_IN_AUGUST = 31;

    // Act
    const days = buildMonthGrid(2026, AUGUST)
      .flat()
      .filter((cell): cell is Date => cell !== null);

    // Assert
    expect(days).toHaveLength(DAYS_IN_AUGUST);
    expect(formatCalendarDate(days[0])).toBe("2026-08-01");
    expect(formatCalendarDate(days[days.length - 1])).toBe("2026-08-31");
  });

  test("needs no padding when the month fits whole weeks", () => {
    // Arrange: February 2027 starts on a Monday and has exactly 28 days.
    const FEBRUARY = 2;
    const WEEKS_IN_FEBRUARY_2027 = 4;

    // Act
    const grid = buildMonthGrid(2027, FEBRUARY);

    // Assert
    expect(grid).toHaveLength(WEEKS_IN_FEBRUARY_2027);
    expect(grid.flat().every((cell) => cell !== null)).toBe(true);
  });
});

describe("formatFriendlyMonth", () => {
  test("formats the month and year with a leading capital", () => {
    // Arrange
    const date = parseCalendarDate("2026-08-07");

    // Act
    const formatted = formatFriendlyMonth(date);

    // Assert
    expect(formatted).toBe("Agosto de 2026");
  });
});

describe("formatShortMonth", () => {
  test("abbreviates the month in Spanish", () => {
    // Arrange
    const date = parseCalendarDate("2026-08-07");

    // Act
    const formatted = formatShortMonth(date);

    // Assert
    expect(formatted).toBe("ago");
  });

  test("never ends in a period, whatever the runtime abbreviates to", () => {
    // Arrange
    const everyMonth = Array.from({ length: MONTHS_PER_YEAR }, (_, index) =>
      parseCalendarDate(`2026-${String(index + 1).padStart(2, "0")}-01`),
    );

    // Act
    const formatted = everyMonth.map(formatShortMonth);

    // Assert
    expect(formatted.some((label) => label.endsWith("."))).toBe(false);
    expect(formatted).toHaveLength(MONTHS_PER_YEAR);
  });
});
