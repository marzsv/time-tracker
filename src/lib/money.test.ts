import { describe, expect, test } from "vitest";
import {
  calculateAmountCents,
  centsToUnits,
  formatCents,
  formatCentsCompact,
  unitsToCents,
} from "@/lib/money";

const HOURLY_RATE_CENTS = 3000;
const MINUTES_IN_MARCH_2025 = 10_080;
const EXPECTED_MARCH_2025_CENTS = 504_000;

describe("centsToUnits", () => {
  test("converts minor units into major units", () => {
    // Arrange
    const cents = 3000;

    // Act
    const units = centsToUnits(cents);

    // Assert
    expect(units).toBe(30);
  });
});

describe("unitsToCents", () => {
  test("converts major units into minor units", () => {
    // Arrange
    const units = 30.5;

    // Act
    const cents = unitsToCents(units);

    // Assert
    expect(cents).toBe(3050);
  });

  test("rounds instead of truncating floating point noise", () => {
    // Arrange
    const units = 0.1 + 0.2;

    // Act
    const cents = unitsToCents(units);

    // Assert
    expect(cents).toBe(30);
  });
});

describe("formatCents", () => {
  test("formats with a thousands separator and two decimals", () => {
    // Arrange
    const cents = EXPECTED_MARCH_2025_CENTS;

    // Act
    const formatted = formatCents(cents, "USD");

    // Assert
    expect(formatted).toBe("$5,040.00");
  });
});

describe("formatCentsCompact", () => {
  test("drops the minor unit but keeps the thousands separator", () => {
    // Arrange
    const cents = EXPECTED_MARCH_2025_CENTS;

    // Act
    const formatted = formatCentsCompact(cents, "USD");

    // Assert
    expect(formatted).toBe("$5,040");
  });

  test("rounds to the nearest unit rather than truncating", () => {
    // Arrange: $5,040.60
    const cents = EXPECTED_MARCH_2025_CENTS + 60;

    // Act
    const formatted = formatCentsCompact(cents, "USD");

    // Assert
    expect(formatted).toBe("$5,041");
  });
});

describe("calculateAmountCents", () => {
  test("reproduces the reference invoice: 168 hours at $30 is $5,040", () => {
    // Arrange
    const minutes = MINUTES_IN_MARCH_2025;

    // Act
    const amount = calculateAmountCents(minutes, HOURLY_RATE_CENTS);

    // Assert
    expect(amount).toBe(EXPECTED_MARCH_2025_CENTS);
  });

  test("handles partial hours without losing cents", () => {
    // Arrange
    const halfHour = 30;

    // Act
    const amount = calculateAmountCents(halfHour, HOURLY_RATE_CENTS);

    // Assert
    expect(amount).toBe(1500);
  });

  test("summing many entries matches billing the total at once", () => {
    // Arrange
    const dailyMinutes = Array.from({ length: 21 }, () => 480);

    // Act
    const perEntry = dailyMinutes.reduce(
      (total, minutes) => total + calculateAmountCents(minutes, HOURLY_RATE_CENTS),
      0,
    );
    const allAtOnce = calculateAmountCents(
      dailyMinutes.reduce((total, minutes) => total + minutes, 0),
      HOURLY_RATE_CENTS,
    );

    // Assert
    expect(perEntry).toBe(allAtOnce);
    expect(allAtOnce).toBe(EXPECTED_MARCH_2025_CENTS);
  });
});
