import { describe, expect, test } from "vitest";
import type { CashMonth } from "@/lib/cash-forecast";
import { describeCashMonth } from "@/lib/cash-month-copy";

const BASE: CashMonth = {
  year: 2026,
  month: 9,
  label: "Septiembre de 2026",
  shortLabel: "sep",
  workYear: 2026,
  workMonth: 8,
  workLabel: "Agosto de 2026",
  source: "forecast",
  invoiceNumber: null,
  minutes: 168 * 60,
  loggedMinutes: 0,
  remainingWorkingDays: 0,
  cents: 504000,
};

describe("describeCashMonth", () => {
  test("names the invoice behind a billed month", () => {
    // Act & Assert
    expect(
      describeCashMonth({
        ...BASE,
        source: "invoice",
        invoiceNumber: "INV-00012",
        minutes: 160 * 60,
      }),
    ).toBe("Agosto de 2026 · INV-00012 · 160 h");
  });

  test("says a draft is still a draft", () => {
    // Act & Assert
    expect(describeCashMonth({ ...BASE, source: "invoice" })).toContain(
      "invoice en borrador",
    );
  });

  test("flags an unbilled month", () => {
    // Act & Assert
    expect(describeCashMonth({ ...BASE, source: "logged" })).toBe(
      "Agosto de 2026 · 168 h registradas, sin invoice",
    );
  });

  test("splits the month in progress into diary and days ahead", () => {
    // Act & Assert
    expect(
      describeCashMonth({
        ...BASE,
        source: "in-progress",
        loggedMinutes: 152 * 60,
        remainingWorkingDays: 2,
      }),
    ).toBe("Agosto de 2026 en curso · 152 h registradas + 2 días por trabajar");
    expect(
      describeCashMonth({
        ...BASE,
        source: "in-progress",
        loggedMinutes: 152 * 60,
        remainingWorkingDays: 1,
      }),
    ).toContain("+ 1 día por trabajar");
  });

  test("reads a future month as a forecast", () => {
    // Act & Assert
    expect(describeCashMonth(BASE)).toBe("Agosto de 2026 · 168 h previstas");
  });
});
