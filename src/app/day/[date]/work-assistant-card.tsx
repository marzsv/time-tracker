"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { askWorkAssistantAction } from "@/app/day/[date]/ai-actions";
import { CopyButton } from "@/components/copy-button";
import { Button, Card, ErrorMessage, Textarea } from "@/components/ui";
import type { AssistantExchange } from "@/server/ai/work-assistant";

/** Shortcuts for the questions the assistant exists to answer. */
const SUGGESTED_QUESTIONS = [
  "¿En qué trabajé la semana pasada?",
  "Dame un resumen de esta semana",
  "¿Cuántas horas llevo este mes y en qué proyectos?",
] as const;

/**
 * A conversation with the AI about the recent work log. Each question is sent
 * with the exchanges already answered, so follow-ups ("¿y la semana anterior?")
 * keep their thread. Read-only: asking never changes any data.
 */
export function WorkAssistantCard() {
  const [exchanges, setExchanges] = useState<AssistantExchange[]>([]);
  const [question, setQuestion] = useState("");
  // The question in flight, shown in the transcript while the answer arrives.
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const transcriptRef = useRef<HTMLDivElement>(null);

  // A chat is read from the bottom: the newest turn always scrolls into view.
  useEffect(() => {
    const transcript = transcriptRef.current;

    if (transcript) {
      transcript.scrollTop = transcript.scrollHeight;
    }
  }, [exchanges, pendingQuestion]);

  function ask(text: string) {
    const trimmed = text.trim();

    if (trimmed === "" || pending) {
      return;
    }

    // The input empties on send, as in any chat: the question is already
    // visible in the transcript while the answer is on its way.
    setPendingQuestion(trimmed);
    setQuestion("");

    startTransition(async () => {
      const result = await askWorkAssistantAction(trimmed, exchanges);
      setPendingQuestion(null);
      setError(result.error);

      const answer = result.answer;

      if (answer) {
        setExchanges((previous) => [
          ...previous,
          { question: trimmed, answer },
        ]);
      } else {
        // A failed question returns to the input so retrying is one click,
        // unless the user already started typing something else meanwhile.
        setQuestion((current) => (current === "" ? trimmed : current));
      }
    });
  }

  function resetConversation() {
    setExchanges([]);
    setPendingQuestion(null);
    setError(null);
    setQuestion("");
  }

  const hasConversation = exchanges.length > 0 || pendingQuestion !== null;

  return (
    <Card
      title="Pregúntale a la IA sobre tu trabajo"
      actions={
        exchanges.length > 0 ? (
          <button
            type="button"
            onClick={resetConversation}
            disabled={pending}
            className="text-xs opacity-70 transition hover:opacity-100 disabled:opacity-40"
          >
            Nueva conversación
          </button>
        ) : undefined
      }
    >
      {hasConversation ? (
        <div
          ref={transcriptRef}
          className="mb-3 flex max-h-96 flex-col gap-3 overflow-y-auto pr-1"
        >
          {exchanges.map((exchange, index) => (
            <div key={index} className="flex flex-col gap-2">
              <p className="max-w-[85%] self-end rounded-lg bg-black/8 px-3 py-2 text-sm dark:bg-white/15">
                {exchange.question}
              </p>
              <div className="max-w-[85%] self-start rounded-lg border border-black/15 p-3 dark:border-white/20">
                <p className="whitespace-pre-wrap text-sm">{exchange.answer}</p>
                <div className="mt-1 flex justify-end">
                  <CopyButton text={exchange.answer} />
                </div>
              </div>
            </div>
          ))}

          {pendingQuestion ? (
            <div className="flex flex-col gap-2">
              <p className="max-w-[85%] self-end rounded-lg bg-black/8 px-3 py-2 text-sm dark:bg-white/15">
                {pendingQuestion}
              </p>
              <p className="self-start text-sm opacity-60">Pensando…</p>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mb-3 flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={pending}
              onClick={() => ask(suggestion)}
              className="rounded-full border border-black/15 px-2.5 py-1 text-xs transition hover:bg-black/5 disabled:opacity-40 dark:border-white/20 dark:hover:bg-white/10"
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
        className="flex flex-col gap-3"
      >
        <Textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends the question, as in a chat; Shift+Enter breaks a line.
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              ask(question);
            }
          }}
          rows={2}
          placeholder={
            hasConversation
              ? "Haz una pregunta de seguimiento…"
              : "Ej. ¿Qué hice del 1 al 15 de julio? · ¿A qué tickets les dediqué más horas?"
          }
          aria-label="Pregunta sobre tu trabajo"
        />

        <Button
          type="submit"
          variant="secondary"
          disabled={pending || question.trim() === ""}
          className="self-start"
        >
          {pending ? "Pensando…" : "✦ Preguntar"}
        </Button>

        <ErrorMessage>{error}</ErrorMessage>
      </form>
    </Card>
  );
}
