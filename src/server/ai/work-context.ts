import { formatEpicLabel } from "@/lib/epic-label";
import type { WorkContextEntry } from "@/server/ai/work-assistant";
import type { listEntriesForRange } from "@/server/entries";

/** The rows `listEntriesForRange` returns, with ticket, epic and project. */
type EntryWithTicket = Awaited<ReturnType<typeof listEntriesForRange>>[number];

/**
 * Reduces a stored entry to the fields the assistant's context needs, labelled
 * the same way the interface labels them so answers read like the app.
 */
export function toWorkContextEntry(entry: EntryWithTicket): WorkContextEntry {
  return {
    date: entry.date,
    minutes: entry.minutes,
    project: entry.ticket.epic.project.name,
    epic: formatEpicLabel(entry.ticket.epic),
    ticket: entry.ticket.jiraKey
      ? `${entry.ticket.jiraKey} · ${entry.ticket.title}`
      : entry.ticket.title,
    shortDescription: entry.shortDescription,
    longDescription: entry.longDescription,
  };
}
