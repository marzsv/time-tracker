"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Long enough to be read, short enough not to linger as stale state. */
const NOTICE_TIMEOUT_MS = 4000;

/**
 * A success note that appears each time `trigger` moves past zero and fades
 * out on its own, so a form can confirm a save without accumulating noise.
 */
export function TransientNotice({
  trigger,
  children,
}: {
  trigger: number;
  children: ReactNode;
}) {
  // Visibility is derived: shown while the latest trigger has not timed out.
  const [dismissedTrigger, setDismissedTrigger] = useState(0);
  const visible = trigger > 0 && trigger !== dismissedTrigger;

  useEffect(() => {
    if (trigger === 0) {
      return;
    }

    const timeout = setTimeout(
      () => setDismissedTrigger(trigger),
      NOTICE_TIMEOUT_MS,
    );

    return () => clearTimeout(timeout);
  }, [trigger]);

  if (!visible) {
    return null;
  }

  return (
    <span className="text-sm text-emerald-700 dark:text-emerald-400">
      {children}
    </span>
  );
}
