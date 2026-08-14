import { describe, expect, test } from "vitest";
import {
  buildSuggestedQuestions,
  DEFAULT_SUGGESTED_QUESTIONS,
  SUGGESTED_QUESTIONS_COUNT,
  SUGGESTION_LOOKBACK_DAYS,
  suggestionLookbackStart,
  type SuggestionEntry,
} from "@/lib/suggested-questions";

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

function buildEntry(overrides: Partial<SuggestionEntry> = {}): SuggestionEntry {
  return {
    date: new Date("2026-08-10T00:00:00.000Z"),
    minutes: 240,
    project: "cnet",
    ticketLabel: "CNG-42",
    ...overrides,
  };
}

describe("buildSuggestedQuestions", () => {
  test("asks about the most recent ticket and the busiest project", () => {
    // Arrange
    const entries = [
      buildEntry({
        date: new Date("2026-08-08T00:00:00.000Z"),
        minutes: 480,
        project: "zdnet",
        ticketLabel: "ZDN-7",
      }),
      buildEntry({
        date: new Date("2026-08-10T00:00:00.000Z"),
        minutes: 120,
        project: "cnet",
        ticketLabel: "CNG-42",
      }),
    ];

    // Act
    const questions = buildSuggestedQuestions(entries);

    // Assert
    expect(questions).toEqual([
      "¿En qué quedó CNG-42?",
      "¿Cuántas horas llevo en zdnet este mes?",
      DEFAULT_SUGGESTED_QUESTIONS[0],
    ]);
  });

  test("falls back to the fixed defaults on an empty log", () => {
    // Arrange & Act
    const questions = buildSuggestedQuestions([]);

    // Assert
    expect(questions).toEqual([...DEFAULT_SUGGESTED_QUESTIONS]);
  });

  test("always offers exactly the configured number of chips", () => {
    // Arrange & Act & Assert
    expect(buildSuggestedQuestions([])).toHaveLength(SUGGESTED_QUESTIONS_COUNT);
    expect(buildSuggestedQuestions([buildEntry()])).toHaveLength(
      SUGGESTED_QUESTIONS_COUNT,
    );
  });

  test("breaks a same-day tie in favour of the entry logged later", () => {
    // Arrange: same date, so the later entry in the list is the newer one.
    const entries = [
      buildEntry({ ticketLabel: "CNG-1" }),
      buildEntry({ ticketLabel: "CNG-2" }),
    ];

    // Act & Assert
    expect(buildSuggestedQuestions(entries)[0]).toBe("¿En qué quedó CNG-2?");
  });
});

describe("suggestionLookbackStart", () => {
  test("reaches the configured number of days back", () => {
    // Arrange
    const today = new Date("2026-08-14T00:00:00.000Z");

    // Act
    const start = suggestionLookbackStart(today);

    // Assert
    const elapsedDays =
      (today.getTime() - start.getTime()) / MILLISECONDS_PER_DAY;
    expect(elapsedDays).toBe(SUGGESTION_LOOKBACK_DAYS);
  });
});
