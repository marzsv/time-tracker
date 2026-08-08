import type { ImportPreview, ImportResult } from "@/server/jira-import";

/**
 * State shared by the import wizard and its server actions.
 *
 * It lives outside `actions.ts` on purpose: a module marked `"use server"` may
 * only export async functions, so exporting the initial-state constant from
 * there fails at runtime the moment an action is invoked.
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
