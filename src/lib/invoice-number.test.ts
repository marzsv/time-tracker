import { describe, expect, test } from "vitest";
import { formatInvoiceNumber } from "@/lib/invoice-number";

describe("formatInvoiceNumber", () => {
  test("matches the format of the reference invoice", () => {
    // Arrange
    const sequence = 10;

    // Act
    const number = formatInvoiceNumber(sequence);

    // Assert
    expect(number).toBe("INV-00010");
  });

  test("pads the first invoice", () => {
    // Arrange
    const sequence = 1;

    // Act
    const number = formatInvoiceNumber(sequence);

    // Assert
    expect(number).toBe("INV-00001");
  });

  test("does not truncate once the padding is exceeded", () => {
    // Arrange
    const sequence = 123_456;

    // Act
    const number = formatInvoiceNumber(sequence);

    // Assert
    expect(number).toBe("INV-123456");
  });
});
