"use client";

import { type ReactNode, useSyncExternalStore } from "react";
import { FORECAST_VIEW_STORAGE_KEY } from "@/lib/constants";

/** The two sides the forecast can be read from. */
export const FORECAST_VIEWS = ["work", "cash"] as const;

export type ForecastView = (typeof FORECAST_VIEWS)[number];

const DEFAULT_VIEW: ForecastView = "work";

const VIEW_LABELS: Record<ForecastView, string> = {
  work: "Por mes trabajado",
  cash: "Por mes de cobro",
};

function isForecastView(value: unknown): value is ForecastView {
  return FORECAST_VIEWS.some((view) => view === value);
}

const listeners = new Set<() => void>();

/**
 * The choice while storage is unavailable. With storage working it is never
 * read: the snapshot comes from storage so a reload keeps the view.
 */
let unstoredView: ForecastView = DEFAULT_VIEW;

function readView(): ForecastView {
  try {
    const stored = window.localStorage.getItem(FORECAST_VIEW_STORAGE_KEY);

    // Storage works, so it is the source of truth: anything unrecognised in it
    // is stale or foreign and reads as the default, not as a remembered choice.
    return isForecastView(stored) ? stored : DEFAULT_VIEW;
  } catch {
    return unstoredView;
  }
}

/** The server cannot know the choice; the client corrects it after hydration. */
function readServerView(): ForecastView {
  return DEFAULT_VIEW;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  return () => void listeners.delete(listener);
}

/** Switches the view and, best effort, remembers it across reloads. */
function setView(next: ForecastView): void {
  unstoredView = next;

  try {
    window.localStorage.setItem(FORECAST_VIEW_STORAGE_KEY, next);
  } catch {
    // Ignored: the choice simply will not survive a reload.
  }

  for (const listener of listeners) {
    listener();
  }
}

/**
 * Shows one of two server-rendered readings of the forecast and remembers
 * which. Both readings arrive already rendered, so switching never fetches;
 * the client only decides which subtree is on screen.
 */
export function ForecastViewSwitch({
  workView,
  cashView,
}: {
  workView: ReactNode;
  cashView: ReactNode;
}) {
  const view = useSyncExternalStore(subscribe, readView, readServerView);

  return (
    <div className="flex flex-col gap-6">
      <div
        role="group"
        aria-label="Vista del pronóstico"
        className="inline-flex w-fit rounded-md border border-black/15 p-0.5 text-sm dark:border-white/20"
      >
        {FORECAST_VIEWS.map((option) => {
          const isSelected = option === view;

          return (
            <button
              key={option}
              type="button"
              onClick={() => setView(option)}
              aria-pressed={isSelected}
              className={`rounded px-3 py-1.5 transition ${
                isSelected
                  ? "bg-foreground text-background"
                  : "opacity-70 hover:opacity-100"
              }`}
            >
              {VIEW_LABELS[option]}
            </button>
          );
        })}
      </div>

      {view === "cash" ? cashView : workView}
    </div>
  );
}
