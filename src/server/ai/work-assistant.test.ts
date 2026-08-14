import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test, vi } from "vitest";
import {
  AnthropicWorkAssistant,
  ASSISTANT_HISTORY_DAYS,
  assistantHistoryStart,
  buildAssistantMessages,
  buildAssistantPrompt,
  buildWorkContext,
  FOLLOW_UP_MARKER,
  MAX_HISTORY_EXCHANGES,
  parseAssistantReply,
  WORK_ASSISTANT_CONFIG,
  type AssistantExchange,
  type WorkContextEntry,
} from "@/server/ai/work-assistant";

/** Minimal stand-in for the parts of the SDK the assistant touches. */
function buildClient(create: ReturnType<typeof vi.fn>): Anthropic {
  return { messages: { create } } as unknown as Anthropic;
}

function buildMessage(
  text: string,
  stopReason: string = "end_turn",
): unknown {
  return {
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text },
    ],
    stop_reason: stopReason,
    usage: { input_tokens: 900, output_tokens: 200 },
  };
}

function buildEntry(overrides: Partial<WorkContextEntry> = {}): WorkContextEntry {
  return {
    date: new Date("2026-08-04T00:00:00.000Z"),
    minutes: 240,
    project: "cnet",
    epic: "CNG-1404 · Launch Issues",
    ticket: "CNG-42 · Parsely metadata",
    shortDescription: "Fixed the post_author bug.",
    longDescription: null,
    ...overrides,
  };
}

const TODAY = new Date("2026-08-10T00:00:00.000Z");

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

describe("buildWorkContext", () => {
  test("groups the entries by day with the day's total hours", () => {
    // Arrange
    const entries = [
      buildEntry({ minutes: 240 }),
      buildEntry({ minutes: 240, shortDescription: "Reviewed the PR." }),
      buildEntry({
        date: new Date("2026-08-05T00:00:00.000Z"),
        minutes: 480,
        shortDescription: "Shipped the fix.",
      }),
    ];

    // Act
    const context = buildWorkContext(entries);

    // Assert
    expect(context).toContain("2026-08-04 (Tuesday): 8h logged");
    expect(context).toContain("2026-08-05 (Wednesday): 8h logged");
    expect(context).toContain(
      "- 4h · cnet · CNG-1404 · Launch Issues · CNG-42 · Parsely metadata · Fixed the post_author bug.",
    );
  });

  test("indents the long description under its entry and omits it when null", () => {
    // Arrange
    const entries = [
      buildEntry({ longDescription: "Traced the bug to the importer." }),
      buildEntry({ shortDescription: "Reviewed the PR." }),
    ];

    // Act
    const context = buildWorkContext(entries);

    // Assert
    expect(context).toContain("\n  Traced the bug to the importer.");
    expect(context).not.toContain("Reviewed the PR.\n  ");
  });

  test("states that the window is empty instead of sending nothing", () => {
    // Arrange & Act & Assert
    expect(buildWorkContext([])).toContain("no entries");
  });
});

describe("buildAssistantPrompt", () => {
  test("anchors the question on today's date and the covered window", () => {
    // Arrange & Act
    const prompt = buildAssistantPrompt(
      "¿Qué hice la semana pasada?",
      [buildEntry()],
      TODAY,
    );

    // Assert
    expect(prompt).toContain("Today is 2026-08-10 (Monday).");
    expect(prompt).toContain("covers 2026-05-10 to 2026-08-10");
    expect(prompt).toContain("¿Qué hice la semana pasada?");
    expect(prompt).toContain("Fixed the post_author bug.");
  });
});

