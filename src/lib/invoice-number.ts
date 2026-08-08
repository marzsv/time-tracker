import { INVOICE_NUMBER_DIGITS, INVOICE_NUMBER_PREFIX } from "@/lib/constants";

/** Formats a sequence into the correlative shown on the document (10 -> "INV-00010"). */
export function formatInvoiceNumber(sequence: number): string {
  const digits = String(sequence).padStart(INVOICE_NUMBER_DIGITS, "0");

  return `${INVOICE_NUMBER_PREFIX}${digits}`;
}
