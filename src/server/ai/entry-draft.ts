import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { SHORT_DESCRIPTION_MAX_LENGTH } from "@/lib/constants";
import { DomainError } from "@/server/errors";

/** The two texts drafted from one vague description of the day's work. */
export interface EntryDraft {
  /** Fuller professional wording, meant for the entry's long description. */
  formalDescription: string;
  /** Single sentence for the short description and the employer's system. */
  oneLiner: string;
}

/** The ticket the note refers to, as the drafting context needs it. */
export interface TicketRef {
  /** Jira key ("CNG-1683") or null for manual tickets. */
  key: string | null;
  title: string;
}

/**
 * An entry already logged on the same ticket in the days before, sent as
 * context so multi-day work keeps its terminology and does not read as the
 * same day repeated. Context only: the drafted texts must describe the note.
 */
export interface PreviousEntry {
  /** ISO calendar date ("2026-08-11") the earlier entry was logged on. */
  date: string;
  /** The short description already logged, usually a drafted one-liner. */
  oneLiner: string;
  /** The long description, when the earlier entry has one. */
  formalDescription: string | null;
}

/**
 * How many days before the entry's date count as recent work on the ticket.
 * Long enough to bridge a weekend or a holiday; short enough that stale
 * wording from an old stretch on the ticket does not leak into today.
 */
export const PREVIOUS_ENTRIES_LOOKBACK_DAYS = 5;

/**
 * Drafts a work-log entry from a rough note. Kept as an interface so the
 * callers do not depend on Anthropic and the tests can pass a stub.
 */
export interface EntryDraftGenerator {
  draft(
    text: string,
    ticket?: TicketRef | null,
    previousEntries?: PreviousEntry[],
  ): Promise<EntryDraft>;
}

/**
 * Same model choice as the text enhancer: Claude Opus 5 thinks by default, so
 * the request runs at low effort instead of disabling thinking, which is the
 * documented cause of stray `<thinking>` tags leaking into answers.
 */
const MODEL = "claude-opus-5";

/**
 * Thinking tokens count against this budget, so it has to cover the reasoning
 * *and* both drafted texts. The inputs are a few hundred tokens at most; the
 * headroom exists so a thinking-heavy turn cannot truncate the answer.
 */
const MAX_TOKENS = 4096;

const EFFORT = "low";

/**
 * Asked of the model, below the hard UI limit so a slightly long sentence
 * still fits `SHORT_DESCRIPTION_MAX_LENGTH` without being cut mid-word.
 */
const ONE_LINER_TARGET_LENGTH = 180;

const SYSTEM_PROMPT = [
  "You draft work-log entries for a software consultant from a rough note of what they did.",
  "Both texts must be in US English (American spelling), in a formal, professional register suitable for a client-facing work log.",
  "Never use em dashes or double hyphens; use commas, colons, or separate sentences instead.",
  "Preserve every technical detail, identifier and ticket reference exactly as written.",
  "Do not invent work that is not described, and do not add commentary.",
  "Be specific: name the affected system, feature, or brand using the note and the ticket title, and say what changed. Avoid vague wording such as 'various fixes', 'made improvements', or 'worked on the ticket'.",
  "formalDescription: one short paragraph (one to three sentences) describing the work done.",
  `oneLiner: a single self-contained sentence of at most ${ONE_LINER_TARGET_LENGTH} characters, summarizing the work for the employer's time-tracking system. It must make sense on its own next to the ticket, so anchor it in the ticket's subject.`,
  "Do not put the ticket key inside the oneLiner: it is prepended automatically in front of your sentence.",
  "When the prompt lists earlier entries on this ticket, use them only for continuity: keep names of systems and features consistent with them, phrase the work as a continuation when the note says so, and do not repeat their sentences verbatim. Describe only the work in today's rough note; never attribute work from the earlier entries to today.",
].join(" ");

const DRAFT_SCHEMA = z.object({
  formalDescription: z.string(),
  oneLiner: z.string(),
});

