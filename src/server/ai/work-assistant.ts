import Anthropic from "@anthropic-ai/sdk";
import { formatCalendarDate } from "@/lib/calendar";
import { formatHours } from "@/lib/duration";
import { extractMessageText } from "@/server/ai/message-text";
import { DomainError } from "@/server/errors";

/** One logged entry, reduced to what the model needs to answer about it. */
export interface WorkContextEntry {
  date: Date;
  minutes: number;
  project: string;
  epic: string;
  ticket: string;
  shortDescription: string;
  longDescription: string | null;
}

/** What the model produced for one question: the answer and the follow-ups. */
export interface AssistantReply {
  answer: string;
  suggestions: string[];
}

/** What a question produced, plus the diagnostics used to tune the request. */
export interface AssistantOutcome extends AssistantReply {
  stopReason: string | null;
  inputTokens: number;
  outputTokens: number;
}

/** One answered question, as the interface resends it with each follow-up. */
export interface AssistantExchange {
  question: string;
  answer: string;
  suggestions?: string[];
}

/**
 * Answers free-form questions about the work log, in a conversation: each call
 * carries the past exchanges so follow-ups read naturally. Kept as an interface
 * so the callers do not depend on Anthropic and the tests can pass a stub.
 */
export interface WorkAssistant {
  ask(
    question: string,
    history: AssistantExchange[],
    entries: WorkContextEntry[],
    today: Date,
  ): Promise<AssistantReply>;
}

/**
 * How far back the log sent with each question reaches, in days. Roughly a
 * quarter: enough for "last month" and "a few weeks ago" while keeping the
 * prompt a bounded size instead of growing with the whole database.
 */
export const ASSISTANT_HISTORY_DAYS = 92;

/** The first day of the window the assistant can answer about. */
export function assistantHistoryStart(today: Date): Date {
  const start = new Date(today.getTime());
  start.setUTCDate(start.getUTCDate() - ASSISTANT_HISTORY_DAYS);

  return start;
}

/**
 * Same model choice as the other AI features: Claude Opus 5 thinks by default,
 * so the request runs with thinking on instead of disabling it, which is the
 * documented cause of stray `<thinking>` tags leaking into answers.
 */
const MODEL = "claude-opus-5";

/**
 * Thinking tokens count against this budget, so it has to cover the reasoning
 * *and* the written answer. A range summary is longer than the one-sentence
 * rewrites of the other features, hence double their headroom.
 */
const MAX_TOKENS = 8192;

/**
 * Summarising a range means picking the right days out of three months of
 * entries and adding up their hours: more reasoning than the short rewrites,
 * so this runs one step above their `low`.
 */
const EFFORT = "medium";

/**
 * The line that separates the visible answer from the machine-read follow-up
 * suggestions in the model's raw text. Chosen to be a string no real answer
 * about a work log would ever contain.
 */
export const FOLLOW_UP_MARKER = "FOLLOW_UP_QUESTIONS:";

/** How many follow-up chips the interface offers; extras are model noise. */
const MAX_FOLLOW_UP_SUGGESTIONS = 3;

const SYSTEM_PROMPT = [
  "You answer a software consultant's questions about their own work log.",
  "The log provided with each question is the only source of truth: never invent entries, tickets, projects, or hours that are not in it.",
  "Each entry shows its duration in hours; add durations carefully when asked for totals.",
  "Weeks run Monday to Sunday. Resolve relative ranges such as 'last week' or 'this month' against today's date, which is stated above the log.",
  "If the asked range has no entries, or falls partly outside the window the log covers, say so plainly.",
  "The conversation may continue with follow-up questions: read them against the earlier exchanges, but the log stays the only source of truth.",
  "If a question is unrelated to the consultant's work log, decline briefly and point back to what you can answer; never answer general questions, however harmless.",
  "Answer in the language the question is written in.",
  "Be concise: a short paragraph or a brief list, with no preamble and no closing offer of more help.",
  "Never use em dashes or double hyphens; use commas, colons, or separate sentences instead.",
  `After the answer, end with one final line: the literal marker ${FOLLOW_UP_MARKER} followed by a JSON array of 2 or 3 short follow-up questions the consultant could plausibly ask next, answerable from the log and written in the language of their question.`,
  "The marker line is machine-read and never shown as part of the answer: add it even when you decline a question, suggesting questions the log can answer, and output nothing after it.",
].join(" ");

