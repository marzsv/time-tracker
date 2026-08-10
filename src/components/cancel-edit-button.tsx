"use client";

/**
 * Discards an in-progress edit: resets the form to its server-rendered values
 * and folds the enclosing <details> panel back up. Assumes every edit form in
 * the app opens inside a <details>; forms with React-controlled fields must
 * also remount them via `onCancel`, because a native reset cannot reach state.
 */
export function CancelEditButton({ onCancel }: { onCancel?: () => void }) {
  return (
    <button
      type="reset"
      onClick={(event) => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        onCancel?.();
      }}
      className="cursor-pointer rounded-md px-3 py-2 text-sm opacity-70 transition hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/40 dark:focus-visible:ring-white/50"
    >
      Cancelar
    </button>
  );
}
