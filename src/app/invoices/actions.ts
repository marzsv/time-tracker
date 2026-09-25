"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseCalendarDate, todayCalendarDate } from "@/lib/calendar";
import { prisma } from "@/lib/prisma";
import {
  type ActionState,
  failed,
  succeeded,
  toActionError,
} from "@/server/action-result";
import { getDefaultClient } from "@/server/client";
import {
  createInvoiceDraft,
  deleteInvoiceDraft,
  type InvoiceMonthPreview,
  issueInvoice,
  voidInvoice,
  previewInvoiceMonth,
} from "@/server/invoices";

/**
 * Called directly (not through a form) whenever the user changes the month or
 * year, so the form can show what the draft would bill before creating it.
 */
export async function previewInvoiceMonthAction(
  year: number,
  month: number,
): Promise<{ error: string | null; preview: InvoiceMonthPreview | null }> {
  try {
    const client = await getDefaultClient(prisma);

    return {
      error: null,
      preview: await previewInvoiceMonth(prisma, client.id, year, month),
    };
  } catch (error) {
    return { error: toActionError(error), preview: null };
  }
}

export async function createInvoiceDraftAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const purchaseOrder = String(formData.get("purchaseOrder") ?? "").trim();
  let invoiceId: string;

  try {
    const client = await getDefaultClient(prisma);
    const invoice = await createInvoiceDraft(prisma, {
      clientId: client.id,
      year: Number(formData.get("year")),
      month: Number(formData.get("month")),
      purchaseOrder: purchaseOrder === "" ? null : purchaseOrder,
    });
    invoiceId = invoice.id;
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath("/invoices");
  redirect(`/invoices/${invoiceId}`);
}

export async function issueInvoiceAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const invoiceId = String(formData.get("invoiceId") ?? "");

  try {
    await issueInvoice(
      prisma,
      invoiceId,
      parseCalendarDate(String(formData.get("issuedAt"))),
    );
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");

  return succeeded(previous);
}

export async function deleteInvoiceDraftAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await deleteInvoiceDraft(prisma, String(formData.get("invoiceId") ?? ""));
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath("/invoices");
  redirect("/invoices");
}

export async function voidInvoiceAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const invoiceId = String(formData.get("invoiceId") ?? "");

  try {
    await voidInvoice(
      prisma,
      invoiceId,
      String(formData.get("reason") ?? ""),
      todayCalendarDate(),
    );
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/invoices");

  return succeeded(previous);
}
