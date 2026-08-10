import Anthropic from "@anthropic-ai/sdk";
import { DomainError } from "@/server/errors";

export const ENHANCEMENT_MODES = ["formalize", "translate", "both"] as const;

export type EnhancementMode = (typeof ENHANCEMENT_MODES)[number];

/** What a rewrite produced, plus the diagnostics used to tune the request. */
export interface EnhancementOutcome {
  text: string;
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Rewrites a work-log description. Kept as an interface so the callers do not
 * depend on Anthropic and the tests can pass a stub.
 */
export interface TextEnhancer {
  enhance(text: string, mode: EnhancementMode): Promise<string>;
}

/**
 * Claude Opus 5 thinks by default. The rewrite is short, so it runs at low
 * effort: disabling thinking outright is the documented cause of stray
 * `<thinking>` tags leaking into the answer.
 */
const MODEL = "claude-opus-5";

/**
 * Thinking tokens count against this budget, so it has to cover the reasoning
 * *and* the rewritten text. A description is at most a few hundred tokens; the
 * headroom exists so a thinking-heavy turn cannot truncate the answer.
 */
const MAX_TOKENS = 4096;

const EFFORT = "low";

const INSTRUCTIONS: Record<EnhancementMode, string> = {
  formalize:
    "Rewrite the text in a more formal, professional register suitable for a client-facing work log. Keep the original language.",
  translate:
    "Translate the text into US English (American spelling). Keep the meaning and the level of detail intact.",
  both: "Translate the text into US English (American spelling) and rewrite it in a formal, professional register suitable for a client-facing work log.",
};

const SYSTEM_PROMPT = [
  "You rewrite short work-log descriptions written by a software consultant.",
  "Never use em dashes or double hyphens; use commas, colons, or separate sentences instead.",
  "Preserve every technical detail, identifier and ticket reference exactly as written.",
  "Do not invent work that is not described, and do not add commentary.",
  "Reply with the rewritten text only, on a single paragraph, with no preamble, quotes or labels.",
].join(" ");

/** Builds the user turn, exposed so the diagnostic script can show it verbatim. */
export function buildEnhancementPrompt(
  text: string,
  mode: EnhancementMode,
): string {
  return `${INSTRUCTIONS[mode]}\n\n${text.trim()}`;
}

/** The request the enhancer sends, for display in the diagnostic script. */
export const ENHANCER_CONFIG = {
  model: MODEL,
  maxTokens: MAX_TOKENS,
  effort: EFFORT,
  systemPrompt: SYSTEM_PROMPT,
} as const;

/** Reads the text blocks of a response, skipping thinking blocks. */
function extractText(message: Anthropic.Message): string {
  return message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

export class AnthropicTextEnhancer implements TextEnhancer {
  constructor(
    private readonly client: Anthropic,
    private readonly model: string = MODEL,
  ) {}

  async enhance(text: string, mode: EnhancementMode): Promise<string> {
    const outcome = await this.enhanceDetailed(text, mode);

    return outcome.text;
  }

  /** Same call as `enhance`, returning the response metadata alongside the text. */
  async enhanceDetailed(
    text: string,
    mode: EnhancementMode,
  ): Promise<EnhancementOutcome> {
    const trimmed = text.trim();

    if (trimmed === "") {
      throw new DomainError("AI_REQUEST_FAILED", "There is no text to rewrite.");
    }

    let message: Anthropic.Message;

    try {
      message = await this.client.messages.create({
        model: this.model,
        max_tokens: MAX_TOKENS,
        output_config: { effort: EFFORT },
        system: SYSTEM_PROMPT,
        messages: [
          { role: "user", content: buildEnhancementPrompt(trimmed, mode) },
        ],
      });
    } catch (error) {
      console.error(error);

      throw new DomainError(
        "AI_REQUEST_FAILED",
        "No se pudo contactar al servicio de IA. El texto original quedó intacto.",
      );
    }

    if (message.stop_reason === "refusal") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "El modelo declinó reescribir este texto.",
      );
    }

    // A truncated answer is not a shorter answer: returning it would silently
    // hand the user half a sentence as if it were the finished rewrite.
    if (message.stop_reason === "max_tokens") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "La respuesta se cortó por límite de tokens. El texto original quedó intacto.",
      );
    }

    const rewritten = extractText(message);

    if (rewritten === "") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "El servicio de IA devolvió una respuesta vacía.",
      );
    }

    return {
      text: rewritten,
      stopReason: message.stop_reason,
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
    };
  }
}

/**
 * Builds the enhancer from the environment. Returns null when no key is set so
 * the feature degrades quietly instead of breaking the rest of the application.
 */
export function createTextEnhancer(): TextEnhancer | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    return null;
  }

  return new AnthropicTextEnhancer(new Anthropic({ apiKey }));
}
