"use client";

import { useState, useTransition } from "react";
import { askWorkAssistantAction } from "@/app/day/[date]/ai-actions";
import { CopyButton } from "@/components/copy-button";
import { Button, Card, ErrorMessage, Textarea } from "@/components/ui";

/** Shortcuts for the questions the assistant exists to answer. */
const SUGGESTED_QUESTIONS = [
  "¿En qué trabajé la semana pasada?",
  "Dame un resumen de esta semana",
  "¿Cuántas horas llevo este mes y en qué proyectos?",
] as const;

/**
 * Free-form questions about the recent work log, answered by the AI with the
 * last weeks of entries as context. Read-only: asking never changes any data.
 */
export function WorkAssistantCard() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  // The question the visible answer belongs to, since `question` keeps editing.
  const [answeredQuestion, setAnsweredQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function ask(text: string) {
    const trimmed = text.trim();

    if (trimmed === "" || pending) {
      return;
    }

    startTransition(async () => {
      const result = await askWorkAssistantAction(trimmed);
      setError(result.error);
      setAnswer(result.answer);
      setAnsweredQuestion(result.answer ? trimmed : null);
    });
  }

  return (
    <Card title="Pregúntale a la IA sobre tu trabajo">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={pending}
              onClick={() => {
                setQuestion(suggestion);
                ask(suggestion);
              }}
              className="rounded-full border border-black/15 px-2.5 py-1 text-xs transition hover:bg-black/5 disabled:opacity-40 dark:border-white/20 dark:hover:bg-white/10"
            >
              {suggestion}
            </button>
          ))}
        </div>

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
          placeholder="Ej. ¿Qué hice del 1 al 15 de julio? · ¿A qué tickets les dediqué más horas?"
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

      {answer ? (
        <div className="mt-3 flex flex-col gap-2 rounded-md border border-black/15 p-3 dark:border-white/20">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium opacity-70">{answeredQuestion}</p>
            <CopyButton text={answer} />
          </div>
          <p className="whitespace-pre-wrap text-sm">{answer}</p>
        </div>
      ) : null}
    </Card>
  );
}
