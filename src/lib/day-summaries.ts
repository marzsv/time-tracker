import { formatCalendarDate } from "@/lib/calendar";

/** The slice of an entry the per-day rollup needs. */
export interface DaySummaryEntry {
  date: Date;
  minutes: number;
  invoiceStatus: string | null;
}

/** What the month calendar knows about one day. */
export interface DaySummary {
  totalMinutes: number;
  /** True only when every entry of the day sits on an issued invoice. */
  isFullyBilled: boolean;
}

const ISSUED_INVOICE_STATUS = "issued";

/**
 * Rolls entries up into one summary per calendar day, keyed by ISO date.
 * Backs the month calendar, which paints each day by total and billing state.
 */
export function summariseDays(
  entries: DaySummaryEntry[],
): Map<string, DaySummary> {
  const summaries = new Map<string, DaySummary>();

  for (const entry of entries) {
    const dayKey = formatCalendarDate(entry.date);
    const current = summaries.get(dayKey) ?? {
      totalMinutes: 0,
      isFullyBilled: true,
    };

    summaries.set(dayKey, {
      totalMinutes: current.totalMinutes + entry.minutes,
      isFullyBilled:
        current.isFullyBilled && entry.invoiceStatus === ISSUED_INVOICE_STATUS,
    });
  }

  return summaries;
}
