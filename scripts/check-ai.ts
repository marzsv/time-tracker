/**
 * One-shot check of the AI rewrite against the real Anthropic API.
 *
 * It exercises the exact same class the application uses, so a green run here
 * means the feature works end to end on the server side — not a stub of it.
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check
 *   ANTHROPIC_API_KEY=sk-ant-... npm run ai:check -- "arreglé el checkout" both
 *
 * The key is read from the environment and never printed.
 */
import "dotenv/config";
import Anthropic from "@anthropic-ai/sdk";
import {
  AnthropicTextEnhancer,
  buildEnhancementPrompt,
  ENHANCEMENT_MODES,
  ENHANCER_CONFIG,
  type EnhancementMode,
} from "@/server/ai/text-enhancer";
import { isDomainError } from "@/server/errors";

const DEFAULT_TEXT =
  "arreglé el bug del post_author en cnet, ahora la metadata de parsely usa el autor correcto";

const DEFAULT_MODE: EnhancementMode = "both";

const EXIT_FAILURE = 1;

function isEnhancementMode(value: string): value is EnhancementMode {
  return (ENHANCEMENT_MODES as readonly string[]).includes(value);
}

function readArguments(): { text: string; mode: EnhancementMode } {
  const [rawText, rawMode] = process.argv.slice(2);
  const mode = rawMode ?? DEFAULT_MODE;

  if (!isEnhancementMode(mode)) {
    throw new Error(
      `Modo inválido: "${mode}". Opciones: ${ENHANCEMENT_MODES.join(", ")}`,
    );
  }

  return { text: rawText?.trim() || DEFAULT_TEXT, mode };
}

function separator(title: string): void {
  console.log(`\n─── ${title} ${"─".repeat(Math.max(0, 60 - title.length))}`);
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

  const { text, mode } = readArguments();

  separator("PETICIÓN");
  console.log(`model       : ${ENHANCER_CONFIG.model}`);
  console.log(`max_tokens  : ${ENHANCER_CONFIG.maxTokens}`);
  console.log(`effort      : ${ENHANCER_CONFIG.effort}`);
  console.log(`thinking    : por defecto (adaptativo en Opus 5)`);
  console.log(`modo        : ${mode}`);
  console.log(`\nsystem:\n${ENHANCER_CONFIG.systemPrompt}`);
  console.log(`\nuser:\n${buildEnhancementPrompt(text, mode)}`);

  const enhancer = new AnthropicTextEnhancer(new Anthropic({ apiKey }));
  const startedAt = Date.now();

  try {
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
    separator("FALLÓ");

    if (isDomainError(error)) {
      console.error(`código : ${error.code}`);
      console.error(`mensaje: ${error.message}`);
      console.error(
        "\nEste es el mensaje que vería el usuario en la interfaz.",
      );
    } else {
      console.error(error);
    }

    process.exitCode = EXIT_FAILURE;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = EXIT_FAILURE;
});
