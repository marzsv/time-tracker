import { describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { summariseDays } from "@/lib/day-summaries";

const HALF_DAY_MINUTES = 240;
const FULL_DAY_MINUTES = 480;

describe("summariseDays", () => {
  test("adds up the minutes of each day separately", () => {
    // Arrange
    const entries = [
      {
        date: parseCalendarDate("2026-08-03"),
        minutes: HALF_DAY_MINUTES,
        invoiceStatus: null,
      },
      {
        date: parseCalendarDate("2026-08-03"),
        minutes: HALF_DAY_MINUTES,
        invoiceStatus: null,
      },
      {
        date: parseCalendarDate("2026-08-04"),
        minutes: HALF_DAY_MINUTES,
        invoiceStatus: null,
      },
    ];

    // Act
    const summaries = summariseDays(entries);

    // Assert
    expect(summaries.get("2026-08-03")?.totalMinutes).toBe(FULL_DAY_MINUTES);
    expect(summaries.get("2026-08-04")?.totalMinutes).toBe(HALF_DAY_MINUTES);
    expect(summaries.size).toBe(2);
  });

  test("marks a day billed only when every entry sits on an issued invoice", () => {
    // Arrange
    const entries = [
      {
        date: parseCalendarDate("2026-08-03"),
        minutes: HALF_DAY_MINUTES,
        invoiceStatus: "issued",
      },
      {
        date: parseCalendarDate("2026-08-03"),
        minutes: HALF_DAY_MINUTES,
        invoiceStatus: null,
      },
      {
        date: parseCalendarDate("2026-08-04"),
        minutes: FULL_DAY_MINUTES,
        invoiceStatus: "issued",
      },
    ];

    // Act
    const summaries = summariseDays(entries);

    // Assert
    expect(summaries.get("2026-08-03")?.isFullyBilled).toBe(false);
    expect(summaries.get("2026-08-04")?.isFullyBilled).toBe(true);
  });

  test("treats a draft invoice as not billed, because drafts can be discarded", () => {
    // Arrange
    const entries = [
      {
        date: parseCalendarDate("2026-08-05"),
        minutes: FULL_DAY_MINUTES,
        invoiceStatus: "draft",
      },
    ];

    // Act
    const summaries = summariseDays(entries);

    // Assert
    expect(summaries.get("2026-08-05")?.isFullyBilled).toBe(false);
  });

  test("returns an empty map for no entries", () => {
    // Act
    const summaries = summariseDays([]);

    // Assert
    expect(summaries.size).toBe(0);
  });
});
