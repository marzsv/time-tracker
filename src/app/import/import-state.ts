import type { ImportPreview, ImportResult } from "@/server/jira-import";

/** The two stages of the wizard, told apart by a hidden field in each form. */
export const IMPORT_STEPS = ["preview", "apply"] as const;

export type ImportStep = (typeof IMPORT_STEPS)[number];

/**
 * State shared by the import wizard and its server action.
 *
 * It lives outside `actions.ts` on purpose: a module marked `"use server"` may
 * only export async functions, so exporting the initial-state constant from
 * there fails at runtime the moment an action is invoked.
 *
 * `preview` and `result` are mutually exclusive by construction: a finished
 * import clears the preview, which is what takes the review list off the screen.
 */
export interface ImportActionState {
  error: string | null;
  preview: ImportPreview | null;
  result: ImportResult | null;
  /** Names of the files behind the current preview, for the review header. */
  fileNames: string[];
  /** Issues dropped because they appeared in more than one file. */
  duplicateCount: number;
}

export const EMPTY_IMPORT_STATE: ImportActionState = {
  error: null,
  preview: null,
  result: null,
  fileNames: [],
  duplicateCount: 0,
};
