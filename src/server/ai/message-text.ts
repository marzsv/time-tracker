import type Anthropic from "@anthropic-ai/sdk";

/** Reads the text blocks of a response, skipping thinking blocks. */
export function extractMessageText(message: Anthropic.Message): string {
  return message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
}
