import { ZodError } from "zod";
import { isDomainError } from "@/server/errors";

/** Shape returned by every server action so the forms can render errors inline. */
export interface ActionState {
  error: string | null;
  /**
   * Incremented on every successful run. Forms key their fields on it so they
   * reset after saving without needing to distinguish "never submitted" from
   * "submitted and succeeded".
   */
  succeeded: number;
}

export const EMPTY_ACTION_STATE: ActionState = { error: null, succeeded: 0 };

export function succeeded(previous: ActionState): ActionState {
  return { error: null, succeeded: previous.succeeded + 1 };
}

export function failed(previous: ActionState, error: unknown): ActionState {
  return { error: toActionError(error), succeeded: previous.succeeded };
}

/**
 * Turns a thrown value into a message for the user. Business rules and
 * validation carry their own wording; anything else is a bug and stays generic.
 */
export function toActionError(error: unknown): string {
  if (isDomainError(error)) {
    return error.message;
  }

  if (error instanceof ZodError) {
    return error.issues.map((issue) => issue.message).join(". ");
  }

  console.error(error);

  return "Ocurrió un error inesperado.";
}
