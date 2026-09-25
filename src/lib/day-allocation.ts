import {
  DEFAULT_ENTRY_MINUTES,
  MAX_ENTRY_MINUTES,
  MINUTES_PER_QUARTER_HOUR,
} from "@/lib/constants";
import { hoursToMinutes, roundMinutesToQuarterHour } from "@/lib/duration";

/**
 * What a note asked for on one task. `hours` and `dayFraction` are mutually
 * exclusive; `hours` wins when both arrive, because a stated number leaves less
 * room for interpretation than a phrase like "half the day".
 */
export interface TaskDurationRequest {
  /** Hours the note stated for this task ("3 horas"), or null. */
  hours: number | null;
  /** Share of the day the note expressed: "todo el día" is 1, "media jornada" 0.5. */
  dayFraction: number | null;
}

/** Why the allocation differs from what the note literally said. */
export const ALLOCATION_NOTICE_CODES = [
  "ROUNDED_TO_QUARTER_HOUR",
  "INVALID_DURATION_IGNORED",
  "DAY_FRACTION_IGNORED",
  "TOTAL_RAISED_TO_FIT_EXPLICIT",
  "TOTAL_NOT_REACHED",
  "SHARE_AT_MINIMUM",
  "TOTAL_REDUCED_BY_EXISTING_ENTRIES",
] as const;

export type AllocationNoticeCode = (typeof ALLOCATION_NOTICE_CODES)[number];

export interface AllocationNotice {
  code: AllocationNoticeCode;
  /** Task the notice belongs to, or null when it is about the day as a whole. */
  taskIndex: number | null;
}

export interface DayAllocation {
  /**
   * Minutes per task, positionally aligned with the input. Every value is a
   * positive multiple of MINUTES_PER_QUARTER_HOUR.
   */
  minutes: number[];
  /** Exact sum of `minutes`, never a rounded approximation of it. */
  totalMinutes: number;
  notices: AllocationNotice[];
}

export interface DayAllocationInput {
  tasks: readonly TaskDurationRequest[];
  /** Hours the note stated for the whole day, or null when it stated none. */
  statedTotalHours: number | null;
  /** Minutes already logged on that date, so a second note does not re-spend the day. */
  alreadyLoggedMinutes: number;
}

/** Shares of the day outside this range are a misreading, not a request. */
const MIN_DAY_FRACTION = 0;
const MAX_DAY_FRACTION = 1;

/** No task is worth logging for less than one step of the grid. */
const MIN_TASK_MINUTES = MINUTES_PER_QUARTER_HOUR;

const EMPTY_ALLOCATION: DayAllocation = {
  minutes: [],
  totalMinutes: 0,
  notices: [],
};

/**
 * Splits `totalMinutes` across `requested`, where null means "share whatever is
 * left over". Free of business rules: the workday and the day fractions are
 * resolved by `planDayAllocation` before this is called.
 *
 * The split runs on quarter-hour grains and hands the leftover grains out one
 * by one, so the parts add up to the total exactly instead of drifting by a
 * minute or two. The first tasks get the extra grains: the extraction keeps the
 * order the note mentioned them in, and what is mentioned first is usually the
 * day's main work.
 */
export function distributeMinutes(
  totalMinutes: number,
  requested: readonly (number | null)[],
): DayAllocation {
  if (requested.length === 0) {
    return EMPTY_ALLOCATION;
  }

  const notices: AllocationNotice[] = [];
  const explicitMinutes = requested.reduce<number>(
    (total, minutes) => total + (minutes ?? 0),
    0,
  );
  const sharedCount = requested.filter((minutes) => minutes === null).length;

  if (sharedCount === 0) {
    const minutes = requested.map((value) => value as number);

    if (explicitMinutes > totalMinutes) {
      notices.push({ code: "TOTAL_RAISED_TO_FIT_EXPLICIT", taskIndex: null });
    }

    return { minutes, totalMinutes: explicitMinutes, notices };
  }

  // Every shared task still deserves a slot on the grid, so when the explicit
  // hours have eaten the day the remainder is raised to the floor rather than
  // handing out zero-minute entries.
  const floorMinutes = sharedCount * MIN_TASK_MINUTES;
  let sharedMinutes = totalMinutes - explicitMinutes;

  if (sharedMinutes < floorMinutes) {
    sharedMinutes = floorMinutes;
    notices.push({ code: "SHARE_AT_MINIMUM", taskIndex: null });
  }

  if (explicitMinutes + sharedMinutes > totalMinutes) {
    notices.push({ code: "TOTAL_RAISED_TO_FIT_EXPLICIT", taskIndex: null });
  }

  const grains = Math.round(sharedMinutes / MINUTES_PER_QUARTER_HOUR);
  const grainsPerTask = Math.floor(grains / sharedCount);
  const tasksWithAnExtraGrain = grains % sharedCount;

  let sharedIndex = 0;
  const minutes = requested.map((value) => {
    if (value !== null) {
      return value;
    }

    const extra = sharedIndex < tasksWithAnExtraGrain ? 1 : 0;
    sharedIndex += 1;

    return (grainsPerTask + extra) * MINUTES_PER_QUARTER_HOUR;
  });

  return {
    minutes,
    totalMinutes: minutes.reduce((total, value) => total + value, 0),
    notices,
  };
}

