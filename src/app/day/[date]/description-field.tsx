"use client";

import { useState, useTransition } from "react";
import { enhanceDescriptionAction } from "@/app/day/[date]/ai-actions";
import { Button, ErrorMessage, Field, Input, Textarea } from "@/components/ui";
import type { EnhancementMode } from "@/server/ai/text-enhancer";

const MODE_LABELS: { mode: EnhancementMode; label: string }[] = [
  { mode: "both", label: "Formal en inglés" },
  { mode: "translate", label: "Solo traducir" },
  { mode: "formalize", label: "Solo formalizar" },
];

const TEXTAREA_ROWS = 3;

/**
 * A description input with an optional AI rewrite. The value is owned by the
 * parent form so that picking a ticket can pre-fill it; the suggestion is shown
 * beside the original and only replaces it when the user accepts.
 */
export function DescriptionField({
  name,
  label,
  hint,
  value,
  onValueChange,
  multiline = false,
  required = false,
  maxLength,
}: {
  name: string;
  label: string;
  hint?: string;
  value: string;
  onValueChange: (value: string) => void;
  multiline?: boolean;
  required?: boolean;
  maxLength?: number;
}) {
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function requestRewrite(mode: EnhancementMode) {
    setMenuOpen(false);
    startTransition(async () => {
      const result = await enhanceDescriptionAction(value, mode);
      setError(result.error);
      setSuggestion(result.suggestion);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Field label={label} hint={hint}>
        {multiline ? (
          <Textarea
            name={name}
            rows={TEXTAREA_ROWS}
            value={value}
            onChange={(event) => onValueChange(event.target.value)}
            required={required}
            maxLength={maxLength}
          />
        ) : (
          <Input
            name={name}
            value={value}
            onChange={(event) => onValueChange(event.target.value)}
            required={required}
            maxLength={maxLength}
          />
        )}
      </Field>

      <div
        className="relative self-start"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setMenuOpen(false);
          }
        }}
      >
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
          disabled={pending || value.trim() === ""}
          className="rounded-full border border-black/15 px-2.5 py-1 text-xs transition hover:bg-black/5 disabled:opacity-40 dark:border-white/20 dark:hover:bg-white/10"
        >
          {pending ? "Reescribiendo…" : "✦ Mejorar con IA"}
        </button>

        {menuOpen ? (
          <div
            role="menu"
            className="absolute z-10 mt-1 w-44 rounded-md border border-black/15 bg-background py-1 shadow-lg dark:border-white/20"
          >
            {MODE_LABELS.map((option) => (
              <button
                key={option.mode}
                type="button"
                role="menuitem"
                onClick={() => requestRewrite(option.mode)}
                className="block w-full px-3 py-1.5 text-left text-xs hover:bg-black/5 dark:hover:bg-white/10"
              >
                {option.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <ErrorMessage>{error}</ErrorMessage>

      {suggestion ? (
        <div className="rounded-md border border-black/15 p-3 dark:border-white/20">
          <p className="text-xs font-medium opacity-70">Sugerencia</p>
          <p className="mt-1 whitespace-pre-wrap text-sm">{suggestion}</p>
          <div className="mt-3 flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                onValueChange(suggestion);
                setSuggestion(null);
              }}
            >
              Usar esta versión
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => setSuggestion(null)}
            >
              Descartar
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
