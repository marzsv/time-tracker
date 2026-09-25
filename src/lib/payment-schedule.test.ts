import { describe, expect, test } from "vitest";
import {
  describePaymentLag,
  formatPaymentMonth,
  paymentMonthOf,
} from "@/lib/payment-schedule";

const AUGUST_2026_YEAR = 2026;
const AUGUST_2026_MONTH = 8;
const DECEMBER = 12;
const JANUARY = 1;

const SAME_MONTH = 0;
const ONE_MONTH_LATER = 1;
const THREE_MONTHS_LATER = 3;

describe("paymentMonthOf", () => {
  test("pays the same month while there is no lag", () => {
    // Act
    const payment = paymentMonthOf(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      SAME_MONTH,
    );

    // Assert
    expect(payment).toMatchObject({ year: 2026, month: 8, label: "Aug 2026" });
  });

  test("pays August's work in September with a one-month lag", () => {
    // Act
    const payment = paymentMonthOf(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      ONE_MONTH_LATER,
    );

    // Assert
    expect(payment).toMatchObject({ year: 2026, month: 9, label: "Sep 2026" });
  });

  test("rolls into the next year when the lag crosses December", () => {
    // Act
    const payment = paymentMonthOf(AUGUST_2026_YEAR, DECEMBER, ONE_MONTH_LATER);

    // Assert
    expect(payment).toMatchObject({ year: 2027, month: JANUARY });
  });

  test("covers a whole calendar month, like any billing period", () => {
    // Act
    const payment = paymentMonthOf(
      AUGUST_2026_YEAR,
      AUGUST_2026_MONTH,
      THREE_MONTHS_LATER,
    );

    // Assert
    expect(payment.start.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(payment.end.toISOString()).toBe("2026-11-30T00:00:00.000Z");
  });
});

describe("formatPaymentMonth", () => {
  test("names the payment month in Spanish", () => {
    // Act & Assert
    expect(
      formatPaymentMonth(AUGUST_2026_YEAR, AUGUST_2026_MONTH, ONE_MONTH_LATER),
    ).toBe("Septiembre de 2026");
  });
});

describe("describePaymentLag", () => {
  test("reads as a sentence fragment for each size of lag", () => {
    // Act & Assert
    expect(describePaymentLag(SAME_MONTH)).toBe("el mismo mes");
    expect(describePaymentLag(ONE_MONTH_LATER)).toBe("un mes después");
    expect(describePaymentLag(THREE_MONTHS_LATER)).toBe("3 meses después");
  });
});
