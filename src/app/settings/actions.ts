"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { type ActionState, failed, succeeded } from "@/server/action-result";
import { saveSettings } from "@/server/settings";

/** An unchecked checkbox is absent from the form data, which reads as false. */
const CHECKBOX_ON = "on";

export async function saveSettingsAction(
  previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    await saveSettings(prisma, {
      worksWeekends: formData.get("worksWeekends") === CHECKBOX_ON,
    });
  } catch (error) {
    return failed(previous, error);
  }

  // The working week drives the day view, so its cached pages are stale too.
  revalidatePath("/settings");
  revalidatePath("/day/[date]", "page");

  return succeeded(previous);
}
