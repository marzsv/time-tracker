/**
 * One-shot check of the AI features against the real Anthropic API.
 *
 * It exercises the exact same classes the application uses, so a green run
 * here means the feature works end to end on the server side — not a stub.
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "arreglé el checkout" both
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "arreglé el checkout" draft "CNG-42 · Checkout"
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "¿qué hice la semana pasada?" ask
 *
 * The third argument (draft mode only) is the ticket the one-liner references.
 * The ask mode reads the recent entries from the local database as context.
 * The key is read from the environment and never printed.
 */
import "dotenv/config";
import Anthropic from "@anthropic-ai/sdk";
import { todayCalendarDate } from "@/lib/calendar";
import { prisma } from "@/lib/prisma";
import {
  AnthropicEntryDraftGenerator,
  buildEntryDraftPrompt,
  ENTRY_DRAFT_CONFIG,
  type TicketRef,
} from "@/server/ai/entry-draft";
import {
  AnthropicTextEnhancer,
  buildEnhancementPrompt,
  ENHANCEMENT_MODES,
  ENHANCER_CONFIG,
} from "@/server/ai/text-enhancer";
import {
  AnthropicWorkAssistant,
  ASSISTANT_HISTORY_DAYS,
  assistantHistoryStart,
  buildAssistantPrompt,
  WORK_ASSISTANT_CONFIG,
} from "@/server/ai/work-assistant";
import { toWorkContextEntry } from "@/server/ai/work-context";
import { listEntriesForRange } from "@/server/entries";
import { isDomainError } from "@/server/errors";

const DEFAULT_TEXT =
  "arreglé el bug del post_author en cnet, ahora la metadata de parsely usa el autor correcto";

const DEFAULT_MODE: CheckMode = "both";

const EXIT_FAILURE = 1;

/** The rewrite modes, the entry draft check and the work-log question check. */
const CHECK_MODES = [...ENHANCEMENT_MODES, "draft", "ask"] as const;

const DEFAULT_QUESTION = "¿En qué trabajé la semana pasada?";

/** The log inside the ask prompt can span months; the preview stays readable. */
const PROMPT_PREVIEW_LENGTH = 1500;

type CheckMode = (typeof CHECK_MODES)[number];

function isCheckMode(value: string): value is CheckMode {
  return (CHECK_MODES as readonly string[]).includes(value);
}

/** How the ticket picker separates the Jira key from the title in its label. */
const TICKET_LABEL_SEPARATOR = " · ";

const JIRA_KEY_PATTERN = /^[A-Z][A-Z0-9]*-\d+$/;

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
    text: rawText?.trim() || (mode === "ask" ? DEFAULT_QUESTION : DEFAULT_TEXT),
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

  separator("DIAGNÓSTICO");
  console.log(`stop_reason   : ${outcome.stopReason}`);
  console.log(`input tokens  : ${outcome.inputTokens}`);
  console.log(`output tokens : ${outcome.outputTokens}`);
  console.log(`latencia      : ${elapsedMs} ms`);
  console.log("\n✅ La llamada real funcionó.");
}

async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    console.error(
      [
        "No hay ANTHROPIC_API_KEY.",
        "",
        "Córrelo pasándola solo a este proceso, sin guardarla en ningún archivo:",
        '  ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "tu texto" both',
        "",
        "O ponla en .env si prefieres que la app la use también.",
      ].join("\n"),
    );
    process.exitCode = EXIT_FAILURE;

    return;
  }

  const { text, mode, ticket } = readArguments();

  if (mode === "ask") {
    try {
      await runAskCheck(new Anthropic({ apiKey }), text);
    } catch (error) {
      reportFailure(error);
    }

    return;
  }

  const config = mode === "draft" ? ENTRY_DRAFT_CONFIG : ENHANCER_CONFIG;

  separator("PETICIÓN");
  console.log(`model       : ${config.model}`);
  console.log(`max_tokens  : ${config.maxTokens}`);
  console.log(`effort      : ${config.effort}`);
  console.log(`thinking    : por defecto (adaptativo en Opus 5)`);
  console.log(`modo        : ${mode}`);
  console.log(`\nsystem:\n${config.systemPrompt}`);
  console.log(
    `\nuser:\n${
      mode === "draft"
        ? buildEntryDraftPrompt(text, ticket)
        : buildEnhancementPrompt(text, mode)
    }`,
  );

  const client = new Anthropic({ apiKey });
  const startedAt = Date.now();

  try {
    if (mode === "draft") {
      const generator = new AnthropicEntryDraftGenerator(client);
      const draft = await generator.draft(text, ticket);
      const elapsedMs = Date.now() - startedAt;

      separator("RESPUESTA");
      console.log(`formalDescription:\n${draft.formalDescription}`);
      console.log(`\noneLiner (${draft.oneLiner.length} caracteres):\n${draft.oneLiner}`);

      separator("DIAGNÓSTICO");
      console.log(`latencia      : ${elapsedMs} ms`);
      console.log("\n✅ La llamada real funcionó.");

      return;
    }

    const enhancer = new AnthropicTextEnhancer(client);
    const outcome = await enhancer.enhanceDetailed(text, mode);
    const elapsedMs = Date.now() - startedAt;

    separator("RESPUESTA");
    console.log(outcome.text);

    separator("DIAGNÓSTICO");
    console.log(`stop_reason   : ${outcome.stopReason}`);
    console.log(`input tokens  : ${outcome.inputTokens}`);
    console.log(`output tokens : ${outcome.outputTokens}`);
    console.log(`latencia      : ${elapsedMs} ms`);
    console.log(
      `presupuesto   : usó ${outcome.outputTokens} de ${ENHANCER_CONFIG.maxTokens} tokens de salida`,
    );
    console.log("\n✅ La llamada real funcionó.");
  } catch (error) {
    reportFailure(error);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = EXIT_FAILURE;
});
