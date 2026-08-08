import { describe, expect, test } from "vitest";
import { formatCalendarDate, parseCalendarDate } from "@/lib/calendar";
import {
  DAYS_PER_WEEK,
  DEFAULT_ENTRY_MINUTES,
  WORKDAYS_PER_WEEK,
} from "@/lib/constants";
import {
  countWorkingDaysPerWeek,
  isWeekend,
  isWorkingDay,
  NEXT_DAY,
  PREVIOUS_DAY,
  shiftWorkingDay,
  weeklyGoalMinutes,
} from "@/lib/work-week";

const WORKS_WEEKENDS = true;
const WEEKDAYS_ONLY = false;

// Week of 2026-08-03: Monday the 3rd through Sunday the 9th.
const MONDAY = "2026-08-03";
const FRIDAY = "2026-08-07";
const SATURDAY = "2026-08-08";
const SUNDAY = "2026-08-09";
const NEXT_MONDAY = "2026-08-10";

function shift(
  date: string,
  direction: typeof NEXT_DAY | typeof PREVIOUS_DAY,
  worksWeekends: boolean,
): string {
  return formatCalendarDate(
    shiftWorkingDay(parseCalendarDate(date), direction, worksWeekends),
  );
}

describe("isWeekend", () => {
  test("is true on Saturday and Sunday", () => {
    // Arrange & Act & Assert
    expect(isWeekend(parseCalendarDate(SATURDAY))).toBe(true);
    expect(isWeekend(parseCalendarDate(SUNDAY))).toBe(true);
  });

  test("is false Monday to Friday", () => {
    // Arrange & Act & Assert
    expect(isWeekend(parseCalendarDate(MONDAY))).toBe(false);
    expect(isWeekend(parseCalendarDate(FRIDAY))).toBe(false);
  });
});

describe("isWorkingDay", () => {
  test("excludes the weekend while weekend work is off", () => {
    // Arrange
    const saturday = parseCalendarDate(SATURDAY);

    // Act
    const working = isWorkingDay(saturday, WEEKDAYS_ONLY);

    // Assert
    expect(working).toBe(false);
  });

  test("includes the weekend once weekend work is on", () => {
    // Arrange
    const sunday = parseCalendarDate(SUNDAY);

    // Act
    const working = isWorkingDay(sunday, WORKS_WEEKENDS);

    // Assert
    expect(working).toBe(true);
  });

  test("keeps weekdays working under either setting", () => {
    // Arrange
    const wednesday = parseCalendarDate("2026-08-05");

    // Act & Assert
    expect(isWorkingDay(wednesday, WEEKDAYS_ONLY)).toBe(true);
    expect(isWorkingDay(wednesday, WORKS_WEEKENDS)).toBe(true);
  });
});

describe("shiftWorkingDay", () => {
  test("jumps from Friday to Monday while weekend work is off", () => {
    // Arrange & Act
    const next = shift(FRIDAY, NEXT_DAY, WEEKDAYS_ONLY);

    // Assert
    expect(next).toBe(NEXT_MONDAY);
  });

  test("jumps back from Monday to the previous Friday", () => {
    // Arrange & Act
    const previous = shift(NEXT_MONDAY, PREVIOUS_DAY, WEEKDAYS_ONLY);

    // Assert
    expect(previous).toBe(FRIDAY);
  });

  test("leaves a weekend day for the nearest working day", () => {
    // Arrange & Act & Assert
    expect(shift(SATURDAY, NEXT_DAY, WEEKDAYS_ONLY)).toBe(NEXT_MONDAY);
    expect(shift(SATURDAY, PREVIOUS_DAY, WEEKDAYS_ONLY)).toBe(FRIDAY);
  });

  test("walks day by day once weekend work is on", () => {
    // Arrange & Act & Assert
    expect(shift(FRIDAY, NEXT_DAY, WORKS_WEEKENDS)).toBe(SATURDAY);
    expect(shift(SUNDAY, PREVIOUS_DAY, WORKS_WEEKENDS)).toBe(SATURDAY);
  });

  test("crosses month and year boundaries", () => {
    // Arrange: 2026-08-31 is a Monday, 2027-01-01 a Friday.
    const endOfMonth = "2026-08-31";
    const newYearsDay = "2027-01-01";

    // Act & Assert
    expect(shift(endOfMonth, NEXT_DAY, WEEKDAYS_ONLY)).toBe("2026-09-01");
    expect(shift(newYearsDay, PREVIOUS_DAY, WEEKDAYS_ONLY)).toBe("2026-12-31");
  });

  test("does not mutate the date it receives", () => {
    // Arrange
    const friday = parseCalendarDate(FRIDAY);

    // Act
    shiftWorkingDay(friday, NEXT_DAY, WEEKDAYS_ONLY);

    // Assert
    expect(formatCalendarDate(friday)).toBe(FRIDAY);
  });
});

describe("countWorkingDaysPerWeek", () => {
  test("counts five days while weekend work is off", () => {
    // Arrange & Act
    const days = countWorkingDaysPerWeek(WEEKDAYS_ONLY);

    // Assert
    expect(days).toBe(WORKDAYS_PER_WEEK);
  });

  test("counts the whole week once weekend work is on", () => {
    // Arrange & Act
    const days = countWorkingDaysPerWeek(WORKS_WEEKENDS);

    // Assert
    expect(days).toBe(DAYS_PER_WEEK);
  });
});

describe("weeklyGoalMinutes", () => {
  test("is a full day per working day", () => {
    // Arrange & Act & Assert
    expect(weeklyGoalMinutes(WEEKDAYS_ONLY)).toBe(
      WORKDAYS_PER_WEEK * DEFAULT_ENTRY_MINUTES,
    );
    expect(weeklyGoalMinutes(WORKS_WEEKENDS)).toBe(
      DAYS_PER_WEEK * DEFAULT_ENTRY_MINUTES,
    );
  });
});