describe("buildAssistantMessages", () => {
  test("keeps the log only in the opening turn and alternates the roles", () => {
    // Arrange
    const history: AssistantExchange[] = [
      {
        question: "¿Qué hice la semana pasada?",
        answer: "Trabajaste 40h en cnet.",
      },
    ];

    // Act
    const messages = buildAssistantMessages(
      "¿Y cuántas horas fueron por día?",
      history,
      [buildEntry()],
      TODAY,
    );

    // Assert
    expect(messages.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
    ]);
    expect(messages[0].content).toContain("Work log:");
    expect(messages[0].content).toContain("¿Qué hice la semana pasada?");
    expect(messages[1].content).toBe("Trabajaste 40h en cnet.");
    expect(messages[2].content).toBe("¿Y cuántas horas fueron por día?");
  });

  test("drops the oldest exchanges beyond the cap, keeping the log", () => {
    // Arrange
    const history: AssistantExchange[] = Array.from(
      { length: MAX_HISTORY_EXCHANGES + 5 },
      (_, index) => ({ question: `pregunta ${index}`, answer: `respuesta ${index}` }),
    );

    // Act
    const messages = buildAssistantMessages("final", history, [], TODAY);

    // Assert: capped exchanges (question + answer each) plus the new question.
    expect(messages).toHaveLength(MAX_HISTORY_EXCHANGES * 2 + 1);
    expect(messages[0].content).toContain("Work log:");
    expect(messages[0].content).toContain("pregunta 5");
    expect(messages[messages.length - 1].content).toBe("final");
  });

  test("ignores an exchange whose answer is blank", () => {
    // Arrange
    const history: AssistantExchange[] = [
      { question: "pregunta fallida", answer: "   " },
    ];

    // Act
    const messages = buildAssistantMessages("nueva", history, [], TODAY);

    // Assert
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toContain("nueva");
    expect(messages[0].content).not.toContain("pregunta fallida");
  });
});

describe("parseAssistantReply", () => {
  test("splits the answer from the follow-ups on the marker line", () => {
    // Arrange
    const text = `Trabajaste 40h en cnet.\n\n${FOLLOW_UP_MARKER} ["¿Y la semana anterior?", "¿En qué proyecto fue?"]`;

    // Act
    const reply = parseAssistantReply(text);

    // Assert
    expect(reply.answer).toBe("Trabajaste 40h en cnet.");
    expect(reply.suggestions).toEqual([
      "¿Y la semana anterior?",
      "¿En qué proyecto fue?",
    ]);
  });

  test("returns the whole text as the answer when the marker is missing", () => {
    // Arrange & Act
    const reply = parseAssistantReply("Trabajaste 40h en cnet.");

    // Assert
    expect(reply.answer).toBe("Trabajaste 40h en cnet.");
    expect(reply.suggestions).toEqual([]);
  });

  test("degrades a malformed trailer to no suggestions, never a broken answer", () => {
    // Arrange & Act
    const reply = parseAssistantReply(
      `Trabajaste 40h.\n${FOLLOW_UP_MARKER} not json at all`,
    );

    // Assert
    expect(reply.answer).toBe("Trabajaste 40h.");
    expect(reply.suggestions).toEqual([]);
  });

  test("drops blank or non-string items and caps the list", () => {
    // Arrange
    const trailer = JSON.stringify(["  ", 4, "una", "dos", "tres", "cuatro"]);

    // Act
    const reply = parseAssistantReply(
      `Respuesta.\n${FOLLOW_UP_MARKER} ${trailer}`,
    );

    // Assert
    expect(reply.suggestions).toEqual(["una", "dos", "tres"]);
  });

  test("splits on the last marker when the answer itself mentions it", () => {
    // Arrange
    const text = `La línea ${FOLLOW_UP_MARKER} es interna.\n${FOLLOW_UP_MARKER} ["¿Algo más?"]`;

    // Act
    const reply = parseAssistantReply(text);

    // Assert
    expect(reply.answer).toBe(`La línea ${FOLLOW_UP_MARKER} es interna.`);
    expect(reply.suggestions).toEqual(["¿Algo más?"]);
  });
});

describe("assistantHistoryStart", () => {
  test("reaches the configured number of days back", () => {
    // Arrange & Act
    const start = assistantHistoryStart(TODAY);

    // Assert
    const elapsedDays =
      (TODAY.getTime() - start.getTime()) / MILLISECONDS_PER_DAY;
    expect(elapsedDays).toBe(ASSISTANT_HISTORY_DAYS);
  });
});

