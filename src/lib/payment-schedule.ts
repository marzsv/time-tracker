import {
  buildMonthPeriod,
  formatFriendlyMonth,
  type MonthPeriod,
} from "@/lib/calendar";

/**
 * The month in which the work of `year`/`month` is expected to be paid.
 *
 * The client pays `paymentLagMonths` after the month worked: with a lag of one,
 * August's hours arrive in September; zero means the same month. Nothing is
 * stored — an invoice keeps the month worked, because that is what the client
 * reads on the document — so the payment month is always read off the calendar.
 */
export function paymentMonthOf(
  year: number,
  month: number,
  paymentLagMonths: number,
): MonthPeriod {
  // Date.UTC normalises an overflowing month index, so December plus one lands
  // on January of the following year without special-casing the year end.
  const shifted = new Date(Date.UTC(year, month - 1 + paymentLagMonths, 1));

  return buildMonthPeriod(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1);
}

/** The payment month for people, e.g. "Septiembre de 2026". */
export function formatPaymentMonth(
  year: number,
  month: number,
  paymentLagMonths: number,
): string {
  return formatFriendlyMonth(paymentMonthOf(year, month, paymentLagMonths).start);
}

const SAME_MONTH_LAG = 0;
const ONE_MONTH_LAG = 1;

/**
 * How the lag reads in a sentence: "el mismo mes", "un mes después", "tres
 * meses después". Spanish, like every other label the interface shows.
 */
export function describePaymentLag(paymentLagMonths: number): string {
  if (paymentLagMonths === SAME_MONTH_LAG) {
    return "el mismo mes";
  }

  if (paymentLagMonths === ONE_MONTH_LAG) {
    return "un mes después";
  }

  return `${paymentLagMonths} meses después`;
}