/**
 * Weekday names ride along each date so the model never has to derive them:
 * "last Thursday" should not depend on the model doing calendar arithmetic.
 */
const WEEKDAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  timeZone: "UTC",
});

function formatContextDate(date: Date): string {
  return `${formatCalendarDate(date)} (${WEEKDAY_FORMAT.format(date)})`;
}

/**
 * Lays the entries out grouped by day, each day with its total, so questions
 * about totals and ranges read straight off the text instead of requiring the
 * model to regroup a flat list.
 */
export function buildWorkContext(entries: WorkContextEntry[]): string {
  if (entries.length === 0) {
    return "The log has no entries in this window.";
  }

  const days = new Map<string, { date: Date; entries: WorkContextEntry[] }>();

  for (const entry of entries) {
    const key = formatCalendarDate(entry.date);
    const day = days.get(key);

    if (day) {
      day.entries.push(entry);
    } else {
      days.set(key, { date: entry.date, entries: [entry] });
    }
  }

  const blocks = [...days.values()].map((day) => {
    const totalMinutes = day.entries.reduce(
      (total, entry) => total + entry.minutes,
      0,
    );

    const lines = day.entries.map((entry) => {
      const line = [
        `- ${formatHours(entry.minutes)}h`,
        entry.project,
        entry.epic,
        entry.ticket,
        entry.shortDescription,
      ].join(" · ");

      return entry.longDescription
        ? `${line}\n  ${entry.longDescription}`
        : line;
    });

    return [
      `${formatContextDate(day.date)}: ${formatHours(totalMinutes)}h logged`,
      ...lines,
    ].join("\n");
  });

  return blocks.join("\n\n");
}

/** Builds the user turn, exposed so the diagnostic script can show it verbatim. */
export function buildAssistantPrompt(
  question: string,
  entries: WorkContextEntry[],
  today: Date,
): string {
  return [
    `Today is ${formatContextDate(today)}.`,
    `The log below covers ${formatCalendarDate(assistantHistoryStart(today))} to ${formatCalendarDate(today)}.`,
    "",
    "Work log:",
    buildWorkContext(entries),
    "",
    "Question:",
    question.trim(),
  ].join("\n");
}

/**
 * How many past exchanges ride along with a follow-up question. Bounds the
 * prompt so a long conversation cannot grow without limit; older exchanges
 * fall off the front, the work log itself always stays.
 */
export const MAX_HISTORY_EXCHANGES = 20;

/**
 * Lays the conversation out as alternating turns. The work log rides only in
 * the opening user turn: repeating it under every question would multiply the
 * prompt, and keeping that turn byte-identical across calls lets prompt
 * caching reuse it for the whole conversation.
 */
export function buildAssistantMessages(
  question: string,
  history: AssistantExchange[],
  entries: WorkContextEntry[],
  today: Date,
): Anthropic.MessageParam[] {
  const exchanges = history
    .filter(
      (exchange) =>
        exchange.question.trim() !== "" && exchange.answer.trim() !== "",
    )
    .slice(-MAX_HISTORY_EXCHANGES);

  const questions = [...exchanges.map((exchange) => exchange.question), question];
  const messages: Anthropic.MessageParam[] = [];

  questions.forEach((text, index) => {
    messages.push({
      role: "user",
      content:
        index === 0 ? buildAssistantPrompt(text, entries, today) : text.trim(),
    });

    if (index < exchanges.length) {
      messages.push({ role: "assistant", content: exchanges[index].answer });
    }
  });

  return messages;
}

