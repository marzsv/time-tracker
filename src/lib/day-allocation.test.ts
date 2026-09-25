import { describe, expect, test } from "vitest";
import {
  DEFAULT_ENTRY_MINUTES,
  MINUTES_PER_QUARTER_HOUR,
} from "@/lib/constants";
import {
  distributeMinutes,
  planDayAllocation,
  type AllocationNoticeCode,
  type TaskDurationRequest,
} from "@/lib/day-allocation";

/** A task that shares whatever the day has left over. */
const SHARED: TaskDurationRequest = { hours: null, dayFraction: null };

function withHours(hours: number): TaskDurationRequest {
  return { hours, dayFraction: null };
}

function withFraction(dayFraction: number): TaskDurationRequest {
  return { hours: null, dayFraction };
}

function plan(
  tasks: TaskDurationRequest[],
  statedTotalHours: number | null = null,
  alreadyLoggedMinutes: number = 0,
) {
  return planDayAllocation({ tasks, statedTotalHours, alreadyLoggedMinutes });
}

function noticeCodes(codes: { code: AllocationNoticeCode }[]): string[] {
  return codes.map((notice) => notice.code);
}

describe("planDayAllocation", () => {
  test("gives the whole workday to a task that took all of it", () => {
    // Arrange
    const tasks = [withFraction(1)];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([DEFAULT_ENTRY_MINUTES]);
    expect(allocation.notices).toEqual([]);
  });

  test("gives the whole workday to a single task that stated no duration", () => {
    // Arrange
    const tasks = [SHARED];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([DEFAULT_ENTRY_MINUTES]);
  });

  test("splits the day evenly between tasks that stated no duration", () => {
    // Arrange
    const tasks = [SHARED, SHARED];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([240, 240]);
  });

  test("shares what the explicit hours left among the remaining tasks", () => {
    // Arrange
    const tasks = [withHours(3), SHARED, SHARED];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([180, 150, 150]);
    expect(allocation.totalMinutes).toBe(DEFAULT_ENTRY_MINUTES);
  });

  test("hands the leftover quarters to the tasks mentioned first", () => {
    // Arrange: 480 minutes is 32 quarters, which seven tasks cannot split evenly.
    const tasks = [SHARED, SHARED, SHARED, SHARED, SHARED, SHARED, SHARED];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([75, 75, 75, 75, 60, 60, 60]);
    expect(allocation.totalMinutes).toBe(DEFAULT_ENTRY_MINUTES);
  });

  test("shares the stated total instead of a full workday", () => {
    // Arrange
    const tasks = [withHours(2), SHARED];
    const STATED_TOTAL_HOURS = 6;

    // Act
    const allocation = plan(tasks, STATED_TOTAL_HOURS);

    // Assert
    expect(allocation.minutes).toEqual([120, 240]);
    expect(allocation.totalMinutes).toBe(360);
  });

  test("resolves a share of the day against the stated total, not a workday", () => {
    // Arrange: half of a six-hour day is three hours, not four.
    const tasks = [withFraction(0.5), SHARED];
    const STATED_TOTAL_HOURS = 6;

    // Act
    const allocation = plan(tasks, STATED_TOTAL_HOURS);

    // Assert
    expect(allocation.minutes).toEqual([180, 180]);
  });

  test("raises the total rather than shrinking hours the note stated", () => {
    // Arrange
    const tasks = [withHours(4), withHours(3)];
    const STATED_TOTAL_HOURS = 6;

    // Act
    const allocation = plan(tasks, STATED_TOTAL_HOURS);

    // Assert
    expect(allocation.minutes).toEqual([240, 180]);
    expect(allocation.totalMinutes).toBe(420);
    expect(noticeCodes(allocation.notices)).toContain(
      "TOTAL_RAISED_TO_FIT_EXPLICIT",
    );
  });

  test("warns when the explicit hours fall short of a stated total", () => {
    // Arrange
    const tasks = [withHours(3), withHours(2)];
    const STATED_TOTAL_HOURS = 8;

    // Act
    const allocation = plan(tasks, STATED_TOTAL_HOURS);

    // Assert
    expect(allocation.totalMinutes).toBe(300);
    expect(noticeCodes(allocation.notices)).toContain("TOTAL_NOT_REACHED");
  });

  test("stays quiet about a short day the note never claimed to fill", () => {
    // Arrange
    const tasks = [withHours(3)];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.totalMinutes).toBe(180);
    expect(allocation.notices).toEqual([]);
  });

  test("snaps a duration off the quarter-hour grid and says so", () => {
    // Arrange: three hours and twenty minutes is 200 minutes.
    const THREE_HOURS_TWENTY_MINUTES = 200 / 60;
    const tasks = [withHours(THREE_HOURS_TWENTY_MINUTES), SHARED];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([195, 285]);
    expect(noticeCodes(allocation.notices)).toContain("ROUNDED_TO_QUARTER_HOUR");
  });

  test("discounts what the day already holds from an unstated total", () => {
    // Arrange
    const THREE_HOURS_LOGGED = 180;
    const tasks = [withFraction(1)];

    // Act
    const allocation = plan(tasks, null, THREE_HOURS_LOGGED);

    // Assert
    expect(allocation.minutes).toEqual([300]);
    expect(noticeCodes(allocation.notices)).toContain(
      "TOTAL_REDUCED_BY_EXISTING_ENTRIES",
    );
  });

  test("shares the day when the stated hours are not a real duration", () => {
    // Arrange
    const tasks = [withHours(-2), SHARED];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([240, 240]);
    expect(noticeCodes(allocation.notices)).toContain(
      "INVALID_DURATION_IGNORED",
    );
  });

  test("prefers the stated hours over a share of the day", () => {
    // Arrange
    const tasks = [{ hours: 2, dayFraction: 1 }];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([120]);
    expect(noticeCodes(allocation.notices)).toContain("DAY_FRACTION_IGNORED");
  });

  test("keeps a slot for a task the explicit hours left no room for", () => {
    // Arrange
    const tasks = [withHours(5), withHours(4), SHARED];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([300, 240, MINUTES_PER_QUARTER_HOUR]);
    expect(noticeCodes(allocation.notices)).toContain("SHARE_AT_MINIMUM");
  });

  test("allocates nothing when the note produced no tasks", () => {
    // Arrange
    const tasks: TaskDurationRequest[] = [];

    // Act
    const allocation = plan(tasks);

    // Assert
    expect(allocation.minutes).toEqual([]);
    expect(allocation.totalMinutes).toBe(0);
  });
});

