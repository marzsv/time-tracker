import {
  buildMonthPeriod,
  formatFriendlyMonth,
  monthPeriodOf,
  type MonthPeriod,
} from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { calculateAmountCents } from "@/lib/money";
import { isWorkingDay } from "@/lib/work-week";

/**
 * What a month is expected to yield if every working day is filled with a full
 * day's work. It is a projection of the calendar, not of the diary: nothing
 * already logged goes into it, so a future month and the month in progress are
 * built exactly the same way.
 *
 * Only the configured working week is taken out. Public holidays and time off
 * are not modelled anywhere in the application, so the figure is a ceiling.
 */
export interface MonthForecast {
  year: number;
  month: number;
  label: string;
  workingDays: number;
  expectedMinutes: number;
  expectedCents: number;
}

/** Totals across a run of months. */
export interface ForecastTotals {
  workingDays: number;
  expectedMinutes: number;
  expectedCents: number;
}

/** Working days in a month, both ends of the period included. */
export function countWorkingDays(
  period: MonthPeriod,
  worksWeekends: boolean,
): number {
  const cursor = new Date(period.start.getTime());
  let workingDays = 0;

  while (cursor <= period.end) {
    if (isWorkingDay(cursor, worksWeekends)) {
      workingDays += 1;
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return workingDays;
}

export function buildMonthForecast(
  year: number,
  month: number,
  worksWeekends: boolean,
  hourlyRateCents: number,
): MonthForecast {
  const period = buildMonthPeriod(year, month);
  const workingDays = countWorkingDays(period, worksWeekends);
  const expectedMinutes = workingDays * DEFAULT_ENTRY_MINUTES;

  return {
    year,
    month,
    label: formatFriendlyMonth(period.start),
    workingDays,
    expectedMinutes,
    expectedCents: calculateAmountCents(expectedMinutes, hourlyRateCents),
  };
}

/**
 * Consecutive monthly forecasts, starting with the month `from` falls in. The
 * walk advances from the first of each month, so a run that starts on the 31st
 * never skips a short month.
 */
export function buildForecastSeries(
  from: Date,
  monthCount: number,
  worksWeekends: boolean,
  hourlyRateCents: number,
): MonthForecast[] {
  const firstOfMonth = monthPeriodOf(from).start;

  return Array.from({ length: monthCount }, (_, offset) => {
    const month = new Date(
      Date.UTC(
        firstOfMonth.getUTCFullYear(),
        firstOfMonth.getUTCMonth() + offset,
        1,
      ),
    );

    return buildMonthForecast(
      month.getUTCFullYear(),
      month.getUTCMonth() + 1,
      worksWeekends,
      hourlyRateCents,
    );
  });
}

export function sumForecasts(forecasts: MonthForecast[]): ForecastTotals {
  return forecasts.reduce<ForecastTotals>(
    (totals, forecast) => ({
      workingDays: totals.workingDays + forecast.workingDays,
      expectedMinutes: totals.expectedMinutes + forecast.expectedMinutes,
      expectedCents: totals.expectedCents + forecast.expectedCents,
    }),
    { workingDays: 0, expectedMinutes: 0, expectedCents: 0 },
  );
}
