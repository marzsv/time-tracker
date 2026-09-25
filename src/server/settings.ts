import { z } from "zod";
import { DEFAULT_WORKS_WEEKENDS, SINGLETON_ID } from "@/lib/constants";
import type { Db } from "@/server/db";

export const settingsInputSchema = z.object({
  worksWeekends: z.boolean(),
  defaultProjectId: z.string().trim().min(1).nullable().default(null),
});

export type SettingsInput = z.input<typeof settingsInputSchema>;

/** The preferences the interface reads, independent of how they are stored. */
export interface Settings {
  worksWeekends: boolean;
  /**
   * Project the day-log composer charges general work to when the note names
   * no brand. Null until it is chosen, and the composer then asks instead of
   * guessing which brand the work belonged to.
   */
  defaultProjectId: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  worksWeekends: DEFAULT_WORKS_WEEKENDS,
  defaultProjectId: null,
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

  return toSettings(stored);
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

  return toSettings(stored);
}

function toSettings(stored: {
  worksWeekends: boolean;
  defaultProjectId: string | null;
}): Settings {
  return {
    worksWeekends: stored.worksWeekends,
    defaultProjectId: stored.defaultProjectId,
  };
}
