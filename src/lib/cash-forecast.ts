import {
  buildMonthPeriod,
  formatFriendlyMonth,
  formatShortMonth,
  monthPeriodOf,
  type MonthPeriod,
} from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { buildMonthForecast } from "@/lib/forecast";
import { calculateAmountCents } from "@/lib/money";
import { isWorkingDay } from "@/lib/work-week";

/**
 * Where the amount of a cash month comes from, from most to least certain.
 *
 * - `invoice`: the month worked already has a live invoice; its total is the money.
 * - `logged`: the month worked is over but unbilled; its hours at the current rate.
 * - `in-progress`: the month worked is the current one; the hours logged so far
 *   plus a full day for every working day still ahead.
 * - `forecast`: the month worked lies ahead; the calendar ceiling, exactly as
 *   the work-month view computes it.
 */
export const CASH_MONTH_SOURCES = [
  "invoice",
  "logged",
  "in-progress",
  "forecast",
] as const;

export type CashMonthSource = (typeof CASH_MONTH_SOURCES)[number];

/** What the diary and the invoices know about a month already worked. */
export interface WorkedMonthActuals {
  year: number;
  month: number;
  loggedMinutes: number;
  /** The live (draft or issued) invoice covering the month, if any. */
  invoice: {
    number: string | null;
    totalMinutes: number;
    totalCents: number;
  } | null;
}

/**
 * One month of incoming money: the month it lands, the month worked that funds
 * it, and how sure the figure is.
 */
export interface CashMonth {
  year: number;
  month: number;
  /** The month the money lands, e.g. "Septiembre de 2026". */
  label: string;
  /** Abbreviated label for the chart axis, e.g. "sep". */
  shortLabel: string;
  workYear: number;
  workMonth: number;
  /** The month worked that funds it, e.g. "Agosto de 2026". */
  workLabel: string;
  source: CashMonthSource;
  /** The correlative once issued; null for a draft and for every other source. */
  invoiceNumber: string | null;
  /** Hours the amount is built on: billed, logged, logged + projected, or forecast. */
  minutes: number;
  /** Hours actually in the diary. Zero for a forecast month. */
  loggedMinutes: number;
  /** In progress only: working days after today still expected to be logged. */
  remainingWorkingDays: number;
  cents: number;
}

export interface CashForecastInput {
  today: Date;
  monthCount: number;
  worksWeekends: boolean;
  hourlyRateCents: number;
  paymentLagMonths: number;
  /**
   * Actuals for the months worked that are not in the future; see
   * `workedMonthsBehind`. A month missing from the list counts as unlogged.
   */
  actuals: WorkedMonthActuals[];
}

/** Totals across a run of cash months. */
export interface CashForecastTotals {
  minutes: number;
  cents: number;
}

const CURRENT_MONTH_OFFSET = 0;

/** The first of the month `delta` months away from the period given. */
function shiftMonthPeriod(period: MonthPeriod, delta: number): MonthPeriod {
  const shifted = new Date(Date.UTC(period.year, period.month - 1 + delta, 1));

  return buildMonthPeriod(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1);
}

function monthKey(year: number, month: number): string {
  return `${year}-${month}`;
}

/**
 * The months worked whose money has not all arrived yet: from `paymentLagMonths`
 * before the current month up to the current month itself, oldest first. The
 * cash view needs the diary and the invoices for exactly these months.
 */
export function workedMonthsBehind(
  today: Date,
  paymentLagMonths: number,
): MonthPeriod[] {
  const current = monthPeriodOf(today);

  return Array.from({ length: paymentLagMonths + 1 }, (_, index) =>
    shiftMonthPeriod(current, index - paymentLagMonths),
  );
}

/** Working days strictly after `today` up to the end of the period. */
export function countRemainingWorkingDays(
  period: MonthPeriod,
  today: Date,
  worksWeekends: boolean,
): number {
  const cursor = new Date(today.getTime());
  cursor.setUTCDate(cursor.getUTCDate() + 1);
  let remaining = 0;

  while (cursor <= period.end) {
    if (isWorkingDay(cursor, worksWeekends)) {
      remaining += 1;
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return remaining;
}

/**
 * The forecast read from the other side: not "what is each month worth" but
 * "what lands in the account each month". Cash month M is funded by the month
 * worked M − lag, so the run starts with money already earned — those months
 * are filled from the invoices and the diary rather than from the calendar,
 * which is the whole point of the view: the months about to be paid are known,
 * not projected.
 */
export function buildCashForecast(input: CashForecastInput): CashMonth[] {
  const current = monthPeriodOf(input.today);
  const actualsByMonth = new Map(
    input.actuals.map((actual) => [
      monthKey(actual.year, actual.month),
      actual,
    ]),
  );

  return Array.from({ length: input.monthCount }, (_, offset) => {
    const payment = shiftMonthPeriod(current, offset);
    const workOffset = offset - input.paymentLagMonths;
    const work = shiftMonthPeriod(current, workOffset);
    const base = {
      year: payment.year,
      month: payment.month,
      label: formatFriendlyMonth(payment.start),
      shortLabel: formatShortMonth(payment.start),
      workYear: work.year,
      workMonth: work.month,
      workLabel: formatFriendlyMonth(work.start),
      invoiceNumber: null,
      remainingWorkingDays: 0,
    };

    if (workOffset > CURRENT_MONTH_OFFSET) {
      const forecast = buildMonthForecast(
        work.year,
        work.month,
        input.worksWeekends,
        input.hourlyRateCents,
        input.paymentLagMonths,
      );

      return {
        ...base,
        source: "forecast",
        minutes: forecast.expectedMinutes,
        loggedMinutes: 0,
        cents: forecast.expectedCents,
      };
    }

    const actual = actualsByMonth.get(monthKey(work.year, work.month));
    const loggedMinutes = actual?.loggedMinutes ?? 0;

    if (workOffset === CURRENT_MONTH_OFFSET) {
      const remainingWorkingDays = countRemainingWorkingDays(
        work,
        input.today,
        input.worksWeekends,
      );
      const minutes =
        loggedMinutes + remainingWorkingDays * DEFAULT_ENTRY_MINUTES;

      return {
        ...base,
        source: "in-progress",
        minutes,
        loggedMinutes,
        remainingWorkingDays,
        cents: calculateAmountCents(minutes, input.hourlyRateCents),
      };
    }

    if (actual?.invoice) {
      return {
        ...base,
        source: "invoice",
        invoiceNumber: actual.invoice.number,
        minutes: actual.invoice.totalMinutes,
        loggedMinutes,
        cents: actual.invoice.totalCents,
      };
    }

    return {
      ...base,
      source: "logged",
      minutes: loggedMinutes,
      loggedMinutes,
      cents: calculateAmountCents(loggedMinutes, input.hourlyRateCents),
    };
  });
}

export function sumCashMonths(months: CashMonth[]): CashForecastTotals {
  return months.reduce<CashForecastTotals>(
    (totals, month) => ({
      minutes: totals.minutes + month.minutes,
      cents: totals.cents + month.cents,
    }),
    { minutes: 0, cents: 0 },
  );
}