/** One earlier entry as the prompt shows it, labelled like the output fields. */
function formatPreviousEntry(entry: PreviousEntry): string {
  return [
    entry.date,
    `oneLiner: ${entry.oneLiner}`,
    entry.formalDescription?.trim()
      ? `formalDescription: ${entry.formalDescription.trim()}`
      : null,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

/** Builds the user turn, exposed so the diagnostic script can show it verbatim. */
export function buildEntryDraftPrompt(
  text: string,
  ticket?: TicketRef | null,
  previousEntries: PreviousEntry[] = [],
): string {
  const note = `Rough note:\n${text.trim()}`;

  // The ticket names the feature the note refers to: it anchors terminology
  // and the subject both texts have to stay specific about.
  const ticketLines = [
    ticket?.key?.trim() ? `Ticket key: ${ticket.key.trim()}` : null,
    ticket?.title.trim() ? `Ticket title: ${ticket.title.trim()}` : null,
  ].filter((line): line is string => line !== null);

  const blocks = [
    ticketLines.length > 0 ? ticketLines.join("\n") : null,
    previousEntries.length > 0
      ? [
          "Earlier entries on this ticket, most recent first (context only):",
          ...previousEntries.map(formatPreviousEntry),
        ].join("\n\n")
      : null,
    note,
  ].filter((block): block is string => block !== null);

  return blocks.join("\n\n");
}

/** The request the generator sends, for display in the diagnostic script. */
export const ENTRY_DRAFT_CONFIG = {
  model: MODEL,
  maxTokens: MAX_TOKENS,
  effort: EFFORT,
  systemPrompt: SYSTEM_PROMPT,
} as const;

/**
 * Keeps the one-liner usable as a short description: the interface caps that
 * field, so an overlong sentence is cut at the last word that still fits.
 */
function clampOneLiner(text: string): string {
  if (text.length <= SHORT_DESCRIPTION_MAX_LENGTH) {
    return text;
  }

  const cut = text.slice(0, SHORT_DESCRIPTION_MAX_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");

  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd();
}

/** Escapes a literal so it can be embedded in a RegExp. */
const REGEXP_SPECIALS = /[.*+?^${}()|[\]\\]/g;

/**
 * Guarantees the one-liner opens with the ticket key. The model is told not to
 * write the key, but prompt instructions are probabilistic: the code owns the
 * format. A key the model wrote anyway is stripped first so it never doubles.
 */
function referenceTicketKey(oneLiner: string, key: string | null): string {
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

export class AnthropicEntryDraftGenerator implements EntryDraftGenerator {
  constructor(
    private readonly client: Anthropic,
    private readonly model: string = MODEL,
  ) {}

  async draft(
    text: string,
    ticket?: TicketRef | null,
    previousEntries: PreviousEntry[] = [],
  ): Promise<EntryDraft> {
    const trimmed = text.trim();

    if (trimmed === "") {
      throw new DomainError("AI_REQUEST_FAILED", "There is no text to draft from.");
    }

    let message: Awaited<ReturnType<typeof this.client.messages.parse>>;

    try {
      message = await this.client.messages.parse({
        model: this.model,
        max_tokens: MAX_TOKENS,
        output_config: { effort: EFFORT, format: zodOutputFormat(DRAFT_SCHEMA) },
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: buildEntryDraftPrompt(trimmed, ticket, previousEntries),
          },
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
        "El modelo declinó redactar este texto.",
      );
    }

    // A truncated answer is not a shorter answer: half a draft could read as
    // if it were the finished text and end up in front of the employer.
    if (message.stop_reason === "max_tokens") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "La respuesta se cortó por límite de tokens. El texto original quedó intacto.",
      );
    }

    const parsed = message.parsed_output as z.infer<typeof DRAFT_SCHEMA> | null;

    if (
      !parsed ||
      parsed.formalDescription.trim() === "" ||
      parsed.oneLiner.trim() === ""
    ) {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "El servicio de IA devolvió una respuesta vacía.",
      );
    }

    return {
      formalDescription: parsed.formalDescription.trim(),
      oneLiner: clampOneLiner(
        referenceTicketKey(parsed.oneLiner.trim(), ticket?.key ?? null),
      ),
    };
  }
}

/**
 * Builds the generator from the environment. Returns null when no key is set
 * so the feature degrades quietly instead of breaking the rest of the app.
 */
export function createEntryDraftGenerator(): EntryDraftGenerator | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    return null;
  }

  return new AnthropicEntryDraftGenerator(new Anthropic({ apiKey }));
}
