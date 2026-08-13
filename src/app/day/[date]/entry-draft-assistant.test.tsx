// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { EntryDraft } from "@/server/ai/entry-draft";

/**
 * The assistant is driven entirely by what the action returns, so the action
 * is replaced by a scripted stub: these tests cover the screen the user ends
 * up looking at, not the server work.
 *
 * `vi.hoisted` is required because `vi.mock` is lifted above the imports, so a
 * plain `const` would still be in its temporal dead zone when the factory runs.
 */
const { draftEntryAction } = vi.hoisted(() => ({
  draftEntryAction: vi.fn(),
}));

vi.mock("@/app/day/[date]/ai-actions", () => ({ draftEntryAction }));

const { EntryDraftAssistant } = await import(
  "@/app/day/[date]/entry-draft-assistant"
);

const DRAFT: EntryDraft = {
  formalDescription:
    "Fixed the post_author bug on CNET so the Parsely metadata reports the correct author.",
  oneLiner: "Fixed the CNET post_author bug affecting Parsely author metadata.",
};

const GENERATE_LABEL = /generar descripción formal/i;

beforeEach(() => {
  draftEntryAction.mockReset();
});

describe("EntryDraftAssistant", () => {
  test("shows both drafted texts after generating", async () => {
    // Arrange
    draftEntryAction.mockResolvedValue({ error: null, draft: DRAFT });
    const user = userEvent.setup();
    render(
      <EntryDraftAssistant
        sourceText="arreglé el bug del post_author"
        ticketId="ticket-1"
        date="2026-08-12"
        onApply={vi.fn()}
      />,
    );

    // Act
    await user.click(screen.getByRole("button", { name: GENERATE_LABEL }));

    // Assert
    expect(await screen.findByText(DRAFT.formalDescription)).toBeInTheDocument();
    expect(screen.getByText(DRAFT.oneLiner)).toBeInTheDocument();
    expect(draftEntryAction).toHaveBeenCalledWith(
      "arreglé el bug del post_author",
      "ticket-1",
      "2026-08-12",
    );
  });

  test("applying the draft hands both texts to the parent and closes the card", async () => {
    // Arrange
    draftEntryAction.mockResolvedValue({ error: null, draft: DRAFT });
    const onApply = vi.fn();
    const user = userEvent.setup();
    render(
      <EntryDraftAssistant
        sourceText="nota vaga"
        ticketId={null}
        date="2026-08-12"
        onApply={onApply}
      />,
    );

    // Act
    await user.click(screen.getByRole("button", { name: GENERATE_LABEL }));
    await user.click(
      await screen.findByRole("button", { name: /usar en el entry/i }),
    );

    // Assert
    expect(onApply).toHaveBeenCalledWith(DRAFT);
    expect(screen.queryByText(DRAFT.oneLiner)).not.toBeInTheDocument();
  });

  test("copies the one-liner to the clipboard", async () => {
    // Arrange
    draftEntryAction.mockResolvedValue({ error: null, draft: DRAFT });
    const user = userEvent.setup();
    render(
      <EntryDraftAssistant
        sourceText="nota vaga"
        ticketId={null}
        date="2026-08-12"
        onApply={vi.fn()}
      />,
    );

    // Act
    await user.click(screen.getByRole("button", { name: GENERATE_LABEL }));
    await user.click(await screen.findByRole("button", { name: /^copiar$/i }));

    // Assert
    expect(await screen.findByText("Copiado ✓")).toBeInTheDocument();
    await expect(navigator.clipboard.readText()).resolves.toBe(DRAFT.oneLiner);
  });

  test("shows the error returned by the action", async () => {
    // Arrange
    draftEntryAction.mockResolvedValue({
      error: "El modelo declinó redactar este texto.",
      draft: null,
    });
    const user = userEvent.setup();
    render(
      <EntryDraftAssistant
        sourceText="nota vaga"
        ticketId={null}
        date="2026-08-12"
        onApply={vi.fn()}
      />,
    );

    // Act
    await user.click(screen.getByRole("button", { name: GENERATE_LABEL }));

    // Assert
    expect(
      await screen.findByText("El modelo declinó redactar este texto."),
    ).toBeInTheDocument();
  });

  test("disables the generate button while there is nothing to draft from", () => {
    // Arrange & Act
    render(
      <EntryDraftAssistant
        sourceText="  "
        ticketId={null}
        date="2026-08-12"
        onApply={vi.fn()}
      />,
    );

    // Assert
    expect(screen.getByRole("button", { name: GENERATE_LABEL })).toBeDisabled();
    expect(draftEntryAction).not.toHaveBeenCalled();
  });
});
