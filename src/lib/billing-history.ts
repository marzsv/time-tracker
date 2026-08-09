import {
  buildMonthPeriod,
  formatFriendlyMonth,
  formatShortMonth,
} from "@/lib/calendar";
import { type InvoiceStatus, MONTHS_PER_YEAR } from "@/lib/constants";

/** The slice of an invoice the billing history needs. */
export interface BillingHistoryInvoice {
  periodYear: number;
  periodMonth: number;
  totalMinutes: number;
  totalCents: number;
  status: string;
}

/** One month of the billing timeline; a gap month carries no invoice. */
export interface BillingMonthDatum {
  key: string;
  /** Axis label; the year rides along on January and on the first point. */
  axisLabel: string;
  label: string;
  totalMinutes: number;
  totalCents: number;
  status: InvoiceStatus | null;
}

/** The billing timeline plus the headline the chart draws against it. */
export interface BillingHistory {
  months: BillingMonthDatum[];
  /**
   * Mean of the issued months only, or null before anything is issued. Drafts
   * are left out because they are usually the month in progress: averaging a
   * half-filled month in would drag the line down and misread every other bar.
   */
  averageIssuedCents: number | null;
  /** Months that actually hold an invoice, gaps excluded. */
  billedMonthCount: number;
}

/** A single column says nothing comparative; the chart waits for a second month. */
export const MIN_BILLED_MONTHS_FOR_CHART = 2;

const ISSUED_INVOICE_STATUS: InvoiceStatus = "issued";
const VOID_INVOICE_STATUS: InvoiceStatus = "void";
const JANUARY = 1;
const YEAR_SUFFIX_LENGTH = 2;

function monthKey(year: number, month: number): string {
  return `${year}-${month}`;
}

/**
 * Rolls invoices up into a chronological month-by-month timeline of what was
 * actually billed — the historical mirror of the forecast series. Voided
 * invoices are dropped (they were never income) and calendar months without an
 * invoice between the first and the last are materialised as empty slots, so
 * the axis never compresses time and a skipped month is visible as a hole.
 */
export function buildBillingHistory(
  invoices: BillingHistoryInvoice[],
): BillingHistory {
  const live = invoices.filter(
    (invoice) => invoice.status !== VOID_INVOICE_STATUS,
  );

  if (live.length === 0) {
    return { months: [], averageIssuedCents: null, billedMonthCount: 0 };
  }

  // At most one live invoice exists per month; the map is a defensive dedup.
  const invoicesByMonth = new Map<string, BillingHistoryInvoice>();

  for (const invoice of live) {
    invoicesByMonth.set(
      monthKey(invoice.periodYear, invoice.periodMonth),
      invoice,
    );
  }

  const ordered = [...live].sort(
    (a, b) => a.periodYear - b.periodYear || a.periodMonth - b.periodMonth,
  );
  const first = ordered[0];
  const last = ordered[ordered.length - 1];

  const months: BillingMonthDatum[] = [];
  let year = first.periodYear;
  let month = first.periodMonth;

  while (
    year < last.periodYear ||
    (year === last.periodYear && month <= last.periodMonth)
  ) {
    const invoice = invoicesByMonth.get(monthKey(year, month)) ?? null;
    const period = buildMonthPeriod(year, month);
    const shortLabel = formatShortMonth(period.start);
    const carriesYear = months.length === 0 || month === JANUARY;

    months.push({
      key: monthKey(year, month),
      axisLabel: carriesYear
        ? `${shortLabel} ${String(year).slice(-YEAR_SUFFIX_LENGTH)}`
        : shortLabel,
      label: formatFriendlyMonth(period.start),
      totalMinutes: invoice?.totalMinutes ?? 0,
      totalCents: invoice?.totalCents ?? 0,
      status: (invoice?.status as InvoiceStatus | undefined) ?? null,
    });

    month += 1;

    if (month > MONTHS_PER_YEAR) {
      month = JANUARY;
      year += 1;
    }
  }

  const issued = live.filter(
    (invoice) => invoice.status === ISSUED_INVOICE_STATUS,
  );
  const averageIssuedCents =
    issued.length === 0
      ? null
      : Math.round(
          issued.reduce((total, invoice) => total + invoice.totalCents, 0) /
            issued.length,
        );

  return { months, averageIssuedCents, billedMonthCount: invoicesByMonth.size };
}
