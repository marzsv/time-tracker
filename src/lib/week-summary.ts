import { formatCalendarDate } from "@/lib/calendar";
import { DAY_REPORT_MAX_LENGTH, DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { clampOneLiner } from "@/lib/one-liner";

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

/** Matches the separator the UI already uses for inline metadata runs. */
const ONE_LINER_SEPARATOR = " · ";

/**
 * Joins a day's one-liners into the single text the week list copies, so a
 * day with several entries still pastes into the external tracker as one
 * line. Blank descriptions are dropped instead of leaving dangling separators.
 * The result never exceeds `maxLength`: see `fitOneLinersToBudget`.
 */
export function combineDayOneLiners(
  oneLiners: string[],
  maxLength: number = DAY_REPORT_MAX_LENGTH,
): string {
  const nonBlank = oneLiners
    .map((oneLiner) => oneLiner.trim())
    .filter((oneLiner) => oneLiner.length > 0);

  const separatorsLength = ONE_LINER_SEPARATOR.length * (nonBlank.length - 1);
  const budget = Math.max(0, maxLength - separatorsLength);

  return fitOneLinersToBudget(nonBlank, budget).join(ONE_LINER_SEPARATOR);
}

/**
 * Shares a character budget among one-liners so every entry of the day keeps
 * a mention instead of the last ones being cut off. Shorter one-liners are
 * served first and whatever they leave unused goes to the longer ones, which
 * are then cut at a word boundary. The original order is preserved.
 */
function fitOneLinersToBudget(oneLiners: string[], budget: number): string[] {
  const fitted = [...oneLiners];
  const shortestFirst = oneLiners
    .map((oneLiner, index) => ({ length: oneLiner.length, index }))
    .sort((left, right) => left.length - right.length);

  let remainingBudget = budget;
  let remainingCount = shortestFirst.length;

  for (const { length, index } of shortestFirst) {
    const share = Math.floor(remainingBudget / remainingCount);

    if (length > share) {
      fitted[index] = clampOneLiner(oneLiners[index], share);
    }

    remainingBudget -= fitted[index].length;
    remainingCount -= 1;
  }

  return fitted;
}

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
