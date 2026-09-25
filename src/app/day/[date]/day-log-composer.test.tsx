// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { DayLogProposal, ProposedEntry } from "@/server/day-log";

/**
 * The composer imports both action modules, and those pull in Prisma, so both
 * are stubbed: these tests cover the review step in the browser only.
 *
 * `vi.hoisted` is required because `vi.mock` is lifted above the imports, so a
 * plain `const` would still be in its temporal dead zone when the factory runs.
 */
const { createEntriesAction, extractDayLogAction } = vi.hoisted(() => ({
  createEntriesAction: vi.fn(),
  extractDayLogAction: vi.fn(),
}));

vi.mock("@/app/day/[date]/actions", () => ({
  addEntryAction: vi.fn(),
  copyPreviousDayAction: vi.fn(),
  createEntriesAction,
  deleteEntryAction: vi.fn(),
  updateEntryAction: vi.fn(),
}));

vi.mock("@/app/day/[date]/ai-actions", () => ({
  draftEntryAction: vi.fn(),
  extractDayLogAction,
}));

const { DayLogComposer } = await import("@/app/day/[date]/day-log-composer");

const DATE = "2026-09-18";

const TICKETS = [
  {
    id: "ticket-1",
    groupLabel: "CNET · Launch Issues",
    label: "CNG-1683 · Clean up user assignment",
    title: "Clean up user assignment",
    jiraKey: "CNG-1683",
  },
];

const NOTE_LABEL = /qué hiciste hoy/i;
const EXTRACT_BUTTON = /extraer entries/i;
const HOURS_LABEL = /horas/i;

function buildEntry(overrides: Partial<ProposedEntry> = {}): ProposedEntry {
  return {
    hours: 8,
    shortDescription: "CNG-1683: Cleaned up the user assignment.",
    longDescription: null,
    ticket: {
      kind: "existing",
      ticketId: "ticket-1",
      jiraKey: "CNG-1683",
      label: "CNG-1683 · Clean up user assignment (CNET · Launch Issues)",
      matchedBy: "jiraKey",
    },
    notices: [],
    ...overrides,
  };
}

function buildProposal(entries: ProposedEntry[]): DayLogProposal {
  return {
    entries,
    totalHours: entries.reduce((total, entry) => total + entry.hours, 0),
    notices: [],
  };
}