describe("distributeMinutes", () => {
  const MAX_TASKS_CHECKED = 12;

  test("adds up to the total exactly for any number of shared tasks", () => {
    for (let count = 1; count <= MAX_TASKS_CHECKED; count += 1) {
      // Arrange
      const requested = Array.from({ length: count }, () => null);

      // Act
      const allocation = distributeMinutes(DEFAULT_ENTRY_MINUTES, requested);

      // Assert
      expect(allocation.totalMinutes).toBe(DEFAULT_ENTRY_MINUTES);
      expect(
        allocation.minutes.reduce((total, minutes) => total + minutes, 0),
      ).toBe(DEFAULT_ENTRY_MINUTES);
    }
  });

  test("keeps every share on the quarter-hour grid", () => {
    for (let count = 1; count <= MAX_TASKS_CHECKED; count += 1) {
      // Arrange
      const requested = Array.from({ length: count }, () => null);

      // Act
      const allocation = distributeMinutes(DEFAULT_ENTRY_MINUTES, requested);

      // Assert
      for (const minutes of allocation.minutes) {
        expect(minutes % MINUTES_PER_QUARTER_HOUR).toBe(0);
        expect(minutes).toBeGreaterThan(0);
      }
    }
  });

  test("keeps shared tasks within one quarter of each other", () => {
    for (let count = 1; count <= MAX_TASKS_CHECKED; count += 1) {
      // Arrange
      const requested = Array.from({ length: count }, () => null);

      // Act
      const allocation = distributeMinutes(DEFAULT_ENTRY_MINUTES, requested);

      // Assert
      const spread =
        Math.max(...allocation.minutes) - Math.min(...allocation.minutes);
      expect(spread).toBeLessThanOrEqual(MINUTES_PER_QUARTER_HOUR);
    }
  });
});
