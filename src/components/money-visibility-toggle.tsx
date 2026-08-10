"use client";

import { useSyncExternalStore } from "react";
import { MONEY_VISIBILITY_STORAGE_KEY } from "@/lib/constants";

/**
 * The dataset key behind the html[data-hide-money] selector in globals.css.
 * The attribute lives on <html> so plain CSS can blur every .money-amount,
 * chart ticks included, without each page knowing about the toggle.
 */
const HIDDEN_DATASET_KEY = "hideMoney";

const listeners = new Set<() => void>();

function readHidden(): boolean {
  return HIDDEN_DATASET_KEY in document.documentElement.dataset;
}

/** On the server nothing is hidden; the layout script restores the choice. */
function readServerHidden(): boolean {
  return false;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => void listeners.delete(listener);
}

/**
 * Flips the attribute and, best effort, remembers the choice. A browser with
 * storage disabled still hides the amounts; the choice just will not survive
 * a reload.
 */
function setHidden(next: boolean): void {
  if (next) {
    document.documentElement.dataset[HIDDEN_DATASET_KEY] = "";
  } else {
    delete document.documentElement.dataset[HIDDEN_DATASET_KEY];
  }

  try {
    if (next) {
      window.localStorage.setItem(MONEY_VISIBILITY_STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(MONEY_VISIBILITY_STORAGE_KEY);
    }
  } catch {
    // Ignored: the choice simply will not survive a reload.
  }

  for (const listener of listeners) {
    listener();
  }
}

function EyeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-4 w-4"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="h-4 w-4"
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
      <line x1="4" y1="4" x2="20" y2="20" />
    </svg>
  );
}

/**
 * The header eye: blurs every monetary figure in the interface, for working
 * with the tracker on a shared screen. The choice persists across reloads via
 * localStorage, restored before first paint by a script in the root layout.
 */
export function MoneyVisibilityToggle() {
  const hidden = useSyncExternalStore(subscribe, readHidden, readServerHidden);
  const label = hidden ? "Mostrar montos" : "Ocultar montos";

  return (
    <button
      type="button"
      onClick={() => setHidden(!hidden)}
      aria-pressed={hidden}
      aria-label={label}
      title={label}
      className="opacity-70 transition hover:opacity-100"
    >
      {hidden ? <EyeOffIcon /> : <EyeIcon />}
    </button>
  );
}
