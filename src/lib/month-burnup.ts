import { formatCalendarDate, type MonthPeriod } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { isWorkingDay } from "@/lib/work-week";

/** The slice of an entry the burn-up needs. */
export interface BurnupEntry {
  date: Date;
  minutes: number;
}

/** One calendar day of the month, with both running totals in minutes. */
export interface MonthBurnupPoint {
  dayKey: string;
  dayOfMonth: number;
  /** Cumulative pace: a full day's work for every working day elapsed. */
  paceMinutes: number;
  /**
   * Cumulative logged minutes, or null on days after `today`: a burn-up plots
   * history, so the logged line stops where the diary does instead of running
   * flat to the end of the month.
   */
  loggedMinutes: number | null;
}

/** The burn-up series plus where "today" falls in it, if it does. */
export interface MonthBurnup {
  points: MonthBurnupPoint[];
  /** Day of month `today` falls on, or null when viewing another month. */
  todayDayOfMonth: number | null;
}

/**
 * Lays a month out as two running totals: what the diary has accumulated and
 * the pace it should carry if every working day logged a full day. Comparing
 * the two answers "am I on pace for this point of the month?", which the
 * month's percentage alone cannot: 50% logged means nothing without knowing
 * how much of the month has elapsed.
 *
 * Built from the calendar and the working week only, so it works without a
 * client or a rate — the pace is hours, not money.
 */
export function buildMonthBurnup(
  period: MonthPeriod,
  entries: BurnupEntry[],
  worksWeekends: boolean,
  today: Date,
): MonthBurnup {
  const minutesPerDay = new Map<string, number>();

  for (const entry of entries) {
    const dayKey = formatCalendarDate(entry.date);
    minutesPerDay.set(dayKey, (minutesPerDay.get(dayKey) ?? 0) + entry.minutes);
  }

  const todayKey = formatCalendarDate(today);
  const points: MonthBurnupPoint[] = [];
  let todayDayOfMonth: number | null = null;
  let paceMinutes = 0;
  let loggedMinutes = 0;

  const cursor = new Date(period.start.getTime());

  while (cursor <= period.end) {
    const dayKey = formatCalendarDate(cursor);

    if (isWorkingDay(cursor, worksWeekends)) {
      paceMinutes += DEFAULT_ENTRY_MINUTES;
    }

    loggedMinutes += minutesPerDay.get(dayKey) ?? 0;

    if (dayKey === todayKey) {
      todayDayOfMonth = cursor.getUTCDate();
    }

    points.push({
      dayKey,
      dayOfMonth: cursor.getUTCDate(),
      paceMinutes,
      // ISO calendar dates sort the same way lexically and chronologically.
      loggedMinutes: dayKey <= todayKey ? loggedMinutes : null,
    });

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return { points, todayDayOfMonth };
}
