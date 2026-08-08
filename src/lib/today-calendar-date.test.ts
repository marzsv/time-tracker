/**
 * Lives in its own file because it mutates `process.env.TZ`: keeping that out
 * of the shared calendar suite means no other test inherits a timezone.
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { formatCalendarDate, todayCalendarDate } from "@/lib/calendar";

/** El Salvador, UTC-6 and no daylight saving. */
const EL_SALVADOR = "America/El_Salvador";

/** Friday 7 Aug 2026, 22:20 in El Salvador — already Saturday in UTC. */
const FRIDAY_NIGHT_IN_EL_SALVADOR = new Date("2026-08-08T04:20:00.000Z");

const originalTimezone = process.env.TZ;

function runInTimezone<T>(timezone: string, body: () => T): T {
  process.env.TZ = timezone;

  try {
    return body();
  } finally {
    process.env.TZ = originalTimezone;
  }
}

afterEach(() => {
  vi.useRealTimers();
  process.env.TZ = originalTimezone;
});

describe("todayCalendarDate", () => {
  test("stays on Friday at 22:20 in El Salvador, when UTC is already Saturday", () => {
    // Arrange
    const instant = FRIDAY_NIGHT_IN_EL_SALVADOR;

    // Act
    const today = runInTimezone(EL_SALVADOR, () =>
      formatCalendarDate(todayCalendarDate(instant)),
    );

    // Assert
    expect(today).toBe("2026-08-07");
    // The UTC reading is what the app used to show, and the reason it rolled
    // the day over six hours early.
    expect(instant.toISOString().slice(0, 10)).toBe("2026-08-08");
  });

  test("follows the timezone the process runs in", () => {
    // Arrange
    const instant = FRIDAY_NIGHT_IN_EL_SALVADOR;

    // Act
    const inElSalvador = runInTimezone(EL_SALVADOR, () =>
      formatCalendarDate(todayCalendarDate(instant)),
    );
    const inUtc = runInTimezone("UTC", () =>
      formatCalendarDate(todayCalendarDate(instant)),
    );

    // Assert
    expect(inElSalvador).toBe("2026-08-07");
    expect(inUtc).toBe("2026-08-08");
  });

  test("pins the local day to UTC midnight, the shape everything else stores", () => {
    // Arrange
    const instant = FRIDAY_NIGHT_IN_EL_SALVADOR;

    // Act
    const today = runInTimezone(EL_SALVADOR, () => todayCalendarDate(instant));

    // Assert
    expect(today.toISOString()).toBe("2026-08-07T00:00:00.000Z");
  });

  test("handles the other edge: just after local midnight", () => {
    // Arrange — Saturday 00:10 in El Salvador is still Saturday 06:10 in UTC.
    const instant = new Date("2026-08-08T06:10:00.000Z");

    // Act
    const today = runInTimezone(EL_SALVADOR, () =>
      formatCalendarDate(todayCalendarDate(instant)),
    );

    // Assert
    expect(today).toBe("2026-08-08");
  });

  test("defaults to the current instant when none is given", () => {
    // Arrange
    vi.useFakeTimers();
    vi.setSystemTime(FRIDAY_NIGHT_IN_EL_SALVADOR);

    // Act
    const today = runInTimezone(EL_SALVADOR, () =>
      formatCalendarDate(todayCalendarDate()),
    );

    // Assert
    expect(today).toBe("2026-08-07");
  });
});
