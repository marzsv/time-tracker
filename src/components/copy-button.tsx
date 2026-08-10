"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Long enough to confirm the copy, short enough not to linger as stale state. */
const FEEDBACK_TIMEOUT_MS = 2000;

type CopyState = "idle" | "copied" | "failed";

const STATE_LABELS: Record<CopyState, string> = {
  idle: "Copiar",
  copied: "Copiado ✓",
  failed: "No se pudo copiar",
};

/**
 * Clipboard state machine shared by every copy affordance: write the text,
 * confirm or report the failure inline, then fall back to idle.
 */
function useCopyToClipboard(text: string) {
  const [state, setState] = useState<CopyState>("idle");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }

    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(
      () => setState("idle"),
      FEEDBACK_TIMEOUT_MS,
    );
  }

  return { state, copy };
}

/**
 * Puts a text on the clipboard and confirms it inline. Used wherever a
 * one-liner has to travel into another system by paste.
 */
export function CopyButton({
  text,
  label = STATE_LABELS.idle,
}: {
  text: string;
  label?: string;
}) {
  const { state, copy } = useCopyToClipboard(text);

  return (
    <button
      type="button"
      onClick={copy}
      className="shrink-0 cursor-pointer rounded-full border border-black/15 px-2.5 py-1 text-xs transition hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
    >
      {state === "idle" ? label : STATE_LABELS[state]}
    </button>
  );
}

/**
 * Makes a line of text its own copy target: clicking it puts `text` on the
 * clipboard and confirms in place. For dense lists where a separate button
 * would not fit.
 */
export function CopyOnClick({
  text,
  title,
  className = "",
  children,
}: {
  text: string;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  const { state, copy } = useCopyToClipboard(text);

  return (
    <button
      type="button"
      onClick={copy}
      title={title}
      className={`block w-full cursor-pointer truncate text-left transition hover:opacity-100 ${className}`}
    >
      {state === "idle" ? children : STATE_LABELS[state]}
    </button>
  );
}
