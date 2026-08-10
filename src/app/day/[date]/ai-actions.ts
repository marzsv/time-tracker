"use server";

import { toActionError } from "@/server/action-result";
import {
  createEntryDraftGenerator,
  type EntryDraft,
  type TicketRef,
} from "@/server/ai/entry-draft";
import {
  createTextEnhancer,
  type EnhancementMode,
} from "@/server/ai/text-enhancer";

const MISSING_KEY_ERROR =
  "Falta ANTHROPIC_API_KEY en el archivo .env para usar la mejora con IA.";

export interface EnhanceResult {
  error: string | null;
  suggestion: string | null;
}

export interface DraftEntryResult {
  error: string | null;
  draft: EntryDraft | null;
}

/**
 * Returns a rewritten version of the text. It never writes anything: the
 * interface shows the suggestion next to the original and the user decides.
 */
export async function enhanceDescriptionAction(
  text: string,
  mode: EnhancementMode,
): Promise<EnhanceResult> {
  const enhancer = createTextEnhancer();

  if (!enhancer) {
    return { error: MISSING_KEY_ERROR, suggestion: null };
  }

  try {
    return { error: null, suggestion: await enhancer.enhance(text, mode) };
  } catch (error) {
    return { error: toActionError(error), suggestion: null };
  }
}

/**
 * Drafts the two entry texts from a rough note: a formal description for the
 * long field and a one-liner for the short field and the employer's system.
 * It never writes anything: the form shows the draft and the user decides.
 */
export async function draftEntryAction(
  text: string,
  ticket: TicketRef | null,
): Promise<DraftEntryResult> {
  const generator = createEntryDraftGenerator();

  if (!generator) {
    return { error: MISSING_KEY_ERROR, draft: null };
  }

  try {
    return { error: null, draft: await generator.draft(text, ticket) };
  } catch (error) {
    return { error: toActionError(error), draft: null };
  }
}
