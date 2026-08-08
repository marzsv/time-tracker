import {
  DAYS_PER_WEEK,
  DEFAULT_ENTRY_MINUTES,
  SATURDAY_INDEX,
  SUNDAY_INDEX,
  WORKDAYS_PER_WEEK,
} from "@/lib/constants";

/** Directions accepted by `shiftWorkingDay`, so no call site spells out ±1. */
export const NEXT_DAY = 1;
export const PREVIOUS_DAY = -1;

export type DayDirection = typeof NEXT_DAY | typeof PREVIOUS_DAY;

/** True for Saturday and Sunday, read from the UTC parts as calendar dates are. */
export function isWeekend(date: Date): boolean {
  const weekday = date.getUTCDay();

  return weekday === SATURDAY_INDEX || weekday === SUNDAY_INDEX;
}

/**
 * Whether work is expected on a date. With weekend work turned off — the
 * default — that is Monday to Friday; turning it on makes every day a working
 * day. Hours logged on a non-working day stay perfectly valid: the flag only
 * drives what the interface offers and how it paints the calendar.
 */
export function isWorkingDay(date: Date, worksWeekends: boolean): boolean {
  return worksWeekends || !isWeekend(date);
}

/**
 * The adjacent working day. With weekends off, Friday's next day is Monday and
 * Monday's previous day is Friday, so navigating never lands on a day that is
 * not meant to hold work. Monday to Friday are always working days, so the
 * search always terminates within a week.
 */
export function shiftWorkingDay(
  date: Date,
  direction: DayDirection,
  worksWeekends: boolean,
): Date {
  const shifted = new Date(date.getTime());

  do {
    shifted.setUTCDate(shifted.getUTCDate() + direction);
  } while (!isWorkingDay(shifted, worksWeekends));

  return shifted;
}

/** How many days of the week are worked: five, or all seven. */
export function countWorkingDaysPerWeek(worksWeekends: boolean): number {
  return worksWeekends ? DAYS_PER_WEEK : WORKDAYS_PER_WEEK;
}

/**
 * The weekly target the KPIs compare against: a full day for every working day
 * of the week, so the goal follows the configured working week.
 */
export function weeklyGoalMinutes(worksWeekends: boolean): number {
  return countWorkingDaysPerWeek(worksWeekends) * DEFAULT_ENTRY_MINUTES;
}
