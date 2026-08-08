import { formatCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";

/** The slice of an entry the weekly KPIs need. */
export interface WeekSummaryEntry {
  date: Date;
  minutes: number;
  invoiceStatus: string | null;
}

/** Headline numbers for a week of logged work. */
export interface WeekSummary {
  totalMinutes: number;
  fullDayCount: number;
  unbilledMinutes: number;
}

const ISSUED_INVOICE_STATUS = "issued";

/**
 * Aggregates a week's entries into KPIs. A "full day" is a day whose entries
 * add up to exactly one working day, mirroring the badge the day view shows.
 * Unbilled minutes are those not yet covered by an issued invoice; entries on
 * draft invoices still count as unbilled because a draft can be discarded.
 */
export function buildWeekSummary(entries: WeekSummaryEntry[]): WeekSummary {
  const minutesPerDay = new Map<string, number>();
  let totalMinutes = 0;
  let unbilledMinutes = 0;

  for (const entry of entries) {
    const dayKey = formatCalendarDate(entry.date);
    minutesPerDay.set(
      dayKey,
      (minutesPerDay.get(dayKey) ?? 0) + entry.minutes,
    );

    totalMinutes += entry.minutes;

    if (entry.invoiceStatus !== ISSUED_INVOICE_STATUS) {
      unbilledMinutes += entry.minutes;
    }
  }

  const fullDayCount = [...minutesPerDay.values()].filter(
    (minutes) => minutes === DEFAULT_ENTRY_MINUTES,
  ).length;

  return { totalMinutes, fullDayCount, unbilledMinutes };
}
