import {
  DAYS_PER_WEEK,
  MONDAY_INDEX,
  MONTH_SHORT_LABELS,
  MONTHS_PER_YEAR,
  UI_DATE_LOCALE,
} from "@/lib/constants";

/**
 * A billing period. Always a whole calendar month, per the functional spec.
 * `month` is 1-based so it reads the same as the user sees it.
 */
export interface MonthPeriod {
  year: number;
  month: number;
  start: Date;
  end: Date;
  label: string;
}

/**
 * Entry dates are calendar dates, not instants. Everything is normalised to
 * UTC midnight so that the day a piece of work belongs to never shifts with the
 * machine's timezone.
 */
export function toCalendarDate(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/**
 * The calendar date it is *right now*, where the machine is.
 *
 * Calendar dates are stored at UTC midnight so a logged day never drifts with
 * the timezone — but deciding which day "today" is has to use the local clock.
 * Reading UTC parts here is what made the app roll over to tomorrow at 18:00
 * in El Salvador (UTC-6): so the local parts are read first, and only then
 * pinned to UTC midnight for storage.
 *
 * The timezone is the one the process runs in. That is the user's own machine
 * for a local app; deploying this to a UTC server would need an explicit TZ.
 */
export function todayCalendarDate(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/** Parses an ISO calendar date ("2025-03-31") into UTC midnight. */
export function parseCalendarDate(value: string): Date {
  const parsed = new Date(`${value}T00:00:00.000Z`);

  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid calendar date: ${value}`);
  }

  return parsed;
}

/** Formats a date as an ISO calendar date ("2025-03-31"). */
export function formatCalendarDate(date: Date): string {
  return date.toISOString().slice(0, "YYYY-MM-DD".length);
}

/**
 * Formats a date the way the invoice shows it: "3/31/2025". Built from the UTC
 * parts so it does not drift with the machine's timezone.
 */
export function formatInvoiceDate(date: Date): string {
  return `${date.getUTCMonth() + 1}/${date.getUTCDate()}/${date.getUTCFullYear()}`;
}

/**
 * Formats a calendar date for people, e.g. "Viernes, 7 de agosto de 2026".
 * Rendered from the UTC parts so the day never shifts with the machine's
 * timezone; the leading capital is ours because Spanish weekdays are lowercase.
 */
export function formatFriendlyDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat(UI_DATE_LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/** Builds the label shown on the invoice, e.g. "Mar 2025". */
export function buildPeriodLabel(year: number, month: number): string {
  return `${MONTH_SHORT_LABELS[month - 1]} ${year}`;
}

/**
 * Builds the period covering a whole calendar month. `end` is the last day of
 * the month at UTC midnight, so a range query must use an inclusive upper bound.
 */
export function buildMonthPeriod(year: number, month: number): MonthPeriod {
  if (!Number.isInteger(month) || month < 1 || month > MONTHS_PER_YEAR) {
    throw new Error(`Invalid month: ${month}`);
  }

  const start = new Date(Date.UTC(year, month - 1, 1));
  const isLastMonthOfYear = month === MONTHS_PER_YEAR;
  const nextMonthStart = isLastMonthOfYear
    ? new Date(Date.UTC(year + 1, 0, 1))
    : new Date(Date.UTC(year, month, 1));
  const end = new Date(nextMonthStart.getTime());
  end.setUTCDate(end.getUTCDate() - 1);

  return { year, month, start, end, label: buildPeriodLabel(year, month) };
}

/** The month a given date belongs to. */
export function monthPeriodOf(date: Date): MonthPeriod {
  return buildMonthPeriod(date.getUTCFullYear(), date.getUTCMonth() + 1);
}

/**
 * The same day of month, `delta` months away. Days past the target month's end
 * clamp to its last day (Aug 31 → Sep 30), so month navigation never skips.
 */
export function shiftMonth(date: Date, delta: number): Date {
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth() + delta;
  const lastDayOfTarget = new Date(
    Date.UTC(year, monthIndex + 1, 0),
  ).getUTCDate();
  const day = Math.min(date.getUTCDate(), lastDayOfTarget);

  return new Date(Date.UTC(year, monthIndex, day));
}

/**
 * A month laid out as Monday-to-Sunday rows for a calendar grid. Cells outside
 * the month are null so the component renders them as blanks.
 */
export function buildMonthGrid(year: number, month: number): (Date | null)[][] {
  const period = buildMonthPeriod(year, month);
  const leadingBlanks =
    (period.start.getUTCDay() - MONDAY_INDEX + DAYS_PER_WEEK) % DAYS_PER_WEEK;

  const cells: (Date | null)[] = Array.from(
    { length: leadingBlanks },
    () => null,
  );

  const cursor = new Date(period.start.getTime());

  while (cursor <= period.end) {
    cells.push(new Date(cursor.getTime()));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  while (cells.length % DAYS_PER_WEEK !== 0) {
    cells.push(null);
  }

  const weeks: (Date | null)[][] = [];

  for (let index = 0; index < cells.length; index += DAYS_PER_WEEK) {
    weeks.push(cells.slice(index, index + DAYS_PER_WEEK));
  }

  return weeks;
}

/** Month heading for people, e.g. "Agosto de 2026". */
export function formatFriendlyMonth(date: Date): string {
  const formatted = new Intl.DateTimeFormat(UI_DATE_LOCALE, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/**
 * Abbreviated month, e.g. "ago". Built for chart axes, where the full label
 * would not fit. Some ICU versions abbreviate with a trailing period; it is
 * dropped so the axis reads evenly whatever the runtime ships.
 */
export function formatShortMonth(date: Date): string {
  return new Intl.DateTimeFormat(UI_DATE_LOCALE, {
    month: "short",
    timeZone: "UTC",
  })
    .format(date)
    .replace(/\.$/, "");
}

/** A Monday-to-Sunday week, with each calendar day materialised for rendering. */
export interface WeekPeriod {
  start: Date;
  end: Date;
  days: Date[];
}

/**
 * The week a given date belongs to. Weeks start on Monday, matching how the
 * interface (in Spanish) presents a working week.
 */
export function weekPeriodOf(date: Date): WeekPeriod {
  const calendarDate = toCalendarDate(date);
  const daysSinceMonday =
    (calendarDate.getUTCDay() - MONDAY_INDEX + DAYS_PER_WEEK) % DAYS_PER_WEEK;

  const start = new Date(calendarDate.getTime());
  start.setUTCDate(start.getUTCDate() - daysSinceMonday);

  const days = Array.from({ length: DAYS_PER_WEEK }, (_, dayOffset) => {
    const day = new Date(start.getTime());
    day.setUTCDate(day.getUTCDate() + dayOffset);

    return day;
  });

  return { start, end: days[days.length - 1], days };
}

/**
 * Label for a week, e.g. "3–9 de agosto de 2026". Locale-aware via Intl.
 * formatRange pads the dash with thin spaces (U+2009); those are normalised to
 * plain spaces so the label never carries invisible characters downstream.
 */
export function formatWeekRangeLabel(week: WeekPeriod): string {
  return new Intl.DateTimeFormat(UI_DATE_LOCALE, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })
    .formatRange(week.start, week.end)
    .replace(/\s/g, " ");
}

/** Short day label for week rows, e.g. "Lunes 3". */
export function formatFriendlyWeekday(date: Date): string {
  const formatted = new Intl.DateTimeFormat(UI_DATE_LOCALE, {
    weekday: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}
