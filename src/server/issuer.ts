import { z } from "zod";
import { SINGLETON_ID } from "@/lib/constants";
import type { Db } from "@/server/db";

/** Every field appears on the invoice PDF, so none of them is optional. */
export const issuerInputSchema = z.object({
  name: z.string().trim().min(1),
  addressLine: z.string().trim().min(1),
  postalCode: z.string().trim().min(1),
  city: z.string().trim().min(1),
  state: z.string().trim().min(1),
  country: z.string().trim().min(1),
  email: z.email(),
  phone: z.string().trim().min(1),
});

export type IssuerInput = z.input<typeof issuerInputSchema>;

/** The single issuer, or null while it has not been configured yet. */
export async function getIssuer(db: Db) {
  return db.issuer.findUnique({ where: { id: SINGLETON_ID } });
}

/**
 * Creates or updates the single issuer row. The id is fixed so saving twice
 * can never produce a second issuer.
 */
export async function saveIssuer(db: Db, input: IssuerInput) {
  const data = issuerInputSchema.parse(input);

  return db.issuer.upsert({
    where: { id: SINGLETON_ID },
    update: data,
    create: { ...data, id: SINGLETON_ID },
  });
}
