"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { type ActionState, failed, succeeded } from "@/server/action-result";
import { saveIssuer } from "@/server/issuer";

export async function saveIssuerAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await saveIssuer(prisma, {
      name: String(formData.get("name") ?? ""),
      addressLine: String(formData.get("addressLine") ?? ""),
      postalCode: String(formData.get("postalCode") ?? ""),
      city: String(formData.get("city") ?? ""),
      state: String(formData.get("state") ?? ""),
      country: String(formData.get("country") ?? ""),
      email: String(formData.get("email") ?? ""),
      phone: String(formData.get("phone") ?? ""),
    });
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath("/issuer");

  return succeeded(previous);
}
