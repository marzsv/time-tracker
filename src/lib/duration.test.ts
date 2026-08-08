import { describe, expect, test } from "vitest";
import { formatHours, hoursToMinutes, minutesToHours } from "@/lib/duration";

describe("minutesToHours", () => {
  test("converts a full working day", () => {
    // Arrange
    const minutes = 480;

    // Act
    const hours = minutesToHours(minutes);

    // Assert
    expect(hours).toBe(8);
  });
});

describe("hoursToMinutes", () => {
  test("converts fractional hours", () => {
    // Arrange
    const hours = 7.5;

    // Act
    const minutes = hoursToMinutes(hours);

    // Assert
    expect(minutes).toBe(450);
  });

  test("rounds to whole minutes", () => {
    // Arrange
    const hours = 1 / 3;

    // Act
    const minutes = hoursToMinutes(hours);

    // Assert
    expect(minutes).toBe(20);
  });
});

describe("formatHours", () => {
  test("drops decimals on whole hours", () => {
    // Arrange
    const minutes = 480;

    // Act
    const formatted = formatHours(minutes);

    // Assert
    expect(formatted).toBe("8");
  });

  test("keeps a single decimal on half hours", () => {
    // Arrange
    const minutes = 450;

    // Act
    const formatted = formatHours(minutes);

    // Assert
    expect(formatted).toBe("7.5");
  });

  test("caps the decimals on durations that do not divide evenly", () => {
    // Arrange
    const minutes = 440;

    // Act
    const formatted = formatHours(minutes);

    // Assert
    expect(formatted).toBe("7.33");
  });
});