/**
 * Turns what a note asked for into the minutes each entry will carry.
 *
 * Explicit hours are never scaled down: the user stating a duration outranks
 * the application's idea of how long a day is, so an over-allocated day raises
 * its total and says so instead of quietly shrinking what was asked for.
 */
export function planDayAllocation(input: DayAllocationInput): DayAllocation {
  if (input.tasks.length === 0) {
    return EMPTY_ALLOCATION;
  }

  const notices: AllocationNotice[] = [];
  const pool = resolvePoolMinutes(input, notices);

  const requested = input.tasks.map((task, index) =>
    resolveTaskMinutes(task, index, pool, notices),
  );

  const allocation = distributeMinutes(pool, requested);

  // Falling short only deserves a warning when the user stated the total: eight
  // hours is a default the application chose, not something the note claimed.
  if (input.statedTotalHours !== null && allocation.totalMinutes < pool) {
    notices.push({ code: "TOTAL_NOT_REACHED", taskIndex: null });
  }

  return { ...allocation, notices: [...notices, ...allocation.notices] };
}

/**
 * The minutes the day has to share out. A stated total is taken at face value;
 * without one the workday is the budget, minus what the date already holds, so
 * writing "the rest of the day" in a second note does not spend the day twice.
 */
function resolvePoolMinutes(
  input: DayAllocationInput,
  notices: AllocationNotice[],
): number {
  if (input.statedTotalHours !== null) {
    const stated = roundMinutesToQuarterHour(
      hoursToMinutes(input.statedTotalHours),
    );

    return clampPool(stated);
  }

  if (input.alreadyLoggedMinutes > 0) {
    notices.push({ code: "TOTAL_REDUCED_BY_EXISTING_ENTRIES", taskIndex: null });
  }

  return clampPool(DEFAULT_ENTRY_MINUTES - input.alreadyLoggedMinutes);
}

function clampPool(minutes: number): number {
  return Math.min(Math.max(minutes, MIN_TASK_MINUTES), MAX_ENTRY_MINUTES);
}

/** The minutes one task asked for, or null when it shares the leftover. */
function resolveTaskMinutes(
  task: TaskDurationRequest,
  index: number,
  pool: number,
  notices: AllocationNotice[],
): number | null {
  if (task.hours !== null) {
    if (task.hours <= 0) {
      // A zero or a negative is a misreading, not a request. Dropping the task
      // would lose work the note describes, so it shares the day instead.
      notices.push({ code: "INVALID_DURATION_IGNORED", taskIndex: index });

      return null;
    }

    if (task.dayFraction !== null) {
      notices.push({ code: "DAY_FRACTION_IGNORED", taskIndex: index });
    }

    return snapTaskMinutes(hoursToMinutes(task.hours), index, notices);
  }

  if (task.dayFraction !== null) {
    const fraction = Math.min(
      Math.max(task.dayFraction, MIN_DAY_FRACTION),
      MAX_DAY_FRACTION,
    );

    if (fraction <= MIN_DAY_FRACTION) {
      notices.push({ code: "INVALID_DURATION_IGNORED", taskIndex: index });

      return null;
    }

    // Resolved against the pool and not against a fixed workday: after "I
    // worked 6 hours", half the day is three hours, not four.
    return snapTaskMinutes(pool * fraction, index, notices);
  }

  return null;
}

function snapTaskMinutes(
  minutes: number,
  index: number,
  notices: AllocationNotice[],
): number {
  const snapped = Math.max(roundMinutesToQuarterHour(minutes), MIN_TASK_MINUTES);

  if (snapped !== minutes) {
    notices.push({ code: "ROUNDED_TO_QUARTER_HOUR", taskIndex: index });
  }

  return snapped;
}
