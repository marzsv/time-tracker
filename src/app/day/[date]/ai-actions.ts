"use server";

import {
  formatCalendarDate,
  parseCalendarDate,
  todayCalendarDate,
} from "@/lib/calendar";
import { prisma } from "@/lib/prisma";
import { toActionError } from "@/server/action-result";
import {
  createEntryDraftGenerator,
  PREVIOUS_ENTRIES_LOOKBACK_DAYS,
  type EntryDraft,
  type PreviousEntry,
} from "@/server/ai/entry-draft";
import {
  createTextEnhancer,
  type EnhancementMode,
} from "@/server/ai/text-enhancer";
import {
  assistantHistoryStart,
  createWorkAssistant,
  type AssistantExchange,
} from "@/server/ai/work-assistant";
import { toWorkContextEntry } from "@/server/ai/work-context";
import {
  listEntriesForRange,
  listPreviousTicketEntries,
} from "@/server/entries";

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

export interface AskAssistantResult {
  error: string | null;
  answer: string | null;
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
 *
 * The client sends only the ticket id and the entry's date; the ticket and
 * the recent entries on it are re-read here, so the drafting context always
 * comes from the database and the same ticket work stays consistent across
 * a multi-day stretch.
 */
export async function draftEntryAction(
  text: string,
  ticketId: string | null,
  date: string,
): Promise<DraftEntryResult> {
  const generator = createEntryDraftGenerator();

  if (!generator) {
    return { error: MISSING_KEY_ERROR, draft: null };
  }

  try {
    const ticket = ticketId
      ? await prisma.ticket.findUnique({ where: { id: ticketId } })
      : null;

    const previousEntries: PreviousEntry[] = ticket
      ? (
          await listPreviousTicketEntries(
            prisma,
            ticket.id,
            parseCalendarDate(date),
            PREVIOUS_ENTRIES_LOOKBACK_DAYS,
          )
        ).map((entry) => ({
          date: formatCalendarDate(entry.date),
          oneLiner: entry.shortDescription,
          formalDescription: entry.longDescription,
        }))
      : [];

    return {
      error: null,
      draft: await generator.draft(
        text,
        ticket ? { key: ticket.jiraKey, title: ticket.title } : null,
        previousEntries,
      ),
    };
  } catch (error) {
    return { error: toActionError(error), draft: null };
  }
}

/**
 * Answers a question about the recent work log ("what did I work on last
 * week?") within a conversation: `history` holds the exchanges already
 * answered, so follow-ups keep their thread. Read-only: it sends the last
 * weeks of entries as context and returns the model's answer, never writing
 * anything.
 */
export async function askWorkAssistantAction(
  question: string,
  history: AssistantExchange[],
): Promise<AskAssistantResult> {
  const assistant = createWorkAssistant();

  if (!assistant) {
    return { error: MISSING_KEY_ERROR, answer: null };
  }

  try {
    const today = todayCalendarDate();
    const entries = await listEntriesForRange(
      prisma,
      assistantHistoryStart(today),
      today,
    );

    return {
      error: null,
      answer: await assistant.ask(
        question,
        history,
        entries.map(toWorkContextEntry),
        today,
      ),
    };
  } catch (error) {
    return { error: toActionError(error), answer: null };
  }
}
