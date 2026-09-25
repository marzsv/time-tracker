/**
 * Codes for the business rules in specs/registro_de_horas_e_invoices.md. The
 * interface branches on these instead of matching error messages.
 */
export const DOMAIN_ERROR_CODES = [
  "ENTRY_LOCKED",
  "ENTRY_NOT_FOUND",
  "DAY_LIMIT_EXCEEDED",
  "DAY_NOT_EMPTY",
  "ENTRY_BATCH_SPANS_DAYS",
  "NO_PREVIOUS_DAY",
  "TICKET_NOT_FOUND",
  "TICKET_IN_USE",
  "CLIENT_NOT_FOUND",
  "ISSUER_NOT_CONFIGURED",
  "INVOICE_NOT_FOUND",
  "INVOICE_ALREADY_ISSUED",
  "INVOICE_NOT_ISSUED",
  "INVOICE_VOIDED",
  "VOID_REASON_REQUIRED",
  "MONTH_ALREADY_INVOICED",
  "NO_BILLABLE_ENTRIES",
  "SEQUENCE_NOT_INITIALISED",
  "SEQUENCE_WOULD_REUSE",
  "SEQUENCE_INVALID",
  "IMPORT_INVALID_XML",
  "AI_REQUEST_FAILED",
  "NO_TASKS_EXTRACTED",
  "GENERAL_WORK_TICKET_NOT_FOUND",
] as const;

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number];

/** An expected failure caused by a business rule, not by a bug. */
export class DomainError extends Error {
  readonly code: DomainErrorCode;

  constructor(code: DomainErrorCode, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
