import type { InvoiceStatus } from "@/lib/constants";

/** How each stored invoice status reads in the interface. */
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: "Borrador",
  issued: "Emitida",
  void: "Anulada",
};
