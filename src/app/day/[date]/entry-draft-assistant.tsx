"use client";

import { useState, useTransition } from "react";
import { draftEntryAction } from "@/app/day/[date]/ai-actions";
import { CopyButton } from "@/components/copy-button";
import { Button, ErrorMessage } from "@/components/ui";
import type { EntryDraft, TicketRef } from "@/server/ai/entry-draft";

/**
 * Turns a rough note into the two texts an entry needs: a formal description
 * and a one-liner ready to paste into the employer's time-tracking system.
 * The draft is only shown; nothing changes until the user applies it.
 */
export function EntryDraftAssistant({
  sourceText,
  ticket,
  onApply,
}: {
  /** The rough note to draft from, owned by the parent form. */
  sourceText: string;
  /** Selected ticket: its key opens the one-liner, its title is context. */
  ticket: TicketRef | null;
  /** Called when the user accepts the draft, with both texts. */
  onApply: (draft: EntryDraft) => void;
}) {
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function requestDraft() {
    startTransition(async () => {
      const result = await draftEntryAction(sourceText, ticket);
      setError(result.error);
      setDraft(result.draft);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={requestDraft}
        disabled={pending || sourceText.trim() === ""}
        className="self-start rounded-full border border-black/15 px-2.5 py-1 text-xs transition hover:bg-black/5 disabled:opacity-40 dark:border-white/20 dark:hover:bg-white/10"
      >
        {pending ? "Redactando…" : "✦ Generar descripción formal + one-liner"}
      </button>

      <ErrorMessage>{error}</ErrorMessage>

      {draft ? (
        <div className="flex flex-col gap-3 rounded-md border border-black/15 p-3 dark:border-white/20">
          <div>
            <p className="text-xs font-medium opacity-70">Descripción formal</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">
              {draft.formalDescription}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium opacity-70">
              One-liner para el sistema del empleador
            </p>
            <div className="mt-1 flex items-start justify-between gap-2">
              <p className="text-sm">{draft.oneLiner}</p>
              <CopyButton text={draft.oneLiner} />
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                onApply(draft);
                setDraft(null);
              }}
            >
              Usar en el entry
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => setDraft(null)}
            >
              Descartar
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
