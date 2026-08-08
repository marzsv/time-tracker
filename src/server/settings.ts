import { z } from "zod";
import { DEFAULT_WORKS_WEEKENDS, SINGLETON_ID } from "@/lib/constants";
import type { Db } from "@/server/db";

export const settingsInputSchema = z.object({
  worksWeekends: z.boolean(),
});

export type SettingsInput = z.input<typeof settingsInputSchema>;

/** The preferences the interface reads, independent of how they are stored. */
export interface Settings {
  worksWeekends: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  worksWeekends: DEFAULT_WORKS_WEEKENDS,
};

/**
 * The single settings row, falling back to the defaults while none exists. A
 * database that has never visited the settings page behaves as configured out
 * of the box instead of forcing a first save.
 */
export async function getSettings(db: Db): Promise<Settings> {
  const stored = await db.settings.findUnique({ where: { id: SINGLETON_ID } });

  if (!stored) {
    return DEFAULT_SETTINGS;
  }

  return { worksWeekends: stored.worksWeekends };
}

/**
 * Creates or updates the single settings row. The id is fixed so saving twice
 * can never produce a second row.
 */
export async function saveSettings(
  db: Db,
  input: SettingsInput,
): Promise<Settings> {
  const data = settingsInputSchema.parse(input);

  const stored = await db.settings.upsert({
    where: { id: SINGLETON_ID },
    update: data,
    create: { ...data, id: SINGLETON_ID },
  });

  return { worksWeekends: stored.worksWeekends };
}
