"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { unitsToCents } from "@/lib/money";
import { type ActionState, failed, succeeded } from "@/server/action-result";
import { saveDefaultClient } from "@/server/client";

export async function saveClientAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await saveDefaultClient(prisma, {
      name: String(formData.get("name") ?? ""),
      addressLines: String(formData.get("addressLines") ?? ""),
      city: String(formData.get("city") ?? ""),
      country: String(formData.get("country") ?? ""),
      taxId: String(formData.get("taxId") ?? ""),
      // The form asks for the rate in dollars; the domain stores cents.
      hourlyRateCents: unitsToCents(Number(formData.get("hourlyRate"))),
      currency: String(formData.get("currency") ?? ""),
      paymentLagMonths: Number(formData.get("paymentLagMonths")),
    });
  } catch (error) {
    return failed(previous, error);
  }

  // The rate and the payment lag are derived into every money view, none of
  // which stores the result, so each cached page has to be rebuilt.
  revalidatePath("/client");
  revalidatePath("/forecast");
  revalidatePath("/invoices");
  revalidatePath("/invoices/[id]", "page");
  revalidatePath("/day/[date]", "page");

  return succeeded(previous);
}
