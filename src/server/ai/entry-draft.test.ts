import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test, vi } from "vitest";
import { SHORT_DESCRIPTION_MAX_LENGTH } from "@/lib/constants";
import {
  AnthropicEntryDraftGenerator,
  buildEntryDraftPrompt,
  ENTRY_DRAFT_CONFIG,
} from "@/server/ai/entry-draft";

/** Minimal stand-in for the parts of the SDK the generator touches. */
function buildClient(parse: ReturnType<typeof vi.fn>): Anthropic {
  return { messages: { parse } } as unknown as Anthropic;
}

function buildMessage(
  parsedOutput: unknown,
  stopReason: string = "end_turn",
): unknown {
  return {
    parsed_output: parsedOutput,
    stop_reason: stopReason,
    usage: { input_tokens: 150, output_tokens: 80 },
  };
}

const DRAFT = {
  formalDescription:
    "Fixed the post_author bug on CNET so the Parsely metadata now reports the correct author.",
  oneLiner: "Fixed the CNET post_author bug affecting Parsely author metadata.",
};

describe("AnthropicEntryDraftGenerator", () => {
  test("returns the formal description and the one-liner", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(buildMessage(DRAFT));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    const result = await generator.draft("arreglé el bug del post_author en cnet");

    // Assert
    expect(result).toEqual(DRAFT);
  });

  test("includes the ticket key and title as context when provided", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(buildMessage(DRAFT));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    await generator.draft("arreglé el bug", {
      key: "CNG-42",
      title: "Parsely metadata",
    });

    // Assert
    const request = parse.mock.calls[0][0] as {
      messages: { content: string }[];
    };
    expect(request.messages[0].content).toContain("Ticket key: CNG-42");
    expect(request.messages[0].content).toContain(
      "Ticket title: Parsely metadata",
    );
    expect(request.messages[0].content).toContain("arreglé el bug");
  });

  test("omits the ticket lines when no ticket is given", () => {
    // Arrange & Act
    const prompt = buildEntryDraftPrompt("texto vago", null);

    // Assert
    expect(prompt).not.toContain("Ticket");
    expect(prompt).toContain("texto vago");
  });

  test("omits the key line for a manual ticket without one", () => {
    // Arrange & Act
    const prompt = buildEntryDraftPrompt("texto vago", {
      key: null,
      title: "Ajustes internos",
    });

    // Assert
    expect(prompt).not.toContain("Ticket key");
    expect(prompt).toContain("Ticket title: Ajustes internos");
  });

  test("lists the earlier entries on the ticket as context", () => {
    // Arrange & Act
    const prompt = buildEntryDraftPrompt(
      "seguí con los tests",
      { key: "CNG-42", title: "Parsely metadata" },
      [
        {
          date: "2026-08-11",
          oneLiner: "CNG-42: Fixed the Parsely author metadata on CNET.",
          formalDescription:
            "Fixed the post_author bug so Parsely reports the correct author.",
        },
        {
          date: "2026-08-10",
          oneLiner: "CNG-42: Investigated the Parsely metadata mismatch.",
          formalDescription: null,
        },
      ],
    );

    // Assert
    expect(prompt).toContain("Earlier entries on this ticket");
    expect(prompt).toContain(
      "2026-08-11\noneLiner: CNG-42: Fixed the Parsely author metadata on CNET.\nformalDescription: Fixed the post_author bug so Parsely reports the correct author.",
    );
    expect(prompt).toContain(
      "2026-08-10\noneLiner: CNG-42: Investigated the Parsely metadata mismatch.",
    );
    expect(prompt).toContain("Rough note:\nseguí con los tests");
  });

  test("omits the formalDescription line when the earlier entry has none", () => {
    // Arrange & Act
    const prompt = buildEntryDraftPrompt("texto", null, [
      { date: "2026-08-11", oneLiner: "Investigated the bug.", formalDescription: null },
    ]);

    // Assert
    expect(prompt).not.toContain("formalDescription:");
  });

  test("omits the earlier-entries block when there are none", () => {
    // Arrange & Act
    const prompt = buildEntryDraftPrompt("texto vago", null, []);

    // Assert
    expect(prompt).not.toContain("Earlier entries");
  });

  test("always opens the one-liner with the ticket key", async () => {
    // Arrange: the model ignores the key, the code still guarantees it.
    const parse = vi.fn().mockResolvedValue(buildMessage(DRAFT));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    const result = await generator.draft("texto", {
      key: "CNG-42",
      title: "Parsely metadata",
    });

    // Assert
    expect(result.oneLiner).toBe(`CNG-42: ${DRAFT.oneLiner}`);
  });

  test("never doubles a key the model wrote despite the instruction", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(
      buildMessage({ ...DRAFT, oneLiner: `CNG-42: ${DRAFT.oneLiner}` }),
    );
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    const result = await generator.draft("texto", {
      key: "CNG-42",
      title: "Parsely metadata",
    });

    // Assert
    expect(result.oneLiner).toBe(`CNG-42: ${DRAFT.oneLiner}`);
  });

  test("leaves the one-liner alone for a manual ticket without key", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(buildMessage(DRAFT));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    const result = await generator.draft("texto", {
      key: null,
      title: "Ajustes internos",
    });

    // Assert
    expect(result.oneLiner).toBe(DRAFT.oneLiner);
  });

  test("sends the earlier entries inside the request when provided", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(buildMessage(DRAFT));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    await generator.draft(
      "seguí con los tests",
      { key: "CNG-42", title: "Parsely metadata" },
      [
        {
          date: "2026-08-11",
          oneLiner: "CNG-42: Fixed the Parsely author metadata.",
          formalDescription: null,
        },
      ],
    );

    // Assert
    const request = parse.mock.calls[0][0] as {
      messages: { content: string }[];
    };
    expect(request.messages[0].content).toContain("Earlier entries");
    expect(request.messages[0].content).toContain("2026-08-11");
  });

  test("tells the model earlier entries are context, never today's work", () => {
    // Arrange & Act & Assert: prompt contract, like the ticket-key wording.
    expect(ENTRY_DRAFT_CONFIG.systemPrompt).toContain("only for continuity");
    expect(ENTRY_DRAFT_CONFIG.systemPrompt).toContain(
      "never attribute work from the earlier entries to today",
    );
  });

  test("tells the model the key is prepended by the code, not by it", () => {
    // Arrange & Act & Assert: the wording is a prompt contract, so dropping
    // it in a future prompt edit fails loudly here.
    expect(ENTRY_DRAFT_CONFIG.systemPrompt).toContain(
      "Do not put the ticket key inside the oneLiner",
    );
    expect(ENTRY_DRAFT_CONFIG.systemPrompt).toContain("Be specific");
  });

  test("instructs the model to write US English without em dashes", () => {
    // Arrange & Act & Assert: same prompt contract as the ticket reference.
    expect(ENTRY_DRAFT_CONFIG.systemPrompt).toContain("US English");
    expect(ENTRY_DRAFT_CONFIG.systemPrompt).toContain(
      "Never use em dashes or double hyphens",
    );
  });

  test("cuts an overlong one-liner at a word boundary within the field limit", async () => {
    // Arrange
    const longOneLiner = `${"word ".repeat(60)}tail`;
    const parse = vi.fn().mockResolvedValue(
      buildMessage({ ...DRAFT, oneLiner: longOneLiner }),
    );
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    const result = await generator.draft("texto");

    // Assert
    expect(result.oneLiner.length).toBeLessThanOrEqual(
      SHORT_DESCRIPTION_MAX_LENGTH,
    );
    expect(result.oneLiner.endsWith("word")).toBe(true);
  });

  test("rejects an empty input without calling the service", async () => {
    // Arrange
    const parse = vi.fn();
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act & Assert
    await expect(generator.draft("   ")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
    expect(parse).not.toHaveBeenCalled();
  });

  test("keeps the original text when the service fails", async () => {
    // Arrange
    const parse = vi.fn().mockRejectedValue(new Error("network down"));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act & Assert
    await expect(generator.draft("texto")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("reports a refusal instead of returning an empty draft", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(buildMessage(null, "refusal"));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act & Assert
    await expect(generator.draft("texto")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("treats a truncated answer as a failure instead of returning half a draft", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(buildMessage(DRAFT, "max_tokens"));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act & Assert
    await expect(generator.draft("texto")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("treats a missing or blank parsed output as a failure", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(
      buildMessage({ formalDescription: " ", oneLiner: "" }),
    );
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act & Assert
    await expect(generator.draft("texto")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("sends enough budget to cover thinking plus both drafted texts", async () => {
    // Arrange
    const parse = vi.fn().mockResolvedValue(buildMessage(DRAFT));
    const generator = new AnthropicEntryDraftGenerator(buildClient(parse));

    // Act
    await generator.draft("texto");

    // Assert
    const request = parse.mock.calls[0][0] as {
      max_tokens: number;
      output_config: { effort: string; format: unknown };
    };
    expect(request.max_tokens).toBeGreaterThanOrEqual(4096);
    expect(request.output_config.effort).toBe("low");
    expect(request.output_config.format).toBeDefined();
  });
});
