import { describe, expect, test } from "vitest";
import {
  readProposedEntries,
  uniqueTicketCreations,
  type ProposedEntryForm,
} from "@/lib/day-log-form";

/** Builds the form data the composer submits for the given rows. */
function buildFormData(
  rows: Record<string, string>[],
  taskCount: number = rows.length,
): FormData {
  const formData = new FormData();
  formData.set("taskCount", String(taskCount));

  rows.forEach((row, index) => {
    for (const [name, value] of Object.entries(row)) {
      formData.set(`tasks.${index}.${name}`, value);
    }
  });

  return formData;
}

function buildRow(
  overrides: Partial<ProposedEntryForm> = {},
): ProposedEntryForm {
  return {
    ticketId: "ticket-1",
    hours: 4,
    shortDescription: "Work",
    longDescription: null,
    newTicket: null,
    ...overrides,
  };
}

describe("readProposedEntries", () => {
  test("reads every indexed row the composer submitted", () => {
    // Arrange
    const formData = buildFormData([
      { ticketId: "ticket-1", hours: "3", shortDescription: "First" },
      { ticketId: "ticket-2", hours: "5", shortDescription: "Second" },
    ]);

    // Act
    const rows = readProposedEntries(formData);

    // Assert
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      ticketId: "ticket-2",
      hours: 5,
      shortDescription: "Second",
    });
  });

  test("reads an empty long description as none at all", () => {
    // Arrange
    const formData = buildFormData([
      {
        ticketId: "ticket-1",
        hours: "8",
        shortDescription: "Work",
        longDescription: "   ",
      },
    ]);

    // Act
    const [row] = readProposedEntries(formData);

    // Assert
    expect(row.longDescription).toBeNull();
  });

  test("reads a row that creates its own ticket", () => {
    // Arrange
    const formData = buildFormData([
      {
        hours: "2",
        shortDescription: "Work",
        newJiraKey: "CNG-9999",
        newTicketTitle: "Fix the checkout totals",
        epicId: "epic-1",
      },
    ]);

    // Act
    const [row] = readProposedEntries(formData);

    // Assert
    expect(row.newTicket).toEqual({
      jiraKey: "CNG-9999",
      title: "Fix the checkout totals",
      epicId: "epic-1",
    });
  });

  test("falls back to the key when the title was cleared", () => {
    // Arrange
    const formData = buildFormData([
      {
        hours: "2",
        shortDescription: "Work",
        newJiraKey: "CNG-9999",
        newTicketTitle: "",
        epicId: "epic-1",
      },
    ]);

    // Act
    const [row] = readProposedEntries(formData);

    // Assert
    expect(row.newTicket?.title).toBe("CNG-9999");
  });

  test("ignores a new ticket with nowhere to live", () => {
    // Arrange: without an epic there is no project to create it under.
    const formData = buildFormData([
      {
        ticketId: "ticket-1",
        hours: "2",
        shortDescription: "Work",
        newJiraKey: "CNG-9999",
        epicId: "",
      },
    ]);

    // Act
    const [row] = readProposedEntries(formData);

    // Assert
    expect(row.newTicket).toBeNull();
    expect(row.ticketId).toBe("ticket-1");
  });

  test("reads nothing from a form with no rows", () => {
    // Act
    const rows = readProposedEntries(buildFormData([]));

    // Assert
    expect(rows).toEqual([]);
  });
});

describe("uniqueTicketCreations", () => {
  test("creates one ticket for a key the note mentioned twice", () => {
    // Arrange
    const newTicket = {
      jiraKey: "CNG-9999",
      title: "Fix the checkout totals",
      epicId: "epic-1",
    };
    const rows = [
      buildRow({ ticketId: "", newTicket }),
      buildRow({ ticketId: "", newTicket }),
    ];

    // Act
    const creations = uniqueTicketCreations(rows);

    // Assert
    expect(creations).toEqual([newTicket]);
  });

  test("creates nothing when every row points at an existing ticket", () => {
    // Arrange
    const rows = [buildRow(), buildRow()];

    // Act
    const creations = uniqueTicketCreations(rows);

    // Assert
    expect(creations).toEqual([]);
  });

  test("keeps distinct keys apart", () => {
    // Arrange
    const rows = [
      buildRow({
        ticketId: "",
        newTicket: { jiraKey: "CNG-1", title: "One", epicId: "epic-1" },
      }),
      buildRow({
        ticketId: "",
        newTicket: { jiraKey: "CNG-2", title: "Two", epicId: "epic-1" },
      }),
    ];

    // Act
    const creations = uniqueTicketCreations(rows);

    // Assert
    expect(creations.map((creation) => creation.jiraKey)).toEqual([
      "CNG-1",
      "CNG-2",
    ]);
  });
});
