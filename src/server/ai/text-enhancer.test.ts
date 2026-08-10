import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, test, vi } from "vitest";
import {
  AnthropicTextEnhancer,
  buildEnhancementPrompt,
  ENHANCER_CONFIG,
} from "@/server/ai/text-enhancer";

/** Minimal stand-in for the parts of the SDK the enhancer touches. */
function buildClient(
  create: ReturnType<typeof vi.fn>,
): Anthropic {
  return { messages: { create } } as unknown as Anthropic;
}

function buildMessage(
  content: unknown[],
  stopReason: string = "end_turn",
): unknown {
  return {
    content,
    stop_reason: stopReason,
    usage: { input_tokens: 120, output_tokens: 45 },
  };
}

describe("AnthropicTextEnhancer", () => {
  test("returns the rewritten text", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(
      buildMessage([{ type: "text", text: "Implemented the checkout flow." }]),
    );
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act
    const result = await enhancer.enhance("arreglé el checkout", "both");

    // Assert
    expect(result).toBe("Implemented the checkout flow.");
  });

  test("ignores thinking blocks when reading the answer", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(
      buildMessage([
        { type: "thinking", thinking: "" },
        { type: "text", text: "Reviewed the payment integration." },
      ]),
    );
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act
    const result = await enhancer.enhance("revisé pagos", "translate");

    // Assert
    expect(result).toBe("Reviewed the payment integration.");
  });

  test("sends a different instruction per mode", async () => {
    // Arrange
    const create = vi
      .fn()
      .mockResolvedValue(buildMessage([{ type: "text", text: "ok" }]));
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act
    await enhancer.enhance("texto", "formalize");
    await enhancer.enhance("texto", "translate");

    // Assert
    const [formalize, translate] = create.mock.calls.map(
      (call) => call[0].messages[0].content as string,
    );
    expect(formalize).toContain("formal");
    expect(translate).toContain("Translate");
  });

  test("keeps the original text when the service fails", async () => {
    // Arrange
    const create = vi.fn().mockRejectedValue(new Error("network down"));
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act & Assert
    await expect(enhancer.enhance("texto", "both")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("reports a refusal instead of returning empty text", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(buildMessage([], "refusal"));
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act & Assert
    await expect(enhancer.enhance("texto", "both")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("treats a truncated answer as a failure instead of returning half a sentence", async () => {
    // Arrange
    const create = vi.fn().mockResolvedValue(
      buildMessage([{ type: "text", text: "Implemented the check" }], "max_tokens"),
    );
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act & Assert
    await expect(enhancer.enhance("texto", "both")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
  });

  test("sends enough budget to cover thinking plus the rewritten text", async () => {
    // Arrange
    const create = vi
      .fn()
      .mockResolvedValue(buildMessage([{ type: "text", text: "ok" }]));
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act
    await enhancer.enhance("texto", "both");

    // Assert
    const request = create.mock.calls[0][0] as {
      max_tokens: number;
      output_config: { effort: string };
    };
    expect(request.max_tokens).toBeGreaterThanOrEqual(4096);
    expect(request.output_config.effort).toBe("low");
  });

  test("reports the stop reason and token usage for diagnostics", async () => {
    // Arrange
    const create = vi
      .fn()
      .mockResolvedValue(buildMessage([{ type: "text", text: "Reviewed." }]));
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act
    const outcome = await enhancer.enhanceDetailed("revisé", "translate");

    // Assert
    expect(outcome).toEqual({
      text: "Reviewed.",
      stopReason: "end_turn",
      inputTokens: 120,
      outputTokens: 45,
    });
  });

  test("instructs the model to write US English without em dashes", () => {
    // Arrange & Act & Assert: the wording is a prompt contract, so dropping
    // it in a future prompt edit fails loudly here.
    expect(ENHANCER_CONFIG.systemPrompt).toContain(
      "Never use em dashes or double hyphens",
    );
    expect(buildEnhancementPrompt("texto", "translate")).toContain(
      "US English",
    );
    expect(buildEnhancementPrompt("texto", "both")).toContain("US English");
  });

  test("rejects an empty input without calling the service", async () => {
    // Arrange
    const create = vi.fn();
    const enhancer = new AnthropicTextEnhancer(buildClient(create));

    // Act & Assert
    await expect(enhancer.enhance("   ", "both")).rejects.toMatchObject({
      code: "AI_REQUEST_FAILED",
    });
    expect(create).not.toHaveBeenCalled();
  });
});
