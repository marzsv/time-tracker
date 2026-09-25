/**
 * One-shot check of the AI features against the real Anthropic API.
 *
 * It exercises the exact same classes the application uses, so a green run
 * here means the feature works end to end on the server side — not a stub.
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "arreglé el checkout"
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "arreglé el checkout" draft "CNG-42 · Checkout"
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "¿qué hice la semana pasada?" ask
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "3 h en CNG-42 y el resto en reuniones" extract
 *
 * The third argument (draft mode only) is the ticket the one-liner references.
 * The ask and extract modes read the local database as context.
 * The key is read from the environment and never printed.
 */
import "dotenv/config";
import Anthropic from "@anthropic-ai/sdk";
import { todayCalendarDate } from "@/lib/calendar";
import { JIRA_KEY_PATTERN } from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import {
  AnthropicDayLogExtractor,
  buildDayLogPrompt,
  DAY_LOG_CONFIG,
} from "@/server/ai/day-log";
import {
  AnthropicEntryDraftGenerator,
  buildEntryDraftPrompt,
  ENTRY_DRAFT_CONFIG,
  type TicketRef,
} from "@/server/ai/entry-draft";
import {
  AnthropicWorkAssistant,
  ASSISTANT_HISTORY_DAYS,
  assistantHistoryStart,
  buildAssistantPrompt,
  WORK_ASSISTANT_CONFIG,
} from "@/server/ai/work-assistant";
import { toWorkContextEntry } from "@/server/ai/work-context";
import { buildDayLogContext, buildDayLogProposal } from "@/server/day-log";
import { listEntriesForRange } from "@/server/entries";
import { isDomainError } from "@/server/errors";

const DEFAULT_TEXT =
  "arreglé el bug del post_author en cnet, ahora la metadata de parsely usa el autor correcto";

const DEFAULT_MODE: CheckMode = "draft";

const EXIT_FAILURE = 1;

/** The entry draft, the work-log question and the whole-day extraction. */
const CHECK_MODES = ["draft", "ask", "extract"] as const;

const DEFAULT_QUESTION = "¿En qué trabajé la semana pasada?";

const DEFAULT_NOTE =
  "hoy estuve todo el día en CNG-42 revisando la metadata de parsely";

/** The log inside the ask prompt can span months; the preview stays readable. */
const PROMPT_PREVIEW_LENGTH = 1500;

type CheckMode = (typeof CHECK_MODES)[number];

function isCheckMode(value: string): value is CheckMode {
  return (CHECK_MODES as readonly string[]).includes(value);
}

/** How the ticket picker separates the Jira key from the title in its label. */
const TICKET_LABEL_SEPARATOR = " · ";

/** Reads "CNG-42 · Checkout" as key + title, and a plain title as title only. */
function parseTicketLabel(label: string | undefined): TicketRef | null {
  const trimmed = label?.trim();

  if (!trimmed) {
    return null;
  }

  const [head, ...rest] = trimmed.split(TICKET_LABEL_SEPARATOR);

  if (rest.length > 0 && JIRA_KEY_PATTERN.test(head.trim())) {
    return { key: head.trim(), title: rest.join(TICKET_LABEL_SEPARATOR).trim() };
  }

  return { key: null, title: trimmed };
}

/** What each mode checks when the command line names no text. */
const DEFAULT_TEXT_BY_MODE: Record<CheckMode, string> = {
  draft: DEFAULT_TEXT,
  ask: DEFAULT_QUESTION,
  extract: DEFAULT_NOTE,
};

function readArguments(): {
  text: string;
  mode: CheckMode;
  ticket: TicketRef | null;
} {
  const [rawText, rawMode, rawTicket] = process.argv.slice(2);
  const mode = rawMode ?? DEFAULT_MODE;

  if (!isCheckMode(mode)) {
    throw new Error(
      `Modo inválido: "${mode}". Opciones: ${CHECK_MODES.join(", ")}`,
    );
  }

  return {
    text: rawText?.trim() || DEFAULT_TEXT_BY_MODE[mode],
    mode,
    ticket: parseTicketLabel(rawTicket),
  };
}

/** Prints a failure the way the interface would word it, and flags the exit. */
function reportFailure(error: unknown): void {
  separator("FALLÓ");

  if (isDomainError(error)) {
    console.error(`código : ${error.code}`);
    console.error(`mensaje: ${error.message}`);
    console.error("\nEste es el mensaje que vería el usuario en la interfaz.");
  } else {
    console.error(error);
  }

  process.exitCode = EXIT_FAILURE;
}

function separator(title: string): void {
  console.log(`\n─── ${title} ${"─".repeat(Math.max(0, 60 - title.length))}`);
}

/** Exercises the entry drafter against the real API. */
async function runDraftCheck(
  client: Anthropic,
  text: string,
  ticket: TicketRef | null,
): Promise<void> {
  separator("PETICIÓN");
  console.log(`model       : ${ENTRY_DRAFT_CONFIG.model}`);
  console.log(`max_tokens  : ${ENTRY_DRAFT_CONFIG.maxTokens}`);
  console.log(`effort      : ${ENTRY_DRAFT_CONFIG.effort}`);
  console.log(`thinking    : por defecto (adaptativo en Opus 5)`);
  console.log(`modo        : draft`);
  console.log(`\nsystem:\n${ENTRY_DRAFT_CONFIG.systemPrompt}`);
  console.log(`\nuser:\n${buildEntryDraftPrompt(text, ticket)}`);

  const generator = new AnthropicEntryDraftGenerator(client);
  const startedAt = Date.now();
  const draft = await generator.draft(text, ticket);
  const elapsedMs = Date.now() - startedAt;

  separator("RESPUESTA");
  console.log(`formalDescription:\n${draft.formalDescription}`);
  console.log(
    `\noneLiner (${draft.oneLiner.length} caracteres):\n${draft.oneLiner}`,
  );

  separator("DIAGNÓSTICO");
  console.log(`latencia      : ${elapsedMs} ms`);
  console.log("\n✅ La llamada real funcionó.");
}

