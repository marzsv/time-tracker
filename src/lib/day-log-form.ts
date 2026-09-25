/** One reviewed row of the composer, as the form serialises it. */
export interface ProposedEntryForm {
  ticketId: string;
  hours: number;
  shortDescription: string;
  longDescription: string | null;
  /** Set instead of `ticketId` when the row creates the ticket it logs against. */
  newTicket: NewTicketForm | null;
}

export interface NewTicketForm {
  jiraKey: string;
  title: string;
  epicId: string;
}

/**
 * Reads the composer's rows back out of the submitted form. The fields are
 * indexed (`tasks.0.hours`) because the number of rows is only known once the
 * note has been read.
 */
export function readProposedEntries(formData: FormData): ProposedEntryForm[] {
  const count = Number(formData.get("taskCount") ?? 0);
  const rows: ProposedEntryForm[] = [];

  for (let index = 0; index < count; index += 1) {
    const field = (name: string) =>
      String(formData.get(`tasks.${index}.${name}`) ?? "").trim();

    const longDescription = field("longDescription");
    const jiraKey = field("newJiraKey");
    const epicId = field("epicId");

    rows.push({
      ticketId: field("ticketId"),
      hours: Number(formData.get(`tasks.${index}.hours`)),
      shortDescription: field("shortDescription"),
      longDescription: longDescription === "" ? null : longDescription,
      newTicket:
        jiraKey !== "" && epicId !== ""
          ? { jiraKey, title: field("newTicketTitle") || jiraKey, epicId }
          : null,
    });
  }

  return rows;
}

/**
 * The tickets a submitted day would create, one per key.
 *
 * A note can mention the same unknown ticket twice ("2 h en CNG-9999 y luego
 * otra hora en CNG-9999"), and `jiraKey` is unique, so creating one per row
 * would fail the whole batch on the second insert.
 */
export function uniqueTicketCreations(
  rows: readonly ProposedEntryForm[],
): NewTicketForm[] {
  const byKey = new Map<string, NewTicketForm>();

  for (const row of rows) {
    if (row.newTicket && !byKey.has(row.newTicket.jiraKey)) {
      byKey.set(row.newTicket.jiraKey, row.newTicket);
    }
  }

  return [...byKey.values()];
}