/**
 * Splits the model's raw text into the visible answer and the suggested
 * follow-ups. Prompt contracts drift, so a missing or malformed marker line
 * degrades to an answer without suggestions, never to a broken answer.
 */
export function parseAssistantReply(text: string): AssistantReply {
  const markerIndex = text.lastIndexOf(FOLLOW_UP_MARKER);

  if (markerIndex === -1) {
    return { answer: text.trim(), suggestions: [] };
  }

  const answer = text.slice(0, markerIndex).trim();
  const trailer = text.slice(markerIndex + FOLLOW_UP_MARKER.length).trim();

  return { answer, suggestions: parseSuggestions(trailer) };
}

/** Reads the marker's JSON array, treating anything malformed as no suggestions. */
function parseSuggestions(trailer: string): string[] {
  try {
    const parsed: unknown = JSON.parse(trailer);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed
      .filter(
        (item): item is string =>
          typeof item === "string" && item.trim() !== "",
      )
      .map((item) => item.trim())
      .slice(0, MAX_FOLLOW_UP_SUGGESTIONS);
  } catch {
    return [];
  }
}

/** The request the assistant sends, for display in the diagnostic script. */
export const WORK_ASSISTANT_CONFIG = {
  model: MODEL,
  maxTokens: MAX_TOKENS,
  effort: EFFORT,
  systemPrompt: SYSTEM_PROMPT,
} as const;

export class AnthropicWorkAssistant implements WorkAssistant {
  constructor(
    private readonly client: Anthropic,
    private readonly model: string = MODEL,
  ) {}

  async ask(
    question: string,
    history: AssistantExchange[],
    entries: WorkContextEntry[],
    today: Date,
  ): Promise<AssistantReply> {
    const outcome = await this.askDetailed(question, history, entries, today);

    return { answer: outcome.answer, suggestions: outcome.suggestions };
  }

  /** Same call as `ask`, returning the response metadata alongside the answer. */
  async askDetailed(
    question: string,
    history: AssistantExchange[],
    entries: WorkContextEntry[],
    today: Date,
  ): Promise<AssistantOutcome> {
    const trimmed = question.trim();

    if (trimmed === "") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "There is no question to answer.",
      );
    }

    let message: Anthropic.Message;

    try {
      message = await this.client.messages.create({
        model: this.model,
        max_tokens: MAX_TOKENS,
        output_config: { effort: EFFORT },
        system: SYSTEM_PROMPT,
        // A follow-up resends the whole conversation, log included, verbatim.
        // Caching up to the newest turn lets the next question reread that
        // prefix at cache rates instead of paying for the log again.
        cache_control: { type: "ephemeral" },
        messages: buildAssistantMessages(trimmed, history, entries, today),
      });
    } catch (error) {
      console.error(error);

      throw new DomainError(
        "AI_REQUEST_FAILED",
        "No se pudo contactar al servicio de IA. Intenta de nuevo.",
      );
    }

    if (message.stop_reason === "refusal") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "El modelo declinó responder esta pregunta.",
      );
    }

    // A truncated answer is not a shorter answer: half a summary reads as if
    // it were the whole period and would silently misreport the work done.
    if (message.stop_reason === "max_tokens") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "La respuesta se cortó por límite de tokens. Intenta una pregunta más acotada.",
      );
    }

    const reply = parseAssistantReply(extractMessageText(message));

    if (reply.answer === "") {
      throw new DomainError(
        "AI_REQUEST_FAILED",
        "El servicio de IA devolvió una respuesta vacía.",
      );
    }

    return {
      ...reply,
      stopReason: message.stop_reason,
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
    };
  }
}

/**
 * Builds the assistant from the environment. Returns null when no key is set
 * so the feature degrades quietly instead of breaking the rest of the app.
 */
export function createWorkAssistant(): WorkAssistant | null {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    return null;
  }

  return new AnthropicWorkAssistant(new Anthropic({ apiKey }));
}
