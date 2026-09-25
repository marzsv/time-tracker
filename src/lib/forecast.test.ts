import { describe, expect, test } from "vitest";
import { buildMonthPeriod, parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES, MONTHS_PER_YEAR } from "@/lib/constants";
import {
  buildForecastSeries,
  buildMonthForecast,
  countWorkingDays,
  highlightLeanMonths,
  sumForecasts,
} from "@/lib/forecast";

const WORKS_WEEKENDS = true;
const WEEKDAYS_ONLY = false;

/** $30.00 per hour, the rate the seed configures. */
const HOURLY_RATE_CENTS = 3000;

/** The client pays the month after the one worked. */
const PAYMENT_LAG_MONTHS = 1;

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
      PAYMENT_LAG_MONTHS,
    );

    // Assert
    expect(forecast.workingDays).toBe(AUGUST_2026_WEEKDAYS);
    expect(forecast.expectedMinutes).toBe(
      AUGUST_2026_WEEKDAYS * DEFAULT_ENTRY_MINUTES,
    );
    // 21 days * 8 h * $30.00 = $5,040.00
    expect(forecast.expectedCents).toBe(504000);
    expect(forecast.label).toBe("Agosto de 2026");
    expect(forecast.shortLabel).toBe("ago");
  });

  test("names the month the client is expected to pay it", () => {
    // Arrange & Act
    const paidLater = buildMonthForecast(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
      PAYMENT_LAG_MONTHS,
    );
    const paidSameMonth = buildMonthForecast(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
      0,
    );

    // Assert
    expect(paidLater.paymentLabel).toBe("Septiembre de 2026");
    expect(paidSameMonth.paymentLabel).toBe(paidSameMonth.label);
  });

  test("grows with the working week", () => {
    // Arrange
    const weekdaysOnly = buildMonthForecast(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
      PAYMENT_LAG_MONTHS,
    );

    // Act
    const everyDay = buildMonthForecast(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      WORKS_WEEKENDS,
      HOURLY_RATE_CENTS,
      PAYMENT_LAG_MONTHS,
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
      PAYMENT_LAG_MONTHS,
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
      PAYMENT_LAG_MONTHS,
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
      PAYMENT_LAG_MONTHS,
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

  test("adds up an empty run to zeros", () => {
    // Arrange
    const series = buildForecastSeries(
      parseCalendarDate("2026-08-07"),
      0,
      WEEKDAYS_ONLY,
      HOURLY_RATE_CENTS,
      PAYMENT_LAG_MONTHS,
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

describe("highlightLeanMonths", () => {
  const series = buildForecastSeries(
    parseCalendarDate("2026-08-07"),
    MONTHS_PER_YEAR,
    WEEKDAYS_ONLY,
    HOURLY_RATE_CENTS,
    PAYMENT_LAG_MONTHS,
  );

  test("averages the run", () => {
    // Act
    const highlights = highlightLeanMonths(series);

    // Assert: 260 working days over 12 months at $30.00/h.
    expect(highlights.averageCents).toBe(520000);
  });

  test("picks out every month that pays below the average", () => {
    // Act
    const highlights = highlightLeanMonths(series);

    // Assert
    expect(
      highlights.leanMonths.every(
        (month) => month.expectedCents < highlights.averageCents,
      ),
    ).toBe(true);
    expect(highlights.leanMonths.map((month) => month.shortLabel)).toEqual([
      "ago",
      "nov",
      "ene",
      "feb",
      "may",
    ]);
  });

  test("keeps the lean months in the order they occur", () => {
    // Act
    const highlights = highlightLeanMonths(series);

    // Assert
    const positions = highlights.leanMonths.map((lean) =>
      series.findIndex(
        (month) => month.year === lean.year && month.month === lean.month,
      ),
    );
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test("names the lowest-paying month of the run", () => {
    // Act
    const highlights = highlightLeanMonths(series);

    // Assert: February 2027 holds 20 working days, fewer than any other.
    expect(highlights.leanestMonth).toMatchObject({ year: 2027, month: 2 });
    expect(highlights.leanestMonth?.expectedCents).toBe(
      Math.min(...series.map((month) => month.expectedCents)),
    );
  });

  test("has nothing to highlight in an empty run", () => {
    // Act
    const highlights = highlightLeanMonths([]);

    // Assert
    expect(highlights).toEqual({
      averageCents: 0,
      leanMonths: [],
      leanestMonth: null,
    });
  });

  test("finds no lean month when every month pays the same", () => {
    // Arrange: February 2027 and February 2026 both hold 20 working days.
    const equalMonths = [
      buildMonthForecast(2027, 2, WEEKDAYS_ONLY, HOURLY_RATE_CENTS, PAYMENT_LAG_MONTHS),
      buildMonthForecast(2026, 2, WEEKDAYS_ONLY, HOURLY_RATE_CENTS, PAYMENT_LAG_MONTHS),
    ];

    // Act
    const highlights = highlightLeanMonths(equalMonths);

    // Assert
    expect(equalMonths[0].expectedCents).toBe(equalMonths[1].expectedCents);
    expect(highlights.leanMonths).toEqual([]);
    expect(highlights.leanestMonth).not.toBeNull();
  });
});