/** Exercises the work assistant against the real API with the real database. */
async function runAskCheck(client: Anthropic, question: string): Promise<void> {
  const today = todayCalendarDate();
  const entries = (
    await listEntriesForRange(prisma, assistantHistoryStart(today), today)
  ).map(toWorkContextEntry);

  const prompt = buildAssistantPrompt(question, entries, today);

  separator("PETICIÓN");
  console.log(`model       : ${WORK_ASSISTANT_CONFIG.model}`);
  console.log(`max_tokens  : ${WORK_ASSISTANT_CONFIG.maxTokens}`);
  console.log(`effort      : ${WORK_ASSISTANT_CONFIG.effort}`);
  console.log(`thinking    : por defecto (adaptativo en Opus 5)`);
  console.log(`modo        : ask`);
  console.log(
    `contexto    : ${entries.length} entries de los últimos ${ASSISTANT_HISTORY_DAYS} días`,
  );
  console.log(`\nsystem:\n${WORK_ASSISTANT_CONFIG.systemPrompt}`);
  console.log(
    `\nuser (${prompt.length} caracteres, recortado a ${PROMPT_PREVIEW_LENGTH}):\n${prompt.slice(0, PROMPT_PREVIEW_LENGTH)}`,
  );

  const assistant = new AnthropicWorkAssistant(client);
  const startedAt = Date.now();
  const outcome = await assistant.askDetailed(question, [], entries, today);
  const elapsedMs = Date.now() - startedAt;

  separator("RESPUESTA");
  console.log(outcome.answer);

  if (outcome.suggestions.length > 0) {
    console.log("\nseguimientos sugeridos:");

    for (const suggestion of outcome.suggestions) {
      console.log(`- ${suggestion}`);
    }
  }

  separator("DIAGNÓSTICO");
  console.log(`stop_reason   : ${outcome.stopReason}`);
  console.log(`input tokens  : ${outcome.inputTokens}`);
  console.log(`output tokens : ${outcome.outputTokens}`);
  console.log(`latencia      : ${elapsedMs} ms`);
  console.log("\n✅ La llamada real funcionó.");
}

/** Exercises the whole-day extraction, resolution included, against the API. */
async function runExtractCheck(client: Anthropic, note: string): Promise<void> {
  const today = todayCalendarDate();
  const { context } = await buildDayLogContext(prisma, today);

  separator("PETICIÓN");
  console.log(`model       : ${DAY_LOG_CONFIG.model}`);
  console.log(`max_tokens  : ${DAY_LOG_CONFIG.maxTokens}`);
  console.log(`effort      : ${DAY_LOG_CONFIG.effort}`);
  console.log(`thinking    : por defecto (adaptativo en Opus 5)`);
  console.log(`modo        : extract`);
  console.log(
    `contexto    : ${context.recentTickets.length} tickets recientes`,
  );
  console.log(`\nsystem:\n${DAY_LOG_CONFIG.systemPrompt}`);
  console.log(`\nuser:\n${buildDayLogPrompt(note, context)}`);

  const extractor = new AnthropicDayLogExtractor(client);
  const startedAt = Date.now();
  const proposal = await buildDayLogProposal(prisma, extractor, note, today);
  const elapsedMs = Date.now() - startedAt;

  separator("RESPUESTA");
  console.log(`total: ${proposal.totalHours} h`);

  for (const notice of proposal.notices) {
    console.log(`aviso del día: ${notice}`);
  }

  for (const entry of proposal.entries) {
    console.log(`\n- ${entry.hours} h · ${describeProposedTicket(entry)}`);
    console.log(`  short: ${entry.shortDescription}`);
    console.log(`  long : ${entry.longDescription ?? "(ninguna)"}`);

    for (const notice of entry.notices) {
      console.log(`  aviso: ${notice}`);
    }
  }

  separator("DIAGNÓSTICO");
  console.log(`latencia      : ${elapsedMs} ms`);
  console.log("\n✅ La llamada real funcionó.");
}

/** How one proposed entry's destination reads in the diagnostic output. */
function describeProposedTicket(entry: {
  ticket:
    | { kind: "existing" | "ambiguous"; label: string }
    | { kind: "new"; jiraKey: string; title: string }
    | { kind: "unresolved"; query: string };
}): string {
  switch (entry.ticket.kind) {
    case "existing":
      return entry.ticket.label;
    case "ambiguous":
      return `${entry.ticket.label} (ambiguo)`;
    case "new":
      return `${entry.ticket.jiraKey} · ${entry.ticket.title} (se crearía)`;
    case "unresolved":
      return `sin resolver: «${entry.ticket.query}»`;
  }
}

async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    console.error(
      [
        "No hay ANTHROPIC_API_KEY.",
        "",
        "Córrelo pasándola solo a este proceso, sin guardarla en ningún archivo:",
        '  ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "tu texto" draft',
        "",
        "O ponla en .env si prefieres que la app la use también.",
      ].join("\n"),
    );
    process.exitCode = EXIT_FAILURE;

    return;
  }

  const { text, mode, ticket } = readArguments();
  const client = new Anthropic({ apiKey });

  try {
    if (mode === "ask") {
      await runAskCheck(client, text);
    } else if (mode === "extract") {
      await runExtractCheck(client, text);
    } else {
      await runDraftCheck(client, text, ticket);
    }
  } catch (error) {
    reportFailure(error);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = EXIT_FAILURE;
});
