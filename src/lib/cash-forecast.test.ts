import { describe, expect, test } from "vitest";
import { buildMonthPeriod, parseCalendarDate } from "@/lib/calendar";
import {
  buildCashForecast,
  type CashForecastInput,
  countRemainingWorkingDays,
  sumCashMonths,
  workedMonthsBehind,
  type WorkedMonthActuals,
} from "@/lib/cash-forecast";
import { DEFAULT_ENTRY_MINUTES, MONTHS_PER_YEAR } from "@/lib/constants";

const WEEKDAYS_ONLY = false;

/** $30.00 per hour, the rate the seed configures. */
const HOURLY_RATE_CENTS = 3000;

const ONE_MONTH_LATER = 1;
const TWO_MONTHS_LATER = 2;
const SAME_MONTH = 0;

/** Thursday 27 August 2026: Friday 28 and Monday 31 are still ahead. */
const TODAY = parseCalendarDate("2026-08-27");
const AUGUST_REMAINING_WEEKDAYS = 2;

/** 152 h already in the diary for August. */
const AUGUST_LOGGED_MINUTES = 152 * 60;

/** September 2026 holds 22 weekdays. */
const SEPTEMBER_2026_WEEKDAYS = 22;

const JULY_INVOICE = {
  number: "INV-00012",
  totalMinutes: 160 * 60,
  totalCents: 480000,
};

const JULY_UNBILLED: WorkedMonthActuals = {
  year: 2026,
  month: 7,
  loggedMinutes: 120 * 60,
  invoice: null,
};

const JULY_BILLED: WorkedMonthActuals = { ...JULY_UNBILLED, invoice: JULY_INVOICE };

const AUGUST_IN_PROGRESS: WorkedMonthActuals = {
  year: 2026,
  month: 8,
  loggedMinutes: AUGUST_LOGGED_MINUTES,
  invoice: null,
};

function buildInput(overrides: Partial<CashForecastInput> = {}): CashForecastInput {
  return {
    today: TODAY,
    monthCount: MONTHS_PER_YEAR,
    worksWeekends: WEEKDAYS_ONLY,
    hourlyRateCents: HOURLY_RATE_CENTS,
    paymentLagMonths: ONE_MONTH_LATER,
    actuals: [JULY_BILLED, AUGUST_IN_PROGRESS],
    ...overrides,
  };
}

describe("workedMonthsBehind", () => {
  test("runs from the lag before the current month up to the current one", () => {
    // Act
    const months = workedMonthsBehind(TODAY, TWO_MONTHS_LATER);

    // Assert
    expect(months.map((period) => period.month)).toEqual([6, 7, 8]);
    expect(months.every((period) => period.year === 2026)).toBe(true);
  });

  test("is only the current month without a lag", () => {
    // Act & Assert
    expect(workedMonthsBehind(TODAY, SAME_MONTH)).toHaveLength(1);
  });
});

describe("countRemainingWorkingDays", () => {
  test("counts the working days after today, today excluded", () => {
    // Arrange
    const august = buildMonthPeriod(2026, 8);

    // Act & Assert
    expect(countRemainingWorkingDays(august, TODAY, WEEKDAYS_ONLY)).toBe(
      AUGUST_REMAINING_WEEKDAYS,
    );
  });

  test("is zero on the last day of the month", () => {
    // Arrange
    const august = buildMonthPeriod(2026, 8);
    const lastDay = parseCalendarDate("2026-08-31");

    // Act & Assert
    expect(countRemainingWorkingDays(august, lastDay, WEEKDAYS_ONLY)).toBe(0);
  });
});

describe("buildCashForecast", () => {
  test("starts on the current month, funded by the month the lag reaches back to", () => {
    // Act
    const months = buildCashForecast(buildInput());

    // Assert
    expect(months).toHaveLength(MONTHS_PER_YEAR);
    expect(months[0]).toMatchObject({
      year: 2026,
      month: 8,
      label: "Agosto de 2026",
      workYear: 2026,
      workMonth: 7,
      workLabel: "Julio de 2026",
    });
  });

  test("takes an already worked month from its live invoice", () => {
    // Act
    const [augustCash] = buildCashForecast(buildInput());

    // Assert
    expect(augustCash).toMatchObject({
      source: "invoice",
      invoiceNumber: JULY_INVOICE.number,
      minutes: JULY_INVOICE.totalMinutes,
      cents: JULY_INVOICE.totalCents,
    });
  });

  test("falls back to the diary while a worked month has no invoice", () => {
    // Act
    const [augustCash] = buildCashForecast(
      buildInput({ actuals: [JULY_UNBILLED, AUGUST_IN_PROGRESS] }),
    );

    // Assert: 120 h at $30.00.
    expect(augustCash).toMatchObject({
      source: "logged",
      invoiceNumber: null,
      minutes: JULY_UNBILLED.loggedMinutes,
      cents: 360000,
    });
  });

  test("projects the month in progress as logged hours plus the days still ahead", () => {
    // Act
    const [, septemberCash] = buildCashForecast(buildInput());

    // Assert: 152 h + 2 days × 8 h = 168 h → $5,040.00.
    const projectedMinutes =
      AUGUST_LOGGED_MINUTES + AUGUST_REMAINING_WEEKDAYS * DEFAULT_ENTRY_MINUTES;
    expect(septemberCash).toMatchObject({
      source: "in-progress",
      workMonth: 8,
      loggedMinutes: AUGUST_LOGGED_MINUTES,
      remainingWorkingDays: AUGUST_REMAINING_WEEKDAYS,
      minutes: projectedMinutes,
      cents: 504000,
    });
  });

  test("forecasts every month not yet worked from the calendar", () => {
    // Act
    const [, , octoberCash] = buildCashForecast(buildInput());

    // Assert
    expect(octoberCash).toMatchObject({
      source: "forecast",
      month: 10,
      workMonth: 9,
      loggedMinutes: 0,
      minutes: SEPTEMBER_2026_WEEKDAYS * DEFAULT_ENTRY_MINUTES,
    });
  });

  test("rolls the year over on both the cash month and the month worked", () => {
    // Act
    const months = buildCashForecast(buildInput());
    const january = months.find((month) => month.month === 1);

    // Assert
    expect(january).toMatchObject({
      year: 2027,
      workYear: 2026,
      workMonth: 12,
    });
  });

  test("treats a worked month missing from the actuals as unlogged", () => {
    // Act
    const [augustCash] = buildCashForecast(
      buildInput({ actuals: [AUGUST_IN_PROGRESS] }),
    );

    // Assert
    expect(augustCash).toMatchObject({ source: "logged", minutes: 0, cents: 0 });
  });

  test("without a lag the current month is the one in progress", () => {
    // Act
    const [augustCash] = buildCashForecast(
      buildInput({ paymentLagMonths: SAME_MONTH, actuals: [AUGUST_IN_PROGRESS] }),
    );

    // Assert
    expect(augustCash).toMatchObject({
      source: "in-progress",
      month: 8,
      workMonth: 8,
    });
  });
});

describe("sumCashMonths", () => {
  test("adds up the run", () => {
    // Arrange
    const months = buildCashForecast(buildInput());

    // Act
    const totals = sumCashMonths(months);

    // Assert
    expect(totals.cents).toBe(
      months.reduce((total, month) => total + month.cents, 0),
    );
    expect(totals.minutes).toBe(
      months.reduce((total, month) => total + month.minutes, 0),
    );
  });

  test("adds up an empty run to zeros", () => {
    // Act & Assert
    expect(sumCashMonths([])).toEqual({ minutes: 0, cents: 0 });
  });
});