describe("AnthropicWorkAssistant", () => {
  test("returns the text blocks of the answer, skipping thinking blocks", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(
      buildMessage("La semana pasada trabajaste en cnet."),
    );
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act
    const reply = await assistant.ask(
      "¿Qué hice la semana pasada?",
      [],
      [buildEntry()],
      TODAY,
    );

    // Assert
    expect(reply.answer).toBe("La semana pasada trabajaste en cnet.");
    expect(reply.suggestions).toEqual([]);
  });

  test("separates the suggested follow-ups from the visible answer", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(
      buildMessage(
        `Trabajaste en cnet.\n${FOLLOW_UP_MARKER} ["¿Cuántas horas fueron?"]`,
      ),
    );
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act
    const reply = await assistant.ask("¿Qué hice?", [], [buildEntry()], TODAY);

    // Assert
    expect(reply.answer).toBe("Trabajaste en cnet.");
    expect(reply.suggestions).toEqual(["¿Cuántas horas fueron?"]);
  });

  test("treats a reply that only carries the marker as an empty answer", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(
      buildMessage(`${FOLLOW_UP_MARKER} ["¿Qué hice ayer?"]`),
    );
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act & Assert
    await expect(assistant.ask("pregunta", [], [], TODAY)).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("sends the log and the question in the user turn", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(buildMessage("Respuesta."));
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act
    await assistant.ask("¿Cuántas horas llevo?", [], [buildEntry()], TODAY);

    // Assert
    const request = create.mock.calls[0][0] as {
      messages: { content: string }[];
    };
    expect(request.messages[0].content).toContain("Work log:");
    expect(request.messages[0].content).toContain("¿Cuántas horas llevo?");
  });

  test("sends the past exchanges so a follow-up keeps its thread", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(buildMessage("16h el lunes."));
    const assistant = new AnthropicWorkAssistant(buildClient(create));
    const history: AssistantExchange[] = [
      { question: "¿Qué hice esta semana?", answer: "Trabajaste en cnet." },
    ];

    // Act
    await assistant.ask("¿Y el lunes?", history, [buildEntry()], TODAY);

    // Assert
    const request = create.mock.calls[0][0] as {
      messages: { role: string; content: string }[];
    };
    expect(request.messages).toHaveLength(3);
    expect(request.messages[1].content).toBe("Trabajaste en cnet.");
    expect(request.messages[2].content).toBe("¿Y el lunes?");
  });

  test("rejects an empty question without calling the service", async () => {
    // Arrange
    const create = vi.fn();
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act & Assert
    await expect(assistant.ask("   ", [], [], TODAY)).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
    expect(create).not.toHaveBeenCalled();
  });

  test("maps a service failure to a domain error", async () => {
    // Arrange
    const create = vi.fn().mockRejectedValue(new Error("network down"));
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act & Assert
    await expect(assistant.ask("pregunta", [], [], TODAY)).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("reports a refusal instead of returning an empty answer", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(buildMessage("", "refusal"));
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act & Assert
    await expect(assistant.ask("pregunta", [], [], TODAY)).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("treats a truncated answer as a failure instead of returning half a summary", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(
      buildMessage("Resumen a medias", "max_tokens"),
    );
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act & Assert
    await expect(assistant.ask("pregunta", [], [], TODAY)).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("treats an empty answer as a failure", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(buildMessage("   "));
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act & Assert
    await expect(assistant.ask("pregunta", [], [], TODAY)).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("sends enough budget to cover thinking plus a range summary", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(buildMessage("Respuesta."));
    const assistant = new AnthropicWorkAssistant(buildClient(create));

    // Act
    await assistant.ask("pregunta", [], [], TODAY);

    // Assert
    const request = create.mock.calls[0][0] as {
      max_tokens: number;
      output_config: { effort: string };
    };
    expect(request.max_tokens).toBeGreaterThanOrEqual(8192);
    expect(request.output_config.effort).toBe("medium");
  });

  test("pins the prompt contracts the answers depend on", () => {
    // Arrange & Act & Assert: the wording is a prompt contract, so dropping
    // it in a future prompt edit fails loudly here.
    expect(WORK_ASSISTANT_CONFIG.systemPrompt).toContain(
      "Weeks run Monday to Sunday",
    );
    expect(WORK_ASSISTANT_CONFIG.systemPrompt).toContain("never invent");
    expect(WORK_ASSISTANT_CONFIG.systemPrompt).toContain(
      "Answer in the language the question is written in",
    );
    expect(WORK_ASSISTANT_CONFIG.systemPrompt).toContain(
      "follow-up questions",
    );
    expect(WORK_ASSISTANT_CONFIG.systemPrompt).toContain(
      "unrelated to the consultant's work log, decline briefly",
    );
    expect(WORK_ASSISTANT_CONFIG.systemPrompt).toContain(FOLLOW_UP_MARKER);
  });
});
