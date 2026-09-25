import { z } from "zod";
import { MAX_PAYMENT_LAG_MONTHS, MIN_PAYMENT_LAG_MONTHS } from "@/lib/constants";
import type { Db } from "@/server/db";
import { DomainError } from "@/server/errors";

/** ISO 4217 codes are three letters: USD, EUR. */
const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

/**
 * Everything on the client is commercial terms or appears on the invoice PDF,
 * so nothing is optional. The rate travels in cents, like it is stored.
 */
export const clientInputSchema = z.object({
  name: z.string().trim().min(1, "El nombre del cliente es obligatorio."),
  addressLines: z.string().trim().min(1, "La dirección es obligatoria."),
  city: z.string().trim().min(1, "La ciudad es obligatoria."),
  country: z.string().trim().min(1, "El país es obligatorio."),
  taxId: z.string().trim().min(1, "El identificador fiscal es obligatorio."),
  hourlyRateCents: z
    .number("La tarifa debe ser un número.")
    .int()
    .positive("La tarifa debe ser mayor que cero."),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(CURRENCY_CODE_PATTERN, "La moneda debe ser un código de 3 letras."),
  paymentLagMonths: z
    .number("El desfase de cobro debe ser un número de meses.")
    .int("El desfase de cobro debe ser un número entero de meses.")
    .min(MIN_PAYMENT_LAG_MONTHS, "El desfase de cobro no puede ser negativo.")
    .max(
      MAX_PAYMENT_LAG_MONTHS,
      `El desfase de cobro no puede superar ${MAX_PAYMENT_LAG_MONTHS} meses.`,
    ),
});

export type ClientInput = z.input<typeof clientInputSchema>;

/**
 * v1 bills a single client, so the interface never asks which one. This is the
 * one place that assumption lives.
 *
 * Null while the database has not been seeded; callers that cannot carry on
 * without a client use `getDefaultClient` instead.
 */
export async function findDefaultClient(db: Db) {
  return db.client.findFirst({ orderBy: { createdAt: "asc" } });
}

/** The client every invoice belongs to. Throws when there is none. */
export async function getDefaultClient(db: Db) {
  const client = await findDefaultClient(db);

  if (!client) {
    throw new DomainError(
      "CLIENT_NOT_FOUND",
      "There is no client configured. Run the seed.",
    );
  }

  return client;
}

/**
 * Creates the single client or updates it in place. Issued invoices are not
 * touched: they froze their rate on issue, and the payment month is derived at
 * display time, so changing the terms here only affects what comes next.
 */
export async function saveDefaultClient(db: Db, input: ClientInput) {
  const data = clientInputSchema.parse(input);
  const existing = await findDefaultClient(db);

  if (!existing) {
    return db.client.create({ data });
  }

  return db.client.update({ where: { id: existing.id }, data });
}
