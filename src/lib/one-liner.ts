import { SHORT_DESCRIPTION_MAX_LENGTH } from "@/lib/constants";

/**
 * Length asked of the model, below the hard interface limit so a slightly long
 * sentence still fits `SHORT_DESCRIPTION_MAX_LENGTH` without being cut mid-word.
 */
export const ONE_LINER_TARGET_LENGTH = 180;

/** Escapes a literal so it can be embedded in a RegExp. */
const REGEXP_SPECIALS = /[.*+?^${}()|[\]\\]/g;

/**
 * Keeps a one-liner usable as a short description: the interface caps that
 * field, so an overlong sentence is cut at the last word that still fits.
 */
export function clampOneLiner(text: string): string {
  if (text.length <= SHORT_DESCRIPTION_MAX_LENGTH) {
    return text;
  }

  const cut = text.slice(0, SHORT_DESCRIPTION_MAX_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");

  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd();
}

/**
 * Guarantees the one-liner opens with the ticket key. The model is told not to
 * write the key, but prompt instructions are probabilistic: the code owns the
 * format. A key the model wrote anyway is stripped first so it never doubles.
 */
export function referenceTicketKey(
  oneLiner: string,
  key: string | null,
): string {
  const trimmedKey = key?.trim();

  if (!trimmedKey) {
    return oneLiner;
  }

  const escapedKey = trimmedKey.replace(REGEXP_SPECIALS, "\\$&");
  const leadingKey = new RegExp(`^\\s*${escapedKey}\\s*[:·—-]*\\s*`, "i");
  const sentence = oneLiner.replace(leadingKey, "");

  if (sentence === "") {
    return trimmedKey;
  }

  return `${trimmedKey}: ${sentence}`;
}

/**
 * The finished short description for an entry: the model's sentence, opened by
 * the ticket key and cut to the field's limit. Both drafting surfaces go
 * through here, so a one-liner reads the same whichever one produced it.
 */
export function buildOneLiner(sentence: string, key: string | null): string {
  return clampOneLiner(referenceTicketKey(sentence.trim(), key));
}
