import { describe, expect, test } from "vitest";
import { buildMonthPeriod, parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES, MONTHS_PER_YEAR } from "@/lib/constants";
import {
  buildForecastSeries,
  buildMonthForecast,
  countWorkingDays,
  sumForecasts,
} from "@/lib/forecast";

const WORKS_WEEKENDS = true;
const WEEKDAYS_ONLY = false;

/** $30.00 per hour, the rate the seed configures. */
const HOURLY_RATE_CENTS = 3000;

// August 2026 runs Saturday the 1st to Monday the 31st: 21 weekdays, 31 days.
const AUGUST_2026_YEAR = 2026;
const AUGUST_2026_MONTH = 8;
const AUGUST_2026_WEEKDAYS = 21;
const AUGUST_2026_DAYS = 31;

describe("countWorkingDays", () => {
  test("counts only weekdays while weekend work is off", () => {
    // Arrange
    const period = buildMonthPeriod(AUGUST_2026_YEAR, AUGUST_2026_MONTH);

    // Act
    const workingDays = countWorkingDays(period, WEEKDAYS_ONLY);

    // Assert
    expect(workingDays).toBe(AUGUST_2026_WEEKDAYS);
  });

  test("counts every day once weekend work is on", () => {
    // Arrange
    const period = buildMonthPeriod(AUGUST_2026_YEAR, AUGUST_2026_MONTH);

    // Act
    const workingDays = countWorkingDays(period, WORKS_WEEKENDS);

    // Assert
    expect(workingDays).toBe(AUGUST_2026_DAYS);
  });

  test("handles a leap February", () => {
    // Arrange: February 2028 has 29 days and 21 weekdays.
    const period = buildMonthPeriod(2028, 2);

    // Act & Assert
    expect(countWorkingDays(period, WEEKDAYS_ONLY)).toBe(21);
    expect(countWorkingDays(period, WORKS_WEEKENDS)).toBe(29);
  });
});

describe("buildMonthForecast", () => {
  test("expects a full day per working day, priced at the hourly rate", () => {
    // Arrange & Act
    const forecast = buildMonthForecast(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
    );

    // Assert
    expect(forecast.workingDays).toBe(AUGUST_2026_WEEKDAYS);
    expect(forecast.expectedMinutes).toBe(
      AUGUST_2026_WEEKDAYS * DEFAULT_ENTRY_MINUTES,
    );
    // 21 days * 8 h * $30.00 = $5,040.00
    expect(forecast.expectedCents).toBe(504000);
    expect(forecast.label).toBe("Agosto de 2026");
  });

  test("grows with the working week", () => {
    // Arrange
    const weekdaysOnly = buildMonthForecast(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
    );

    // Act
    const everyDay = buildMonthForecast(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      WORKS_WEEKENDS,
      HOURLY_RATE_CENTS,
    );

    // Assert
    expect(everyDay.expectedCents).toBeGreaterThan(weekdaysOnly.expectedCents);
  });
});

describe("buildForecastSeries", () => {
  test("starts on the month the date falls in and runs consecutively", () => {
    // Arrange
    const from = parseCalendarDate("2026-08-07");

    // Act
    const series = buildForecastSeries(
      from,
      MONTHS_PER_YEAR,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
    );

    // Assert
    expect(series).toHaveLength(MONTHS_PER_YEAR);
    expect(series[0]).toMatchObject({ year: 2026, month: 8 });
    expect(series[4]).toMatchObject({ year: 2026, month: 12 });
    expect(series[5]).toMatchObject({ year: 2027, month: 1 });
    expect(series[MONTHS_PER_YEAR - 1]).toMatchObject({ year: 2027, month: 7 });
  });

  test("does not skip a short month when it starts on a 31st", () => {
    // Arrange
    const from = parseCalendarDate("2026-01-31");

    // Act
    const series = buildForecastSeries(
      from,
      3,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
    );

    // Assert
    expect(series.map((month) => month.month)).toEqual([1, 2, 3]);
  });
});

describe("sumForecasts", () => {
  test("adds up every month of the run", () => {
    // Arrange
    const series = buildForecastSeries(
      parseCalendarDate("2026-08-07"),
      MONTHS_PER_YEAR,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
    );

    // Act
    const totals = sumForecasts(series);

    // Assert
    expect(totals.workingDays).toBe(
      series.reduce((total, month) => total + month.workingDays, 0),
    );
    expect(totals.expectedMinutes).toBe(
      totals.workingDays * DEFAULT_ENTRY_MINUTES,
    );
  });

  test("returns zeros for an empty run", () => {
    // Arrange
    const series = buildForecastSeries(
      parseCalendarDate("2026-08-07"),
      0,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
    );

    // Act
    const totals = sumForecasts(series);

    // Assert
    expect(totals).toEqual({
      workingDays: 0,
      expectedMinutes: 0,
      expectedCents: 0,
    });
  });
});
