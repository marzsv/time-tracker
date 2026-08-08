"use server";

import { toActionError } from "@/server/action-result";
import {
  createTextEnhancer,
  type EnhancementMode,
} from "@/server/ai/text-enhancer";

export interface EnhanceResult {
  error: string | null;
  suggestion: string | null;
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
    return {
      error:
        "Falta ANTHROPIC_API_KEY en el archivo .env para usar la mejora con IA.",
      suggestion: null,
    };
  }

  try {
    return { error: null, suggestion: await enhancer.enhance(text, mode) };
  } catch (error) {
    return { error: toActionError(error), suggestion: null };
  }
}
