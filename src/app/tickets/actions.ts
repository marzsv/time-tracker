"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { type ActionState, failed, succeeded } from "@/server/action-result";
import { createTicket, deleteTicket, updateTicket } from "@/server/tickets";

export async function createTicketAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const jiraKey = String(formData.get("jiraKey") ?? "").trim();

  try {
    await createTicket(prisma, {
      epicId: String(formData.get("epicId") ?? ""),
      title: String(formData.get("title") ?? ""),
      jiraKey: jiraKey === "" ? null : jiraKey,
      status: null,
    });
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath("/tickets");

  return succeeded(previous);
}

export async function updateTicketAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const jiraKey = String(formData.get("jiraKey") ?? "").trim();

  try {
    await updateTicket(prisma, String(formData.get("ticketId") ?? ""), {
      epicId: String(formData.get("epicId") ?? ""),
      title: String(formData.get("title") ?? ""),
      jiraKey: jiraKey === "" ? null : jiraKey,
    });
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath("/tickets");

  return succeeded(previous);
}

export async function deleteTicketAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await deleteTicket(prisma, String(formData.get("ticketId") ?? ""));
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath("/tickets");

  return succeeded(previous);
}
