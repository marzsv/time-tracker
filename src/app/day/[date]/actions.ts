"use server";

import { revalidatePath } from "next/cache";
import { parseCalendarDate } from "@/lib/calendar";
import { hoursToMinutes } from "@/lib/duration";
import { prisma } from "@/lib/prisma";
import { type ActionState, failed, succeeded } from "@/server/action-result";
import {
  copyEntriesFromPreviousDay,
  createEntry,
  deleteEntry,
  updateEntry,
} from "@/server/entries";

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
