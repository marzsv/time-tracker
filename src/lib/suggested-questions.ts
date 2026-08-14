/**
 * The ready-made questions the assistant's empty state offers. Built from the
 * recent log with plain heuristics, no AI call: the most recently touched
 * ticket and the busiest project are what the user most plausibly asks about
 * first, and the fixed defaults fill whatever the log cannot personalise.
 */

/** Fallback chips when the log is too empty to personalise them. */
export const DEFAULT_SUGGESTED_QUESTIONS: readonly string[] = [
  "¿En qué trabajé la semana pasada?",
  "Dame un resumen de esta semana",
  "¿Cuántas horas llevo este mes y en qué proyectos?",
];

/** How many chips the empty state offers. */
export const SUGGESTED_QUESTIONS_COUNT = 3;

/**
 * How far back the personalising heuristics look, in days. Two weeks covers
 * the current stretch of work without dredging up a ticket long since closed.
 */
export const SUGGESTION_LOOKBACK_DAYS = 14;

/** The slice of an entry the suggestion heuristics read. */
export interface SuggestionEntry {
  date: Date;
  minutes: number;
  project: string;
  ticketLabel: string;
}

/** The first day of the window the heuristics read. */
export function suggestionLookbackStart(today: Date): Date {
  const start = new Date(today.getTime());
  start.setUTCDate(start.getUTCDate() - SUGGESTION_LOOKBACK_DAYS);

  return start;
}

/** The ticket of the most recent entry; later entries win a same-day tie. */
function findLatestTicketLabel(entries: SuggestionEntry[]): string | null {
  let latest: SuggestionEntry | null = null;

  for (const entry of entries) {
    if (!latest || entry.date.getTime() >= latest.date.getTime()) {
      latest = entry;
    }
  }

  return latest ? latest.ticketLabel : null;
}

/** The project with the most minutes in the window. */
function findTopProject(entries: SuggestionEntry[]): string | null {
  const minutesByProject = new Map<string, number>();

  for (const entry of entries) {
    minutesByProject.set(
      entry.project,
      (minutesByProject.get(entry.project) ?? 0) + entry.minutes,
    );
  }

  let topProject: string | null = null;
  let topMinutes = 0;

  for (const [project, minutes] of minutesByProject) {
    if (minutes > topMinutes) {
      topProject = project;
      topMinutes = minutes;
    }
  }

  return topProject;
}

/**
 * Builds the empty-state chips from the recent entries. Personalised questions
 * go first, defaults fill the remaining slots, so there are always exactly
 * SUGGESTED_QUESTIONS_COUNT chips even on an empty database.
 */
export function buildSuggestedQuestions(entries: SuggestionEntry[]): string[] {
  const questions: string[] = [];

  const latestTicket = findLatestTicketLabel(entries);

  if (latestTicket) {
    questions.push(`¿En qué quedó ${latestTicket}?`);
  }

  const topProject = findTopProject(entries);

  if (topProject) {
    questions.push(`¿Cuántas horas llevo en ${topProject} este mes?`);
  }

  for (const question of DEFAULT_SUGGESTED_QUESTIONS) {
    if (!questions.includes(question)) {
      questions.push(question);
    }
  }

  return questions.slice(0, SUGGESTED_QUESTIONS_COUNT);
}