/** Writes a note and runs the extraction, leaving the review rows on screen. */
async function extract(
  user: ReturnType<typeof userEvent.setup>,
  proposal: DayLogProposal,
) {
  extractDayLogAction.mockResolvedValue({ error: null, proposal });

  render(
    <DayLogComposer date={DATE} tickets={TICKETS} recentTicketIds={[]} />,
  );

  await user.type(screen.getByLabelText(NOTE_LABEL), "todo el día en CNG-1683");
  await user.click(screen.getByRole("button", { name: EXTRACT_BUTTON }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DayLogComposer", () => {
  test("cannot extract until the note says something", () => {
    // Arrange & Act
    render(
      <DayLogComposer date={DATE} tickets={TICKETS} recentTicketIds={[]} />,
    );

    // Assert
    expect(screen.getByRole("button", { name: EXTRACT_BUTTON })).toBeDisabled();
  });

  test("sends only the note and the page's date to the server", async () => {
    // Arrange
    const user = userEvent.setup();

    // Act
    await extract(user, buildProposal([buildEntry()]));

    // Assert
    expect(extractDayLogAction).toHaveBeenCalledWith(
      "todo el día en CNG-1683",
      DATE,
    );
  });

  test("shows one reviewable row per extracted task", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({ hours: 4 }),
      buildEntry({ hours: 4, shortDescription: "CNG-1683: Second task." }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    expect(screen.getAllByLabelText(HOURS_LABEL)).toHaveLength(2);
    expect(screen.getAllByText(/2 entries/).length).toBeGreaterThan(0);
  });

  test("reflects an edited duration in the proposed total", async () => {
    // Arrange
    const user = userEvent.setup();
    await extract(user, buildProposal([buildEntry({ hours: 8 })]));

    // Act
    const hours = screen.getByLabelText(HOURS_LABEL);
    await user.clear(hours);
    await user.type(hours, "5");

    // Assert
    expect(screen.getByText(/5 h/)).toBeInTheDocument();
  });

  test("flags a day that adds up to more than a working day", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({ hours: 8 }),
      buildEntry({ hours: 8 }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    expect(screen.getByText(/más de 8 h/)).toBeInTheDocument();
  });

  test("drops a task the user removed from the review", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({ hours: 4 }),
      buildEntry({ hours: 4 }),
    ]);
    await extract(user, proposal);

    // Act
    await user.click(
      screen.getAllByRole("button", { name: /quitar esta tarea/i })[0],
    );

    // Assert
    expect(screen.getAllByLabelText(HOURS_LABEL)).toHaveLength(1);
  });

  test("warns that a ticket the note named will be created", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({
        ticket: {
          kind: "new",
          jiraKey: "CNG-9999",
          title: "Fix the checkout totals",
          epicId: "epic-1",
          projectName: "CNET",
        },
      }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    expect(screen.getByText(/CNG-9999 no existe todavía/)).toBeInTheDocument();
    expect(screen.getByText(/se creará en CNET/)).toBeInTheDocument();
    expect(screen.getByLabelText(/ticket nuevo/i)).toHaveValue(
      "Fix the checkout totals",
    );
  });

  test("submits the title the user edited for the ticket to create", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({
        ticket: {
          kind: "new",
          jiraKey: "CNG-9999",
          title: "Fix the checkout totals",
          epicId: "epic-1",
          projectName: "CNET",
        },
      }),
    ]);
    await extract(user, proposal);

    // Act
    const title = screen.getByLabelText(/ticket nuevo/i);
    await user.clear(title);
    await user.type(title, "Correct the checkout totals");

    // Assert
    const form = document.querySelector("form") as HTMLFormElement;
    const data = new FormData(form);
    expect(data.get("tasks.0.newJiraKey")).toBe("CNG-9999");
    expect(data.get("tasks.0.epicId")).toBe("epic-1");
    expect(data.get("tasks.0.newTicketTitle")).toBe(
      "Correct the checkout totals",
    );
  });

  test("lets the user pick an existing ticket instead of creating one", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({
        ticket: {
          kind: "new",
          jiraKey: "CNG-9999",
          title: "Fix the checkout totals",
          epicId: "epic-1",
          projectName: "CNET",
        },
      }),
    ]);
    await extract(user, proposal);

    // Act
    await user.click(
      screen.getByRole("button", { name: /elegir un ticket existente/i }),
    );

    // Assert
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(screen.queryByLabelText(/ticket nuevo/i)).not.toBeInTheDocument();
  });

  test("blocks saving while a row has no ticket to log against", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({
        ticket: { kind: "unresolved", query: "el importador" },
      }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    expect(screen.getByRole("button", { name: /^Guardar/ })).toBeDisabled();
    expect(
      screen.getByText(/No se pudo deducir el ticket/),
    ).toBeInTheDocument();
  });

  test("keeps saving available when every row resolved", async () => {
    // Arrange
    const user = userEvent.setup();

    // Act
    await extract(user, buildProposal([buildEntry()]));

    // Assert
    expect(screen.getByRole("button", { name: /^Guardar/ })).toBeEnabled();
  });

  test("explains why a duration differs from what the note said", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({ notices: ["ROUNDED_TO_QUARTER_HOUR"] }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    expect(screen.getByText(/Redondeado al cuarto de hora/)).toBeInTheDocument();
  });

  test("shows the error instead of a proposal when the extraction fails", async () => {
    // Arrange
    const user = userEvent.setup();
    extractDayLogAction.mockResolvedValue({
      error: "Falta ANTHROPIC_API_KEY en el archivo .env.",
      proposal: null,
    });
    render(
      <DayLogComposer date={DATE} tickets={TICKETS} recentTicketIds={[]} />,
    );
    await user.type(screen.getByLabelText(NOTE_LABEL), "algo");

    // Act
    await user.click(screen.getByRole("button", { name: EXTRACT_BUTTON }));

    // Assert
    expect(screen.getByText(/Falta ANTHROPIC_API_KEY/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Guardar/ })).toBeNull();
  });

  test("discarding the proposal leaves nothing to save", async () => {
    // Arrange
    const user = userEvent.setup();
    await extract(user, buildProposal([buildEntry()]));

    // Act
    await user.click(screen.getByRole("button", { name: "Descartar" }));

    // Assert
    expect(screen.queryByRole("button", { name: /^Guardar/ })).toBeNull();
  });

  test("names every row it submits with its own index", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({ hours: 4 }),
      buildEntry({ hours: 4, shortDescription: "CNG-1683: Second task." }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    const form = document.querySelector("form") as HTMLFormElement;
    const data = new FormData(form);
    expect(data.get("taskCount")).toBe("2");
    expect(data.get("date")).toBe(DATE);
    expect(data.get("tasks.0.ticketId")).toBe("ticket-1");
    expect(data.get("tasks.1.shortDescription")).toBe(
      "CNG-1683: Second task.",
    );
  });

  test("warns when a fuzzy mention picked the ticket", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({
        ticket: {
          kind: "existing",
          ticketId: "ticket-1",
          jiraKey: "CNG-1683",
          label: "CNG-1683 · Clean up user assignment",
          matchedBy: "hint",
        },
      }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    expect(screen.getByText(/Coincidencia por texto/)).toBeInTheDocument();
  });

  test("says when work with no ticket went to the general bucket", async () => {
    // Arrange
    const user = userEvent.setup();
    const proposal = buildProposal([
      buildEntry({
        ticket: {
          kind: "existing",
          ticketId: "ticket-1",
          jiraKey: null,
          label: "General work (CNET · General)",
          matchedBy: "generalWork",
        },
      }),
    ]);

    // Act
    await extract(user, proposal);

    // Assert
    expect(screen.getByText(/va a trabajo general/)).toBeInTheDocument();
  });
});
