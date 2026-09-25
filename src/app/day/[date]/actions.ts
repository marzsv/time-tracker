"use server";

import { revalidatePath } from "next/cache";
import { parseCalendarDate } from "@/lib/calendar";
import {
  readProposedEntries,
  uniqueTicketCreations,
} from "@/lib/day-log-form";
import { hoursToMinutes } from "@/lib/duration";
import { prisma } from "@/lib/prisma";
import { type ActionState, failed, succeeded } from "@/server/action-result";
import {
  copyEntriesFromPreviousDay,
  createEntries,
  createEntry,
  deleteEntry,
  updateEntry,
} from "@/server/entries";
import { createTicket } from "@/server/tickets";

function readEntryForm(formData: FormData) {
  const hours = Number(formData.get("hours"));
  const longDescription = String(formData.get("longDescription") ?? "").trim();

  return {
    date: parseCalendarDate(String(formData.get("date"))),
    ticketId: String(formData.get("ticketId") ?? ""),
    minutes: hoursToMinutes(hours),
    shortDescription: String(formData.get("shortDescription") ?? ""),
    longDescription: longDescription === "" ? null : longDescription,
  };
}

export async function addEntryAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const date = String(formData.get("date"));

  try {
    await createEntry(prisma, readEntryForm(formData));
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath(`/day/${date}`);

  return succeeded(previous);
}

export async function updateEntryAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const date = String(formData.get("date"));

  try {
    await updateEntry(prisma, String(formData.get("entryId")), readEntryForm(formData));
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath(`/day/${date}`);

  return succeeded(previous);
}

export async function copyPreviousDayAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const date = String(formData.get("date"));

  try {
    await copyEntriesFromPreviousDay(prisma, parseCalendarDate(date));
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath(`/day/${date}`);

  return succeeded(previous);
}

export async function deleteEntryAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const date = String(formData.get("date"));

  try {
    await deleteEntry(prisma, String(formData.get("entryId")));
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath(`/day/${date}`);

  return succeeded(previous);
}

/**
 * Saves a whole reviewed day at once, creating the tickets the note named but
 * the catalog did not have yet.
 *
 * Tickets and entries share one transaction: a batch that fails partway would
 * otherwise leave tickets behind that nothing logs against. A key repeated
 * across rows creates a single ticket, since `jiraKey` is unique.
 */
export async function createEntriesAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const date = String(formData.get("date"));
  const rows = readProposedEntries(formData);

  try {
    const entryDate = parseCalendarDate(date);

    await prisma.$transaction(async (tx) => {
      const createdTicketIds = new Map<string, string>();

      for (const creation of uniqueTicketCreations(rows)) {
        const ticket = await createTicket(tx, {
          epicId: creation.epicId,
          title: creation.title,
          jiraKey: creation.jiraKey,
        });

        createdTicketIds.set(creation.jiraKey, ticket.id);
      }

      await createEntries(
        tx,
        rows.map((row) => ({
          ticketId: row.newTicket
            ? (createdTicketIds.get(row.newTicket.jiraKey) ?? "")
            : row.ticketId,
          date: entryDate,
          minutes: hoursToMinutes(row.hours),
          shortDescription: row.shortDescription,
          longDescription: row.longDescription,
        })),
      );
    });
  } catch (error) {
    return failed(previous, error);
  }

  revalidatePath(`/day/${date}`);

  return succeeded(previous);
}
