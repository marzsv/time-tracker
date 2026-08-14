// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

/**
 * The form modules import the server actions, and those pull in Prisma, so
 * both action modules are stubbed: these tests cover the browser layer only.
 *
 * `vi.hoisted` is required because `vi.mock` is lifted above the imports, so a
 * plain `const` would still be in its temporal dead zone when the factory runs.
 */
const { addEntryAction, draftEntryAction } = vi.hoisted(() => ({
  addEntryAction: vi.fn(),
  draftEntryAction: vi.fn(),
}));

vi.mock("@/app/day/[date]/actions", () => ({
  addEntryAction,
  copyPreviousDayAction: vi.fn(),
  deleteEntryAction: vi.fn(),
  updateEntryAction: vi.fn(),
}));

vi.mock("@/app/day/[date]/ai-actions", () => ({ draftEntryAction }));

const { AddEntryForm } = await import("@/app/day/[date]/entry-forms");

const TICKETS = [
  {
    id: "ticket-1",
    groupLabel: "CNET · Launch Issues",
    label: "CNG-1683 · Clean up user assignment",
    title: "Clean up user assignment",
    jiraKey: "CNG-1683",
  },
];

const SHORT_DESCRIPTION_LABEL = /descripción breve/i;

const NOTE_LABEL = /nota para la ia/i;

describe("AddEntryForm", () => {
  test("canceling clears the typed fields, including the assistant note", async () => {
    // Arrange
    const user = userEvent.setup();
    render(
      <AddEntryForm date="2026-08-14" tickets={TICKETS} recentTicketIds={[]} />,
    );
    await user.type(
      screen.getByLabelText(SHORT_DESCRIPTION_LABEL),
      "una nota a medias",
    );
    await user.type(screen.getByLabelText(NOTE_LABEL), "borrador de nota");

    // Act
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    // Assert
    expect(screen.getByLabelText(SHORT_DESCRIPTION_LABEL)).toHaveValue("");
    expect(screen.getByLabelText(NOTE_LABEL)).toHaveValue("");
    expect(addEntryAction).not.toHaveBeenCalled();
  });
});
