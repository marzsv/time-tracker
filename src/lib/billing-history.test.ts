import { describe, expect, test } from "vitest";
import {
  type BillingHistoryInvoice,
  buildBillingHistory,
} from "@/lib/billing-history";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";

const ONE_DAY_CENTS = 24000;

function invoiceFor(
  year: number,
  month: number,
  totalCents: number,
  status: string = "issued",
): BillingHistoryInvoice {
  return {
    periodYear: year,
    periodMonth: month,
    totalMinutes: DEFAULT_ENTRY_MINUTES,
    totalCents,
    status,
  };
}

describe("buildBillingHistory", () => {
  test("returns an empty history when there are no invoices", () => {
    // Arrange
    const invoices: BillingHistoryInvoice[] = [];

    // Act
    const history = buildBillingHistory(invoices);

    // Assert
    expect(history.months).toHaveLength(0);
    expect(history.averageIssuedCents).toBeNull();
    expect(history.billedMonthCount).toBe(0);
  });

  test("orders the timeline chronologically whatever the input order", () => {
    // Arrange: newest first, the order the listing query returns.
    const invoices = [
      invoiceFor(2026, 8, ONE_DAY_CENTS),
      invoiceFor(2026, 6, ONE_DAY_CENTS),
    ];

    // Act
    const history = buildBillingHistory(invoices);

    // Assert
    expect(history.months.map((month) => month.key)).toEqual([
      "2026-6",
      "2026-7",
      "2026-8",
    ]);
  });

  test("materialises a skipped month as an empty slot", () => {
    // Arrange
    const invoices = [
      invoiceFor(2026, 6, ONE_DAY_CENTS),
      invoiceFor(2026, 8, ONE_DAY_CENTS),
    ];

    // Act
    const history = buildBillingHistory(invoices);

    // Assert
    const gap = history.months[1];
    expect(gap.status).toBeNull();
    expect(gap.totalCents).toBe(0);
    expect(history.billedMonthCount).toBe(2);
  });

  test("drops voided invoices from the timeline", () => {
    // Arrange
    const invoices = [
      invoiceFor(2026, 7, ONE_DAY_CENTS),
      invoiceFor(2026, 8, ONE_DAY_CENTS, "void"),
    ];

    // Act
    const history = buildBillingHistory(invoices);

    // Assert: the void month is not even a slot — the run ends before it.
    expect(history.months).toHaveLength(1);
    expect(history.billedMonthCount).toBe(1);
  });

  test("averages the issued invoices only", () => {
    // Arrange
    const invoices = [
      invoiceFor(2026, 6, 2 * ONE_DAY_CENTS),
      invoiceFor(2026, 7, 4 * ONE_DAY_CENTS),
      invoiceFor(2026, 8, ONE_DAY_CENTS, "draft"),
    ];

    // Act
    const history = buildBillingHistory(invoices);

    // Assert
    expect(history.averageIssuedCents).toBe(3 * ONE_DAY_CENTS);
  });

  test("reports a null average while everything is still a draft", () => {
    // Arrange
    const invoices = [
      invoiceFor(2026, 7, ONE_DAY_CENTS, "draft"),
      invoiceFor(2026, 8, ONE_DAY_CENTS, "draft"),
    ];

    // Act
    const history = buildBillingHistory(invoices);

    // Assert
    expect(history.averageIssuedCents).toBeNull();
  });

  test("the year rides on the first label and on every January", () => {
    // Arrange
    const invoices = [
      invoiceFor(2025, 12, ONE_DAY_CENTS),
      invoiceFor(2026, 1, ONE_DAY_CENTS),
      invoiceFor(2026, 2, ONE_DAY_CENTS),
    ];

    // Act
    const history = buildBillingHistory(invoices);

    // Assert
    expect(history.months[0].axisLabel).toBe("dic 25");
    expect(history.months[1].axisLabel).toBe("ene 26");
    expect(history.months[2].axisLabel).toBe("feb");
  });
});
